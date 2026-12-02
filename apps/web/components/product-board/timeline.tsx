/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@makeplane/propel/components/popover";
// plane imports
import { useTranslation } from "@plane/i18n";
import { cn } from "@plane/utils";
// components
import { BLOCK_HEIGHT } from "@/components/gantt-chart/constants";
// local imports
import { DAY_WIDTH, INDICATOR_COLORS, daysBetween, formatBoardDate, getPeriod, getTicks, moveEdge } from "./board";
import type { TScale, TTimelineItem } from "./board";

export type TTimelineGroup<T> = { id: string; name: ReactNode; summary?: ReactNode; items: T[] };

type Props<T> = {
  groups: TTimelineGroup<T>[];
  scale: TScale;
  /** Shows no group rows. */
  isFlat?: boolean;
  /** Height of the chart, which scrolls inside. */
  className?: string;
  renderLabel: (item: T) => ReactNode;
  onOpen?: (item: T) => void;
  canEdit?: (item: T) => boolean;
  onMove?: (item: T, edge: "start_date" | "target_date", date: string) => void;
  /**
   * Paints the whole bar in one color and names it, instead of the deadline indicator with the progress.
   * A color is a class or a CSS value.
   */
  getBar?: (item: T) => { className?: string; color?: string; isSolid?: boolean; textColor?: string; label: string };
  /** Text written on the bar, cut to its width. */
  barText?: (item: T) => string;
  /** A card shown while the bar is hovered. */
  renderPreview?: (item: T) => ReactNode;
  /** The least height of an item row; a row grows with its label. */
  rowHeight?: number;
  /** Width of the left part; without it the part keeps the usual width. */
  labelWidth?: number;
  /** Given, the border of the left part is dragged, and the width it was dropped at is given here. */
  onLabelWidthChange?: (width: number) => void;
};

export const LABEL_WIDTH = 360;
/** The left part is never narrower than 2 cm, in CSS pixels. */
export const LABEL_MIN_WIDTH = 76;
/** Nor wider than this share of the window. */
const LABEL_MAX_SHARE = 0.8;
const LABEL_KEY_STEP = 16;
const labelMaxWidth = () =>
  typeof window === "undefined"
    ? Number.MAX_SAFE_INTEGER
    : Math.max(LABEL_MIN_WIDTH, Math.floor(window.innerWidth * LABEL_MAX_SHARE));
const clampLabelWidth = (value: number) => Math.min(Math.max(Math.round(value), LABEL_MIN_WIDTH), labelMaxWidth());
// date chips next to a bar as on the timeline of a project: a soft ground in the accent of the reader's theme
const chipClassName =
  "pointer-events-none absolute top-1/2 z-10 -translate-y-1/2 rounded-sm bg-accent-subtle px-2 py-1 text-caption-sm-regular whitespace-nowrap text-tertiary";
const GROUP_HEIGHT = 36;
/** The least row: as on the timeline of a project, as tall as the bar with a little room. */
export const ROW_HEIGHT = BLOCK_HEIGHT;
// Rows drawn beyond the visible ones. Hundreds of rows at once take seconds to draw.
const OVERSCAN = 400;
type TDrag = { id: string; edge: "start_date" | "target_date"; days: number };

