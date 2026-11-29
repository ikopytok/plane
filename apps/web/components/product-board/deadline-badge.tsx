/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Badge } from "@makeplane/propel/components/badge";
// plane imports
import type { TBoardProduct } from "@plane/types";
// local imports
import {
  CLOSED_DEADLINE_COLORS,
  DEADLINE_FILLS,
  DEADLINE_FILL_TEXT,
  DEADLINE_VARIANTS,
  useDeadlineLabel,
} from "./board";

type Props = { product: Pick<TBoardProduct, "deadline" | "days_left" | "state_name"> };

/** "Days to deadline" of a product: a count by its dates, or the name of the state of a finished one. */
export function BoardDeadlineBadge({ product }: Props) {
  const label = useDeadlineLabel()(product);
  const { deadline } = product;
  if (deadline === "completed" || deadline === "cancelled") {
    const color = CLOSED_DEADLINE_COLORS[deadline];
    return (
      <span
        className="inline-flex h-5 max-w-full items-center truncate rounded-sm px-1.5 text-caption-md-medium"
        style={{ color, backgroundColor: `color-mix(in srgb, ${color} 16%, transparent)` }}
      >
        {label}
      </span>
    );
  }
  if (deadline === "soon" || deadline === "overdue")
    return (
      <span
        className="inline-flex h-5 max-w-full items-center truncate rounded-sm px-1.5 text-caption-md-regular"
        style={{ color: DEADLINE_FILL_TEXT, backgroundColor: DEADLINE_FILLS[deadline] }}
      >
        {label}
      </span>
    );
  return <Badge size="xs" variant={DEADLINE_VARIANTS[deadline]} label={label} />;
}
