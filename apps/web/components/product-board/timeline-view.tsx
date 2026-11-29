/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TBoardField, TBoardProduct, TBoardState } from "@plane/types";
import { cn } from "@plane/utils";
// local imports
import { getDeadlineBarColor, groupBy, summarize, useDeadlineLabel } from "./board";
import { useBoardFields, useFieldValue } from "./board-fields";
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
        <span className="flex gap-3 text-caption-md-regular text-tertiary">
          {(["total", "in_progress", "at_risk", "overdue"] as const).map((key) => (
            <span key={key}>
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
      getBar={(product) => ({ ...getDeadlineBarColor(product.deadline), label: deadlineLabel(product) })}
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
