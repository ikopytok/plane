/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Tooltip } from "@makeplane/propel/components/tooltip";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TProductPriority } from "@plane/types";

export const PRIORITIES: TProductPriority[] = ["critical", "high", "base"];

// critical: red with "!", high: orange with an arrow up, base: blue with "="
const PRIORITY_LOOK: Record<TProductPriority, { color: string; symbol: string }> = {
  critical: { color: "#dc2626", symbol: "!" },
  high: { color: "#ea580c", symbol: "↑" },
  base: { color: "#2563eb", symbol: "=" },
};

/** A colored circle with a white symbol; the name of the priority is in its tooltip. */
export function ProductPriorityIcon({ priority }: { priority: TProductPriority }) {
  const { t } = useTranslation();
  const { color, symbol } = PRIORITY_LOOK[priority];
  const name = t(`product.priorities.${priority}`);

  return (
    <Tooltip label={name}>
      <span
        role="img"
        aria-label={name}
        data-priority={priority}
        className="inline-grid size-4 shrink-0 place-items-center rounded-full text-[10px] leading-none font-bold text-white"
        style={{ backgroundColor: color }}
      >
        <span aria-hidden>{symbol}</span>
      </span>
    </Tooltip>
  );
}

type Props = {
  priority: TProductPriority;
  /** Shows the name next to the icon, e.g. in the properties of a product. */
  withLabel?: boolean;
};

export function ProductPriorityBadge({ priority, withLabel = false }: Props) {
  const { t } = useTranslation();
  if (!withLabel) return <ProductPriorityIcon priority={priority} />;
  return (
    <span className="inline-flex items-center gap-1.5 text-body-xs-regular text-primary">
      <ProductPriorityIcon priority={priority} />
      {t(`product.priorities.${priority}`)}
    </span>
  );
}