/** Bars between the dates of products. The edges move by dragging or with the arrow keys. */
export function ProductTimeline<T extends TTimelineItem>(props: Props<T>) {
  const {
    groups,
    scale,
    isFlat = false,
    className = "h-full",
    renderLabel,
    onOpen,
    canEdit,
    onMove,
    getBar,
    barText,
    renderPreview,
    rowHeight = ROW_HEIGHT,
    labelWidth: savedLabelWidth = LABEL_WIDTH,
    onLabelWidthChange,
  } = props;
  // states
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoveredStart, setHoveredStart] = useState<string | null>(null);
  const [hoveredEnd, setHoveredEnd] = useState<string | null>(null);
  // heights of the labels as drawn: a row is as tall as its label, measured again whenever the label changes
  const [labelHeights, setLabelHeights] = useState<Record<string, number>>({});
  const labelObserver = useRef<ResizeObserver | null>(null);
  const [drag, setDrag] = useState<TDrag | null>(null);
  const [viewport, setViewport] = useState({ top: 0, height: 1000 });
  const dragStart = useRef(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // the width while its border is dragged, and the window it is kept within
  const [draggedLabelWidth, setDraggedLabelWidth] = useState<number | null>(null);
  const labelDragStart = useRef({ x: 0, width: 0 });
  const [, setWindowWidth] = useState(0);
  // hooks
  const { t, currentLocale } = useTranslation();
  // derived values
  const labelWidth = clampLabelWidth(draggedLabelWidth ?? savedLabelWidth);
  const today = new Date().toLocaleDateString("en-CA");
  const items = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const { from, to } = getPeriod(items, today);
  const dayWidth = DAY_WIDTH[scale];
  const width = (daysBetween(from, to) + 1) * dayWidth;
  const left = (date: string) => daysBetween(from, date) * dayWidth;
  const todayLeft = left(today);

  // every row has a known height, so its place is known without drawing the ones before it;
  // a row not drawn yet counts with the least height until it is measured
  type TRow = { key: string; top: number; height: number; group: TTimelineGroup<T>; item?: T };
  const rows: TRow[] = [];
  let totalHeight = 0;
  const addRow = (key: string, height: number, group: TTimelineGroup<T>, item?: T) => {
    rows.push({ key, top: totalHeight, height, group, item });
    totalHeight += height;
  };
  for (const group of groups) {
    if (!isFlat) addRow(`group-${group.id}`, GROUP_HEIGHT, group);
    if (!collapsed.includes(group.id))
      for (const item of group.items) addRow(item.id, Math.max(rowHeight, labelHeights[item.id] ?? 0), group, item);
  }
  const visibleRows = rows.filter(
    (row) =>
      (row.top + row.height > viewport.top - OVERSCAN && row.top < viewport.top + viewport.height + OVERSCAN) ||
      // the row being dragged must not disappear
      row.item?.id === drag?.id
  );

  const observeLabel = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    labelObserver.current ??= new ResizeObserver((entries) =>
      setLabelHeights((current) => {
        let next = current;
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.labelFor;
          const height = Math.ceil(entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height);
          if (!id || current[id] === height) continue;
          if (next === current) next = { ...current };
          next[id] = height;
        }
        return next;
      })
    );
    const observer = labelObserver.current;
    observer.observe(element);
    return () => observer.unobserve(element);
  }, []);
  useEffect(() => () => labelObserver.current?.disconnect(), []);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const measure = () => setViewport({ top: element.scrollTop, height: element.clientHeight });
    measure();
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(element);
    return () => resizeObserver.disconnect();
  }, []);

  // a narrower window narrows the left part with it, the saved width stays
  useEffect(() => {
    if (!onLabelWidthChange) return;
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [onLabelWidthChange]);

  const borderProps = {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      labelDragStart.current = { x: event.clientX, width: labelWidth };
      setDraggedLabelWidth(labelWidth);
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
      const { x, width: startWidth } = labelDragStart.current;
      setDraggedLabelWidth(clampLabelWidth(startWidth + event.clientX - x));
    },
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
      const { x, width: startWidth } = labelDragStart.current;
      const next = clampLabelWidth(startWidth + event.clientX - x);
      setDraggedLabelWidth(null);
      if (next !== savedLabelWidth) onLabelWidthChange?.(next);
    },
    onPointerCancel: () => setDraggedLabelWidth(null),
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      const step = event.key === "ArrowLeft" ? -LABEL_KEY_STEP : event.key === "ArrowRight" ? LABEL_KEY_STEP : 0;
      if (!step) return;
      event.preventDefault();
      const next = clampLabelWidth(labelWidth + step);
      if (next !== labelWidth) onLabelWidthChange?.(next);
    },
  };

  // today in view when the scale changes
  useEffect(() => {
    scrollRef.current?.scrollTo({ left: Math.max(0, todayLeft - 200) });
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- moving dates must not scroll the chart
  }, [scale]);

  const formatTick = (tick: string) => {
    const date = new Date(`${tick}T00:00:00Z`);
    if (scale === "quarter") return `Q${Math.floor(date.getUTCMonth() / 3) + 1} ${date.getUTCFullYear()}`;
    return date.toLocaleDateString(
      currentLocale,
      scale === "week"
        ? { day: "numeric", month: "short", timeZone: "UTC" }
        : { month: "short", year: "numeric", timeZone: "UTC" }
    );
  };

  const toggle = (id: string) =>
    setCollapsed((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));

  const edgeProps = (item: T, edge: "start_date" | "target_date") => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      dragStart.current = event.clientX;
      setDrag({ id: item.id, edge, days: 0 });
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
      setDrag({ id: item.id, edge, days: Math.round((event.clientX - dragStart.current) / dayWidth) });
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
      const days = Math.round((event.clientX - dragStart.current) / dayWidth);
      setDrag(null);
      const date = moveEdge(item, edge, days);
      if (date && date !== item[edge]) onMove?.(item, edge, date);
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      const days = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (!days) return;
      event.preventDefault();
      const date = moveEdge(item, edge, days);
      if (date && date !== item[edge]) onMove?.(item, edge, date);
    },
  });

  const renderBar = (item: T) => {
    const isDragged = drag?.id === item.id;
    const start = isDragged && drag.edge === "start_date" ? moveEdge(item, "start_date", drag.days) : item.start_date;
    const end = isDragged && drag.edge === "target_date" ? moveEdge(item, "target_date", drag.days) : item.target_date;
    if (!start || !end) return null;
    const isEditable = !!canEdit?.(item);
    const bar = getBar?.(item);
    // the start shows while the bar is hovered, the end while its right edge is
    const isStartShown = hoveredStart === item.id || (isDragged && drag.edge === "start_date");
    const isEndShown = hoveredEnd === item.id || (isDragged && drag.edge === "target_date");
    // invisible handles: the cursor and the date chip tell what they do, as on the timeline of a project
    const edgeClassName =
      "absolute inset-y-0 w-3 cursor-col-resize touch-none rounded-sm focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:outline-none";
    const leaveStart = () => setHoveredStart((current) => (current === item.id ? null : current));
    const leaveEnd = () => setHoveredEnd((current) => (current === item.id ? null : current));
    const text = barText?.(item);

    const barButton = (
      <button
        type="button"
        onClick={() => onOpen?.(item)}
        onFocus={() => setHoveredId(item.id)}
        onBlur={() => setHoveredId((current) => (current === item.id ? null : current))}
        aria-label={
          bar
            ? `${item.name}, ${start} – ${end}, ${bar.label}`
            : `${item.name}, ${start} – ${end}, ${t(`product.indicators.${item.indicator}`)}, ${item.progress ?? 0}%`
        }
        className="relative flex size-full items-center overflow-hidden rounded-sm bg-layer-3 text-left"
      >
        {bar ? (
          <span
            className={cn("absolute inset-0", bar.className, { "opacity-30": !bar.isSolid })}
            style={bar.color ? { backgroundColor: bar.color } : undefined}
          />
        ) : (
          <>
            <span className={cn("absolute inset-0 opacity-30", INDICATOR_COLORS[item.indicator])} />
            <span
              className={cn("absolute inset-y-0 left-0", INDICATOR_COLORS[item.indicator])}
              style={{ width: `${item.progress ?? 0}%` }}
            />
          </>
        )}
        {text && (
          <span
            aria-hidden
            className="relative min-w-0 truncate px-2 text-caption-sm-medium"
            style={bar?.isSolid ? { color: bar.textColor } : undefined}
          >
            {text}
          </span>
        )}
      </button>
    );

    return (
      <div
        // the same height in every row, however tall the label is
        className="group absolute top-1/2 h-8 -translate-y-1/2"
        style={{ left: left(start), width: Math.max((daysBetween(start, end) + 1) * dayWidth, 6) }}
        onPointerEnter={() => setHoveredId(item.id)}
        onPointerLeave={() => {
          setHoveredId((current) => (current === item.id ? null : current));
          leaveStart();
          leaveEnd();
        }}
      >
        {renderPreview ? (
          <Popover>
            <PopoverTrigger openOnHover delay={300} render={barButton} />
            <PopoverContent side="bottom" align="start" sideOffset={8}>
              {renderPreview(item)}
            </PopoverContent>
          </Popover>
        ) : (
          barButton
        )}
        {/* the left edge shows the start date, and moves it when the product may be edited */}
        <span
          aria-hidden={!isEditable}
          className="absolute inset-y-0 left-0 w-3"
          onPointerEnter={() => setHoveredStart(item.id)}
          onPointerLeave={leaveStart}
        >
          {isEditable && (
            <button
              type="button"
              aria-label={`${t("product_board.move_start")}: ${item.name}`}
              className={cn(edgeClassName, "left-0")}
              onFocus={() => setHoveredStart(item.id)}
              onBlur={leaveStart}
              {...edgeProps(item, "start_date")}
            />
          )}
        </span>
        {/* the right edge shows the end date, and moves it when the product may be edited */}
        <span
          aria-hidden={!isEditable}
          className="absolute inset-y-0 right-0 w-3"
          onPointerEnter={() => setHoveredEnd(item.id)}
          onPointerLeave={leaveEnd}
        >
          {isEditable && (
            <button
              type="button"
              aria-label={`${t("product_board.move_end")}: ${item.name}`}
              className={cn(edgeClassName, "right-0")}
              onFocus={() => setHoveredEnd(item.id)}
              onBlur={leaveEnd}
              {...edgeProps(item, "target_date")}
            />
          )}
        </span>
        {isStartShown && (
          <span className={cn(chipClassName, "right-full mr-2")}>{formatBoardDate(start, currentLocale)}</span>
        )}
        {isEndShown && (
          <span className={cn(chipClassName, "left-full ml-2")}>{formatBoardDate(end, currentLocale)}</span>
        )}
      </div>
    );
  };

  const rowStyle = { width: labelWidth + width };
  const labelClassName = "sticky left-0 z-10 flex shrink-0 items-center border-r border-subtle bg-surface-1 px-3";

  const chart = (
    <div
      ref={scrollRef}
      // scrolls in both directions, so it has to be reachable with the keyboard
      // oxlint-disable-next-line jsx_a11y/no-noninteractive-tabindex
      tabIndex={0}
      role="region"
      aria-label={t("product_board.views.timeline")}
      onScroll={(event) => {
        const { scrollTop, clientHeight } = event.currentTarget;
        setViewport((current) =>
          // a horizontal scroll changes nothing
          current.top === scrollTop && current.height === clientHeight
            ? current
            : { top: scrollTop, height: clientHeight }
        );
      }}
      className={cn(
        "relative overflow-auto rounded-md border border-subtle",
        onLabelWidthChange ? "h-full" : className
      )}
    >
      <div className="sticky top-0 z-20 flex h-11 border-b border-subtle bg-surface-1" style={rowStyle}>
        <div className={labelClassName} style={{ width: labelWidth }} />
        <div className="relative" style={{ width }}>
          {getTicks(from, to, scale).map((tick) => (
            <span
              key={tick}
              className="absolute inset-y-0 border-l border-subtle pt-1.5 pl-1 text-caption-sm-regular whitespace-nowrap text-tertiary"
              style={{ left: Math.max(left(tick), 0) }}
            >
              {formatTick(tick)}
            </span>
          ))}
          {/* the day of today right above its line, under the names of the periods */}
          <span
            aria-hidden
            title={t("product_board.today")}
            data-today
            className="absolute bottom-1 z-10 -translate-x-1/2 rounded-sm bg-accent-subtle px-1 text-caption-sm-regular text-tertiary tabular-nums"
            style={{ left: todayLeft }}
          >
            {Number(today.slice(8))}
          </span>
        </div>
      </div>
      <div className="relative" style={{ ...rowStyle, height: totalHeight }}>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-px bg-danger-primary"
          style={{ left: labelWidth + todayLeft }}
          title={t("product_board.today")}
        />
        {visibleRows.map(({ key, top, height, group, item }) => (
          <div
            key={key}
            className={cn("absolute left-0 flex overflow-clip border-b border-subtle", {
              "bg-layer-transparent-hover": !!item && item.id === hoveredId,
            })}
            style={{ ...rowStyle, top, height }}
          >
            {item ? (
              <>
                <div className={cn(labelClassName, "overflow-hidden")} style={{ width: labelWidth }}>
                  <div ref={observeLabel} data-label-for={item.id} className="w-full min-w-0 py-1.5">
                    {renderLabel(item)}
                  </div>
                </div>
                <div className="relative" style={{ width }}>
                  {renderBar(item)}
                </div>
              </>
            ) : (
              <div className="w-full bg-layer-1">
                <button
                  type="button"
                  aria-expanded={!collapsed.includes(group.id)}
                  onClick={() => toggle(group.id)}
                  className="sticky left-0 z-10 flex h-full items-center gap-3 px-3 text-body-xs-semibold whitespace-nowrap text-primary"
                >
                  <span aria-hidden>{collapsed.includes(group.id) ? "▸" : "▾"}</span>
                  {group.name}
                  {group.summary}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  if (!onLabelWidthChange) return chart;
  const isDragging = draggedLabelWidth !== null;
  return (
    // the left part stays in place while the chart scrolls, so its border is always at its width
    <div className={cn("relative", className)}>
      {chart}
      {/* oxlint-disable-next-line jsx_a11y/no-noninteractive-tabindex -- a separator that moves is a widget */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("product_board.label_width")}
        aria-valuenow={labelWidth}
        aria-valuemin={LABEL_MIN_WIDTH}
        aria-valuemax={labelMaxWidth()}
        tabIndex={0}
        data-label-border
        className="group/border absolute inset-y-px z-30 w-2 -translate-x-1/2 cursor-col-resize touch-none focus-visible:outline-none"
        style={{ left: labelWidth }}
        {...borderProps}
      >
        <span
          aria-hidden
          className={cn(
            "absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-accent-primary opacity-0 transition-opacity group-hover/border:opacity-100 group-focus-visible/border:opacity-100",
            { "opacity-100": isDragging }
          )}
        />
      </div>
    </div>
  );
}
