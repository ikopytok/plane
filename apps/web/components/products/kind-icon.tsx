/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { CSSProperties } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { CalendarOutline, CubeOutline } from "@makeplane/propel/icons";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TWorkItemMark } from "@plane/types";
import { cn } from "@plane/utils";
// hooks
import { useProductTypes } from "@/hooks/use-product-types";
// local imports
import { ProductTypeIcon, getTypeColor, productTint } from "./type-badge";

type TKind = "task" | "product" | "meeting";

/** task, product or meeting; a missing kind and an unknown one mean a task. */
export const kindOf = (kind: string | null | undefined): TKind =>
  kind === "product" || kind === "meeting" ? kind : "task";

/** A rounded square with a tick, as lucide's SquareCheck: thin, unfilled. */
function TaskGlyph({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="text-tertiary"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

type Props = {
  kind: string | null | undefined;
  /** The type of a product; without it, or before the types load, a product shows the cube. */
  productTypeId?: string | null;
  size?: number;
  className?: string;
};

/** Marks a work item as a task, a product of its type or a meeting. Must be used in an observer. */
export const WorkItemKindIcon = observer(function WorkItemKindIcon(props: Props) {
  const { kind, productTypeId, size = 14, className } = props;
  const { workspaceSlug } = useParams();
  const { typeMap } = useProductTypes(workspaceSlug?.toString());
  const { t } = useTranslation();
  const itemKind = kindOf(kind);
  const type = itemKind === "product" && productTypeId ? typeMap[productTypeId] : undefined;

  let glyph;
  if (itemKind === "task") glyph = <TaskGlyph size={size} />;
  else if (itemKind === "meeting")
    glyph = <CalendarOutline className="text-accent-primary" style={{ width: size, height: size }} />;
  else if (type) glyph = <ProductTypeIcon type={type} size={size} useTypeColor />;
  else glyph = <CubeOutline className="text-accent-primary" style={{ width: size, height: size }} />;

  return (
    <span
      // oxlint-disable-next-line jsx_a11y/prefer-tag-over-role
      role="img"
      aria-label={type ? `${t(`product.kinds.${itemKind}`)}: ${type.name}` : t(`product.kinds.${itemKind}`)}
      data-kind-icon={itemKind}
      className={cn("inline-flex shrink-0 items-center", className)}
    >
      {glyph}
    </span>
  );
});

/** Shorthand for the payloads that name the kind and the product type the way the API does. */
export function WorkItemMarkIcon({ mark, size }: { mark: TWorkItemMark | null | undefined; size?: number }) {
  return <WorkItemKindIcon kind={mark?.kind} productTypeId={mark?.product_type_id} size={size} />;
}

/**
 * The tint of a product's type for its "identifier and name" area; nothing for tasks and meetings
 * or before the types load. Must be used in an observer.
 */
export const useProductTint = (
  mark: TWorkItemMark | null | undefined,
  options?: { hasBorder?: boolean }
): CSSProperties | undefined => {
  const { workspaceSlug } = useParams();
  const { typeMap } = useProductTypes(workspaceSlug?.toString());
  if (kindOf(mark?.kind) !== "product" || !mark?.product_type_id) return undefined;
  const type = typeMap[mark.product_type_id];
  return type ? productTint(getTypeColor(type), options) : undefined;
};

/** The product type of a work item in the store: the list field, or the product part of its details. */
export const productTypeIdOf = (
  issue: { product_type_id?: string | null; product?: { product_type_id?: string } | null } | undefined
): string | null => issue?.product?.product_type_id ?? issue?.product_type_id ?? null;
