/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { CSSProperties } from "react";
import {
  CubeOutline,
  DocumentationOutline,
  FileOutline,
  FileSpreadsheetOutline,
  PresentationOutline,
  StickyNoteOutline,
  TableOutline,
} from "@makeplane/propel/icons";
// plane imports
import { Logo } from "@plane/blocks/emoji-icon-picker";
import type { TProductType } from "@plane/types";
import { cn } from "@plane/utils";

type TGlyph = React.FC<{ className?: string; style?: CSSProperties }>;

// The types every workspace starts with come without an icon and a color.
const INITIAL_TYPES: Record<string, { Glyph: TGlyph; color: string }> = {
  "Аналитическая презентация": { Glyph: PresentationOutline, color: "#d97706" },
  "Аналитическая записка": { Glyph: StickyNoteOutline, color: "#7c3aed" },
  Датасет: { Glyph: FileSpreadsheetOutline, color: "#059669" },
};
const GLYPHS: TGlyph[] = [CubeOutline, FileOutline, DocumentationOutline, TableOutline];
const COLORS = ["#2563eb", "#db2777", "#0891b2", "#ca8a04", "#4f46e5", "#dc2626"];

const hash = (text: string): number => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 9973, 7);

/** The admin's choice first, then the look of an initial type, then one that depends on the type only. */
export const getTypeColor = (type: TProductType): string =>
  type.color || INITIAL_TYPES[type.name]?.color || COLORS[hash(type.id) % COLORS.length];

type TIconProps = {
  type: TProductType;
  size?: number;
  /** Draws a chosen icon in the color of the type rather than in the icon's own color. */
  useTypeColor?: boolean;
};

export function ProductTypeIcon({ type, size = 14, useTypeColor = false }: TIconProps) {
  const logo = type.logo_props;
  if (logo?.in_use === "icon" && logo.icon && useTypeColor)
    return <Logo logo={{ ...logo, icon: { ...logo.icon, color: getTypeColor(type) } }} size={size} type="lucide" />;
  if (logo?.in_use) return <Logo logo={logo} size={size} type="lucide" />;
  const Glyph = INITIAL_TYPES[type.name]?.Glyph ?? GLYPHS[hash(type.id) % GLYPHS.length];
  return <Glyph className="shrink-0" style={{ color: getTypeColor(type), width: size, height: size }} />;
}

type Props = {
  type: TProductType | undefined;
  /** Number of products of the type, shown when given. */
  count?: number;
  isCompact?: boolean;
  /** Shows the short name, with the full name in the tooltip. */
  useShortName?: boolean;
  title?: string;
  className?: string;
};

/**
 * A tint of a product type's color over whatever ground an element has: a gradient lies on top of the
 * background classes, so hover, selection and dragging still show. The border only where asked.
 */
export const productTint = (color: string, { hasBorder = true }: { hasBorder?: boolean } = {}): CSSProperties => {
  const ground = `color-mix(in srgb, ${color} 14%, transparent)`;
  return {
    backgroundImage: `linear-gradient(${ground}, ${ground})`,
    ...(hasBorder ? { borderColor: `color-mix(in srgb, ${color} 35%, transparent)` } : {}),
  };
};

/** Icon and name of a product type on a tint of its color. Compact leaves the name to assistive technology. */
export function ProductTypeBadge(props: Props) {
  const { type, count, isCompact = false, useShortName = false, title, className } = props;
  if (!type) return null;
  const color = getTypeColor(type);
  const label = useShortName ? type.short_name || type.name : type.name;

  return (
    <span
      title={title ?? type.name}
      className={cn(
        "inline-flex h-5.5 max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2 text-caption-md-medium text-primary",
        className
      )}
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)`,
        borderColor: `color-mix(in srgb, ${color} 35%, transparent)`,
      }}
    >
      <ProductTypeIcon type={type} />
      <span className={isCompact ? "sr-only" : "truncate"}>{label}</span>
      {count !== undefined && <span className="shrink-0 text-secondary">{count}</span>}
    </span>
  );
}
