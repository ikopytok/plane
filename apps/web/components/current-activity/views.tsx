/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment, useState } from "react";
import { observer } from "mobx-react";
import { Button } from "@makeplane/propel/components/button";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TActivityItem, TBoardField, TBoardProduct } from "@plane/types";
// components
import { DataTable } from "@/components/common/data-table";
import {
  DEADLINE_BAR_TEXT,
  STATE_GROUPS,
  getDeadlineBarColor,
  useDeadlineLabel,
} from "@/components/product-board/board";
import type { TScale } from "@/components/product-board/board";
import {
  reorder,
  shortText,
  useBoardFields,
  useFieldLabels,
  useFieldSortValue,
  useFieldValue,
  useTimelineWidth,
} from "@/components/product-board/board-fields";
import { Card, CardList } from "@/components/product-board/kanban-view";
import { DraggableHeader } from "@/components/product-board/table-view";
import { ProductTimeline } from "@/components/product-board/timeline";
// hooks
import { useMember } from "@/hooks/store/use-member";

export type TPersonGroup = { id: string; name: string; items: TActivityItem[] };

type Props = {
  workspaceSlug: string;
  items: TActivityItem[];
  /** Items of each chosen person; null with one person, who needs no heading. */
  groups: TPersonGroup[] | null;
  onOpen: (item: TActivityItem) => void;
};

// The page changes nothing in place: every edit is made in the work item's own peek view.
const noSave = async () => false;
const SCOPE = "activity" as const;
const ROWS_STEP = 50;

/** The people of an item among the chosen ones; the item shows under each of them. */
export const usePersonGroups = (items: TActivityItem[], people: string[]): TPersonGroup[] | null => {
  const { getUserDetails } = useMember();
  if (people.length < 2) return null;
  return people
    .map((id) => {
      const user = getUserDetails(id);
      const name = [user?.first_name, user?.last_name].filter(Boolean).join(" ").trim() || user?.display_name || "";
      return { id, name, items: items.filter((item) => item.responsible_ids.includes(id)) };
    })
    .filter((group) => group.items.length > 0);
};

const useValue = (workspaceSlug: string, onOpen: (item: TActivityItem) => void, isCompact: boolean) =>
  useFieldValue({
    workspaceSlug,
    states: {},
    save: noSave,
    onOpen: (item) => onOpen(item as TActivityItem),
    scope: SCOPE,
    ...(isCompact ? { hideEmpty: true, formatComment: shortText } : {}),
  });

/** An item with one date as a bar of that day. */
const asBar = (list: TActivityItem[]) =>
  list.map((item) => ({
    ...item,
    start_date: item.start_date ?? item.target_date,
    target_date: item.target_date ?? item.start_date,
  }));

export const ActivityTimelineView = observer(function ActivityTimelineView(props: Props & { scale: TScale }) {
  const { workspaceSlug, items, groups, onOpen, scale } = props;
  const { fields } = useBoardFields(workspaceSlug, "timeline", SCOPE);
  const { width, save } = useTimelineWidth(workspaceSlug, SCOPE);
  const deadlineLabel = useDeadlineLabel();
  const renderValue = useFieldValue({
    workspaceSlug,
    states: {},
    save: noSave,
    onOpen: (item) => onOpen(item as TActivityItem),
    formatComment: shortText,
    hideEmpty: true,
    isWhole: true,
    scope: SCOPE,
  });

  // an item with one date is a bar of that day; its fields still show the dates it has
  const original = new Map(items.map((item) => [item.id, item]));

  return (
    <ProductTimeline<TActivityItem>
      groups={
        groups
          ? groups.map((group) => ({ id: group.id, name: group.name, items: asBar(group.items) }))
          : [{ id: "all", name: "", items: asBar(items) }]
      }
      isFlat={!groups}
      scale={scale}
      onOpen={(item) => onOpen(original.get(item.id) ?? item)}
      labelWidth={width}
      onLabelWidthChange={(next) => void save(next)}
      // the whole bar in the color of "days to deadline", whether or not the deadline is in the period
      getBar={(item) => ({
        ...getDeadlineBarColor(item.deadline),
        textColor: DEADLINE_BAR_TEXT,
        label: deadlineLabel(item),
      })}
      barText={(item) => item.name}
      renderLabel={(item) => (
        <span className="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {fields.map((field) => {
            const value = renderValue(field, original.get(item.id) ?? item);
            if (value === null) return null;
            return (
              <span key={field} data-field={field} className="flex max-w-full shrink-0 items-center">
                {value}
              </span>
            );
          })}
        </span>
      )}
    />
  );
});

