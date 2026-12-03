/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { draggable, dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { attachClosestEdge, extractClosestEdge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge";
import { observer } from "mobx-react";
import { Button } from "@makeplane/propel/components/button";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TBoardField, TBoardProduct, TBoardState } from "@plane/types";
import { cn } from "@plane/utils";
// components
import { DataTable } from "@/components/common/data-table";
// local imports
import { reorder, useBoardFields, useFieldLabels, useFieldSortValue, useFieldValue } from "./board-fields";
import type { TSave } from "./fields";

type Props = {
  workspaceSlug: string;
  products: TBoardProduct[];
  states: Record<string, TBoardState[]>;
  save: TSave;
  onOpen: (product: TBoardProduct) => void;
};

type TEdge = "left" | "right";
const COLUMN_DRAG = "board-column";

type THeaderProps = {
  field: TBoardField;
  onMove: (field: TBoardField, target: TBoardField, edge: TEdge) => void;
  children: React.ReactNode;
};

/** A column title dragged onto another one lands at its nearer edge; a click still sorts. */
export function DraggableHeader({ field, onMove, children }: THeaderProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [edge, setEdge] = useState<TEdge | null>(null);
  // the latest handler without registering the element again
  const moveRef = useRef(onMove);
  moveRef.current = onMove;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const edgeOf = (data: Record<string | symbol, unknown>) => extractClosestEdge(data) as TEdge | null;
    return combine(
      draggable({
        element,
        getInitialData: () => ({ type: COLUMN_DRAG, field }),
        onDragStart: () => setIsDragging(true),
        onDrop: () => setIsDragging(false),
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) => source.data.type === COLUMN_DRAG && source.data.field !== field,
        getData: ({ input }) => attachClosestEdge({ field }, { element, input, allowedEdges: ["left", "right"] }),
        onDrag: ({ self }) => setEdge(edgeOf(self.data)),
        onDragLeave: () => setEdge(null),
        onDrop: ({ self, source }) => {
          setEdge(null);
          const target = edgeOf(self.data);
          if (target) moveRef.current(source.data.field as TBoardField, field, target);
        },
      })
    );
  }, [field]);

  return (
    <div
      ref={ref}
      data-column={field}
      className={cn("relative flex cursor-grab items-center", { "opacity-40": isDragging })}
    >
      {children}
      {edge && (
        <span
          aria-hidden
          data-drop-edge={edge}
          className={cn("absolute -inset-y-2 w-0.5 rounded-full bg-accent-primary", {
            "-left-2": edge === "left",
            "-right-2": edge === "right",
          })}
        />
      )}
    </div>
  );
}

// Hundreds of rows with their controls take seconds to draw.
const ROWS_STEP = 50;

export const BoardTableView = observer(function BoardTableView(props: Props) {
  const { workspaceSlug, products, states, save, onOpen } = props;
  const { fields, save: saveFields } = useBoardFields(workspaceSlug, "table");
  const [sort, setSort] = useState<{ column: TBoardField; isDescending: boolean }>({
    column: "target_date",
    isDescending: false,
  });
  const [limit, setLimit] = useState(ROWS_STEP);
  const { t, currentLocale } = useTranslation();
  const labels = useFieldLabels();
  const sortValue = useFieldSortValue(workspaceSlug);
  const renderValue = useFieldValue({ workspaceSlug, states, save, onOpen, isEditable: true });

  // oxlint-disable-next-line unicorn/no-array-sort -- a copy is sorted, toSorted is not in the target library
  const sorted = [...products].sort((a, b) => {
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
    // the whole comment shows, in as many lines as it takes
    padding: column === "comment" ? ("trigger" as const) : undefined,
    thRender: () => (
      <DraggableHeader
        field={column}
        // saved at once, for the reader on every device; the fields window shows the same order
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
    tdRender: (product: TBoardProduct) =>
      column === "comment" ? (
        <div className="px-1.5 py-1 whitespace-normal">{renderValue(column, product)}</div>
      ) : (
        renderValue(column, product)
      ),
  }));

  return (
    <div className="h-full overflow-auto">
      <DataTable columns={columns} data={sorted.slice(0, limit)} keyExtractor={(product) => product.id} />
      {sorted.length > limit && (
        <Button
          variant="ghost"
          size="sm"
          stretch="auto"
          label={`${t("common.load_more")} (${sorted.length - limit})`}
          onClick={() => setLimit((current) => current + ROWS_STEP)}
        />
      )}
    </div>
  );
});
