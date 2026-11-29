/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import { useTranslation } from "@plane/i18n";
import type { TBoardProduct } from "@plane/types";
// local imports
import { DAYS_LEFT_COLORS, SOON_DAYS } from "./board";

type Props = { product: Pick<TBoardProduct, "deadline" | "days_left"> };

/** Days to the end date, empty without one and for finished products. */
export const daysLeftOf = (product: Props["product"]): number | null =>
  product.deadline === "completed" || product.deadline === "cancelled" ? null : product.days_left;

/** "Days to deadline" as a plain number: red when passed, orange within a week. */
export function BoardDaysLeft({ product }: Props) {
  const { t } = useTranslation();
  const days = daysLeftOf(product);
  const label = t("product_board.fields.labels.days_left");
  const color =
    days === null || days > SOON_DAYS ? undefined : days < 0 ? DAYS_LEFT_COLORS.passed : DAYS_LEFT_COLORS.soon;

  return (
    <span
      data-days-left={days ?? ""}
      className="text-caption-md-medium text-secondary tabular-nums"
      style={color ? { color } : undefined}
      aria-label={days === null ? label : `${label}: ${days}`}
    >
      {days === null ? "" : days < 0 ? `−${-days}` : days}
    </span>
  );
}
