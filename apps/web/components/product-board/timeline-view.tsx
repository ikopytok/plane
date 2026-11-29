/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment } from "react";
import type { CSSProperties } from "react";
import { observer } from "mobx-react";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TBoardField, TBoardProduct, TBoardState } from "@plane/types";
import { cn } from "@plane/utils";
// components
import { ProductPriorityBadge } from "@/components/products/priority-badge";
// local imports
import {
  DEADLINE_FILLS,
  DEADLINE_FILL_TEXT,
  formatBoardDate,
  getDeadlineBarColor,
  groupBy,
  summarize,
  useDeadlineLabel,
} from "./board";
import { shortName, useBoardFields, useFieldValue } from "./board-fields";
import { BoardDeadlineBadge } from "./deadline-badge";
import type { TGrouping, TScale } from "./board";
import type { TSave } from "./fields";
import { ProductTimeline, ROW_HEIGHT } from "./timeline";
import { useBoardNames } from "./use-names";

type Props = {
  workspaceSlug: string;
  products: TBoardProduct[];
  states: Record<string, TBoardState[]>;
  scale: TScale;
  grouping: TGrouping;
  save: TSave;
  onOpen: (product: TBoardProduct) => void;
};

// Group counters in the colors of "days to deadline": blue, yellow and red
const COUNTER_STYLES: Record<"total" | "in_progress" | "at_risk" | "overdue", CSSProperties | undefined> = {
  total: undefined,
  in_progress: {
    color: "var(--text-color-accent-primary)",
    backgroundColor: "var(--background-color-accent-subtle)",
  },
  at_risk: { color: DEADLINE_FILL_TEXT, backgroundColor: DEADLINE_FILLS.soon },
  overdue: { color: DEADLINE_FILL_TEXT, backgroundColor: DEADLINE_FILLS.overdue },
};

type TPreviewProps = { workspaceSlug: string; product: TBoardProduct };

/** What the hovered bar is about, like the preview on the timeline of a project. Must be used in an observer. */
const ProductPreview = observer(function ProductPreview({ workspaceSlug, product }: TPreviewProps) {
  const { t, currentLocale } = useTranslation();
  const names = useBoardNames(workspaceSlug);
  const identifier =
    product.project_identifier && product.sequence_id !== null
      ? `${product.project_identifier}-${product.sequence_id}`
      : null;
  const date = (value: string | null) => (value ? formatBoardDate(value, currentLocale) : "—");
  const rows: [string, React.ReactNode][] = [
    [t("product.type"), names.type(product) || "—"],
    [t("product.priority"), <ProductPriorityBadge key="priority" priority={product.priority} withLabel />],
    [t("common.state"), product.state_name],
    [t("start_date"), date(product.start_date)],
    [t("due_date"), date(product.target_date)],
    [t("product.deadline"), <BoardDeadlineBadge key="deadline" product={product} />],
    [t("product.status_comment"), product.status_comment || "—"],
  ];

  return (
    <div className="w-72 space-y-2 p-1" data-product-preview={product.id}>
      <div>
        <p className="text-caption-md-medium text-tertiary">{identifier ?? "—"}</p>
        <p className="text-body-sm-medium break-words text-primary">{product.name}</p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-caption-md-regular">
        {rows.map(([label, value]) => (
          <Fragment key={label}>
            <dt className="text-tertiary">{label}</dt>
            <dd className="min-w-0 break-words text-primary">{value}</dd>
          </Fragment>
        ))}
      </dl>
    </div>
  );
});

// Fields sit in two columns of the label, which keeps its width; the name takes a whole line.
const LINE_HEIGHT = 22;
const labelHeight = (fields: TBoardField[]) => {
  const slots = fields.reduce((sum, field) => sum + (field === "name" ? 2 : 1), 0);
  const lines = Math.max(Math.ceil(slots / 2), 2);
  return Math.max(ROW_HEIGHT, lines * LINE_HEIGHT + 12);
};

export const BoardTimelineView = observer(function BoardTimelineView(props: Props) {
  const { workspaceSlug, products, states, scale, grouping, save, onOpen } = props;
  const { t } = useTranslation();
  const names = useBoardNames(workspaceSlug);
  const deadlineLabel = useDeadlineLabel();
  const { fields } = useBoardFields(workspaceSlug, "timeline");
  const renderValue = useFieldValue({ workspaceSlug, states, save, onOpen });

  const groupKey = (product: TBoardProduct) => {
    const parts = [product.team_id];
    if (grouping !== "team") parts.push(product.portfolio_id ?? "");
    if (grouping === "project") parts.push(product.project_id ?? "");
    return parts.join();
  };
  const groupName = (product: TBoardProduct) => {
    const parts = [names.team(product)];
    if (product.is_limited && grouping !== "team") parts.push(t("product_board.closed_project"));
    else {
      if (grouping !== "team") parts.push(names.portfolio(product));
      if (grouping === "project") parts.push(names.project(product));
    }
    return parts.join(" / ");
  };

  const groups = [...groupBy(products, groupKey)].map(([id, items]) => {
    const summary = summarize(items);
    return {
      id,
      name: groupName(items[0]),
      summary: (
        <span className="flex items-center gap-2 text-caption-md-regular text-tertiary">
          {(["total", "in_progress", "at_risk", "overdue"] as const).map((key) => (
            <span key={key} className="rounded-sm px-1.5 py-0.5" style={COUNTER_STYLES[key]}>
              {key === "at_risk" ? t("product.indicators.at_risk") : t(`product.summary.${key}`)}: {summary[key]}
            </span>
          ))}
        </span>
      ),
      items,
    };
  });

  return (
    <ProductTimeline
      groups={groups}
      scale={scale}
      onOpen={onOpen}
      canEdit={(product) => product.can_edit}
      // the whole bar in the color of "days to deadline", without the progress
      getBar={(product) => ({
        ...getDeadlineBarColor(product.deadline),
        textColor: DEADLINE_FILL_TEXT,
        label: deadlineLabel(product),
      })}
      barText={(product) => shortName(product.name)}
      renderPreview={(product) => <ProductPreview workspaceSlug={workspaceSlug} product={product} />}
      onMove={(product, edge, date) => void save(product, { [edge]: date })}
      rowHeight={labelHeight(fields)}
      renderLabel={(product) => (
        <span className="grid w-full min-w-0 grid-cols-2 items-center gap-x-2 gap-y-1">
          {fields.map((field) => (
            <span key={field} className={cn("flex min-w-0 items-center", { "col-span-2": field === "name" })}>
              {renderValue(field, product)}
            </span>
          ))}
        </span>
      )}
    />
  );
});
