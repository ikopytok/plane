/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment } from "react";
import { observer } from "mobx-react";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TBoardProduct, TBoardState } from "@plane/types";
// components
import { ProductPriorityBadge } from "@/components/products/priority-badge";
// local imports
import { DEADLINE_BAR_TEXT, formatBoardDate, getDeadlineBarColor, groupBy, useDeadlineLabel } from "./board";
import { shortText, useBoardFields, useFieldValue, useTimelineWidth } from "./board-fields";
import { BoardDaysLeft } from "./deadline-badge";
import type { TGrouping, TScale } from "./board";
import type { TSave } from "./fields";
import { ProductTimeline } from "./timeline";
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
    [t("product.deadline"), <BoardDaysLeft key="deadline" product={product} />],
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

export const BoardTimelineView = observer(function BoardTimelineView(props: Props) {
  const { workspaceSlug, products, states, scale, grouping, save, onOpen } = props;
  const { t } = useTranslation();
  const names = useBoardNames(workspaceSlug);
  const deadlineLabel = useDeadlineLabel();
  const { fields } = useBoardFields(workspaceSlug, "timeline");
  const { width: labelWidth, save: saveLabelWidth } = useTimelineWidth(workspaceSlug);
  const renderValue = useFieldValue({
    workspaceSlug,
    states,
    save,
    onOpen,
    formatComment: shortText,
    hideEmpty: true,
    isWhole: true,
  });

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

  const groups = [...groupBy(products, groupKey)].map(([id, items]) => ({ id, name: groupName(items[0]), items }));

  return (
    <ProductTimeline
      groups={groups}
      scale={scale}
      onOpen={onOpen}
      labelWidth={labelWidth}
      onLabelWidthChange={(next) => void saveLabelWidth(next)}
      canEdit={(product) => product.can_edit}
      // the whole bar in the color of "days to deadline", without the progress
      getBar={(product) => ({
        ...getDeadlineBarColor(product.deadline),
        textColor: DEADLINE_BAR_TEXT,
        label: deadlineLabel(product),
      })}
      // the bar cuts the name itself, by its width
      barText={(product) => product.name}
      renderPreview={(product) => <ProductPreview workspaceSlug={workspaceSlug} product={product} />}
      onMove={(product, edge, date) => void save(product, { [edge]: date })}
      renderLabel={(product) => (
        // the fields flow as words: each whole and as wide as its content, on the next line only when it does
        // not fit; the name alone wraps, word by word, when it is wider than the left part
        <span className="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {fields.map((field) => {
            // an empty field is left out with its room
            const value = renderValue(field, product);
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