export const ActivityTableView = observer(function ActivityTableView(props: Props) {
  const { workspaceSlug, items, groups, onOpen } = props;
  const { fields, save: saveFields } = useBoardFields(workspaceSlug, "table", SCOPE);
  const [sort, setSort] = useState<{ column: TBoardField; isDescending: boolean }>({
    column: "target_date",
    isDescending: false,
  });
  const [limit, setLimit] = useState(ROWS_STEP);
  const { t, currentLocale } = useTranslation();
  const labels = useFieldLabels(SCOPE);
  const sortValue = useFieldSortValue(workspaceSlug);
  const renderValue = useValue(workspaceSlug, onOpen, false);

  const sorted = (list: TActivityItem[]) =>
    // oxlint-disable-next-line unicorn/no-array-sort -- a copy is sorted, toSorted is not in the target library
    [...list].sort((a, b) => {
      const [first, second] = [sortValue(sort.column, a), sortValue(sort.column, b)];
      const order =
        typeof first === "number" && typeof second === "number"
          ? first - second
          : String(first).localeCompare(String(second), currentLocale);
      return sort.isDescending ? -order : order;
    });

  const columns = fields.map((column) => ({
    key: column,
    content: labels[column],
    padding: column === "comment" ? ("trigger" as const) : undefined,
    thRender: () => (
      <DraggableHeader
        field={column}
        onMove={(field, target, edge) => {
          const next = reorder(fields, field, target, edge);
          if (next !== fields) void saveFields(next);
        }}
      >
        <button
          type="button"
          className="flex items-center gap-1 whitespace-nowrap"
          onClick={() =>
            setSort((current) => ({ column, isDescending: current.column === column && !current.isDescending }))
          }
        >
          {labels[column]}
          {sort.column === column && <span aria-hidden>{sort.isDescending ? "↓" : "↑"}</span>}
        </button>
      </DraggableHeader>
    ),
    tdRender: (item: TActivityItem) =>
      column === "comment" ? (
        <div className="px-1.5 py-1 whitespace-normal">{renderValue(column, item)}</div>
      ) : (
        renderValue(column, item)
      ),
  }));

  // with several people each one has a table of their own under their name; the columns are the same
  const sections = groups ?? [{ id: "all", name: "", items }];
  const total = sections.reduce((count, section) => count + section.items.length, 0);
  let left = limit;

  return (
    <div className="flex h-full flex-col gap-4 overflow-auto">
      {sections.map((section) => {
        const rows = sorted(section.items).slice(0, Math.max(left, 0));
        left -= rows.length;
        if (!rows.length) return null;
        return (
          <Fragment key={section.id}>
            <section data-person-group={groups ? section.id : undefined} className="flex flex-col gap-2">
              {groups && <h4 className="text-body-sm-semibold text-primary">{section.name}</h4>}
              <DataTable columns={columns} data={rows} keyExtractor={(item) => item.id} />
            </section>
          </Fragment>
        );
      })}
      {total > limit && (
        <Button
          variant="ghost"
          size="sm"
          stretch="auto"
          label={`${t("common.load_more")} (${total - limit})`}
          onClick={() => setLimit((current) => current + ROWS_STEP)}
        />
      )}
    </div>
  );
});

/** Columns by groups of states, as on the product board; the state is changed in the peek view. */
export const ActivityKanbanView = observer(function ActivityKanbanView(props: Props) {
  const { workspaceSlug, items, onOpen } = props;
  const { t } = useTranslation();
  const { fields } = useBoardFields(workspaceSlug, "kanban", SCOPE);
  const renderValue = useValue(workspaceSlug, onOpen, true);

  return (
    <div className="h-full overflow-auto">
      <div className="sticky top-0 z-10 flex gap-2 bg-surface-1 pb-2">
        {STATE_GROUPS.map((group) => (
          <div key={group} className="w-64 shrink-0 px-2 text-body-xs-semibold text-secondary">
            {t(`workspace_projects.state.${group}`)}
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        {STATE_GROUPS.map((group) => (
          <div key={group} data-group={group} className="min-h-20 w-64 shrink-0 space-y-2 rounded-md bg-layer-1 p-2">
            <CardList
              products={items.filter((item) => item.state_group === group)}
              render={(product: TBoardProduct) => (
                <Card
                  key={product.id}
                  product={product}
                  fields={fields}
                  renderValue={renderValue}
                  onOpen={() => onOpen(product as TActivityItem)}
                />
              )}
            />
          </div>
        ))}
      </div>
    </div>
  );
});
