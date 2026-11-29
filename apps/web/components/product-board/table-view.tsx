/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { Button } from "@makeplane/propel/components/button";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TBoardField, TBoardProduct, TBoardState } from "@plane/types";
// components
import { DataTable } from "@/components/common/data-table";
// local imports
import { useBoardFields, useFieldLabels, useFieldSortValue, useFieldValue } from "./board-fields";
import type { TSave } from "./fields";

type Props = {
  workspaceSlug: string;
  products: TBoardProduct[];
  states: Record<string, TBoardState[]>;
  save: TSave;
  onOpen: (product: TBoardProduct) => void;
};

// Hundreds of rows with their controls take seconds to draw.
const ROWS_STEP = 50;

export const BoardTableView = observer(function BoardTableView(props: Props) {
  const { workspaceSlug, products, states, save, onOpen } = props;
  const { fields } = useBoardFields(workspaceSlug, "table");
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
    thRender: () => (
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
    ),
    tdRender: (product: TBoardProduct) => renderValue(column, product),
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
