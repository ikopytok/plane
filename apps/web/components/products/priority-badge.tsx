/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Badge } from "@makeplane/propel/components/badge";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TProductPriority } from "@plane/types";

export const PRIORITIES: TProductPriority[] = ["critical", "high", "base"];

// critical red, high orange, base blue
const PRIORITY_VARIANTS = {
  critical: "danger",
  high: "orange",
  base: "brand",
} as const satisfies Record<TProductPriority, string>;

export function ProductPriorityBadge({ priority }: { priority: TProductPriority }) {
  const { t } = useTranslation();
  return <Badge size="xs" variant={PRIORITY_VARIANTS[priority]} label={t(`product.priorities.${priority}`)} />;
}
