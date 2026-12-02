/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { draggable, dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { observer } from "mobx-react";
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { CloseOutline, DragDropOutline, SettingsOutline } from "@makeplane/propel/icons";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TBoardField, TBoardView } from "@plane/types";
import { cn } from "@plane/utils";
// local imports
import { BOARD_FIELDS, useBoardFields, useFieldLabels } from "./board-fields";
import type { TFieldsScope } from "./board-fields";
import { BOARD_FRAME_CLASS } from "./board";

const frameClassName = "rounded-md border border-subtle bg-layer-transparent-hover p-2";

type TItemProps = {
  field: TBoardField;
  /** Id of the hint how to move the fields. */
  hintId: string;
  label: string;
  onMove: (field: TBoardField, before: TBoardField) => void;
  onStep: (field: TBoardField, step: -1 | 1) => void;
  onRemove?: () => void;
};

/** A shown field: dragged onto another one it takes that place. */
function ShownField({ field, hintId, label, onMove, onStep, onRemove }: TItemProps) {
  const ref = useRef<HTMLLIElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const { t } = useTranslation();
  // the latest handler without registering the element again
  const moveRef = useRef(onMove);
  moveRef.current = onMove;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    return combine(
      draggable({
        element,
        getInitialData: () => ({ field }),
        onDragStart: () => setIsDragging(true),
        onDrop: () => setIsDragging(false),
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) => source.data.field !== field,
        onDragEnter: () => setIsOver(true),
        onDragLeave: () => setIsOver(false),
        onDrop: ({ source }) => {
          setIsOver(false);
          moveRef.current(source.data.field as TBoardField, field);
        },
      })
    );
  }, [field]);

  const handleKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    event.preventDefault();
    onStep(field, event.key === "ArrowUp" ? -1 : 1);
  };

  return (
    <li
      ref={ref}
      // reachable with the keyboard to move the field with Alt and the arrows
      // oxlint-disable-next-line jsx_a11y/no-noninteractive-tabindex
      tabIndex={0}
      data-field={field}
      aria-label={label}
      aria-describedby={hintId}
      onKeyDown={handleKeyDown}
      className={cn(
        "flex h-8 cursor-grab items-center gap-2 rounded-md border border-subtle bg-surface-1 px-2 text-body-xs-regular text-primary focus-visible:ring-2 focus-visible:ring-accent-strong",
        { "opacity-40": isDragging, "border-accent-strong": isOver }
      )}
    >
      <DragDropOutline className="size-3.5 shrink-0 text-placeholder" aria-hidden />
      <span className="grow truncate">{label}</span>
      {onRemove && (
        <IconButton
          variant="ghost"
          size="xs"
          icon={<Icon icon={CloseOutline} />}
          aria-label={t("product_board.fields.remove", { field: label })}
          onClick={onRemove}
        />
      )}
    </li>
  );
}

type TPanelProps = { workspaceSlug: string; view: TBoardView; scope?: TFieldsScope; onClose: () => void };

/** A floating window to pick and order the fields of the current view; changes apply on save only. */
const FieldsPanel = observer(function FieldsPanel({ workspaceSlug, view, scope, onClose }: TPanelProps) {
  const { t } = useTranslation();
  const labels = useFieldLabels(scope);
  const { fields, save } = useBoardFields(workspaceSlug, view, scope);
  const [draft, setDraft] = useState<TBoardField[]>(fields);
  const [position, setPosition] = useState(() => ({ x: Math.max(16, window.innerWidth / 2 - 220), y: 120 }));
  const dragOffset = useRef<{ x: number; y: number } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const hintId = useId();
  const available = BOARD_FIELDS.filter((field) => !draft.includes(field));

  useEffect(() => {
    const handleEscape = (event: globalThis.KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [onClose]);

  const move = (field: TBoardField, before: TBoardField) =>
    setDraft((current) => {
      const rest = current.filter((other) => other !== field);
      const index = rest.indexOf(before);
      // dragged down it lands after the target, dragged up before it
      const isDown = current.indexOf(field) < current.indexOf(before);
      rest.splice(isDown ? index + 1 : index, 0, field);
      return rest;
    });

  const step = (field: TBoardField, offset: -1 | 1) =>
    setDraft((current) => {
      const index = current.indexOf(field);
      const target = index + offset;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const handleSave = async () => {
    setIsSaving(true);
    await save(draft);
    setIsSaving(false);
    onClose();
  };

  // the window moves by its title
  const titleProps = {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      if ((event.target as HTMLElement).closest("button")) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      dragOffset.current = { x: event.clientX - position.x, y: event.clientY - position.y };
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      if (!dragOffset.current) return;
      const x = Math.min(Math.max(0, event.clientX - dragOffset.current.x), window.innerWidth - 120);
      const y = Math.min(Math.max(0, event.clientY - dragOffset.current.y), window.innerHeight - 60);
      setPosition({ x, y });
    },
    onPointerUp: () => {
      dragOffset.current = null;
    },
  };
  const viewName = t(`product_board.views.${view}`);

  return (
    <div
      role="dialog"
      aria-label={t("product_board.fields.title", { view: viewName })}
      className="fixed z-50 flex w-[440px] flex-col rounded-lg border border-subtle bg-surface-1 shadow-raised-200"
      // never past the bottom of the screen: the lists scroll inside
      style={{ left: position.x, top: position.y, maxHeight: `max(240px, calc(100vh - ${position.y + 16}px))` }}
    >
      <div
        {...titleProps}
        data-drag-handle
        className="flex cursor-move touch-none items-center justify-between gap-2 border-b border-subtle px-4 py-3 select-none"
      >
        <h2 className="text-body-sm-semibold text-primary">{t("product_board.fields.title", { view: viewName })}</h2>
        <IconButton
          variant="ghost"
          size="sm"
          icon={<Icon icon={CloseOutline} />}
          aria-label={t("close")}
          onClick={onClose}
        />
      </div>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-4">
        <section aria-label={t("product_board.fields.available")} className={frameClassName}>
          <h3 className="mb-2 text-caption-md-medium text-tertiary">{t("product_board.fields.available")}</h3>
          {available.length === 0 ? (
            <p className="text-caption-md-regular text-placeholder">{t("product_board.fields.none")}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {available.map((field) => (
                <Button
                  key={field}
                  variant="secondary"
                  size="sm"
                  stretch="auto"
                  label={labels[field]}
                  onClick={() => setDraft((current) => [...current, field])}
                />
              ))}
            </div>
          )}
        </section>
        <section aria-label={t("product_board.fields.shown")} className={frameClassName}>
          <h3 className="mb-2 text-caption-md-medium text-tertiary">{t("product_board.fields.shown")}</h3>
          <p id={hintId} className="mb-2 text-caption-sm-regular text-placeholder">
            {t("product_board.fields.drag")}
          </p>
          <ol className="flex flex-col gap-1">
            {draft.map((field) => (
              <ShownField
                key={field}
                field={field}
                hintId={hintId}
                label={labels[field]}
                onMove={move}
                onStep={step}
                // the name always stays
                onRemove={
                  field === "name" ? undefined : () => setDraft((current) => current.filter((other) => other !== field))
                }
              />
            ))}
          </ol>
        </section>
      </div>
      <div className="flex justify-end gap-2 border-t border-subtle px-4 py-3">
        <Button variant="secondary" size="md" stretch="auto" label={t("cancel")} onClick={onClose} />
        <Button
          variant="primary"
          size="md"
          stretch="auto"
          loading={isSaving}
          label={t("save")}
          onClick={() => void handleSave()}
        />
      </div>
    </div>
  );
});

type TButtonProps = { workspaceSlug: string; view: TBoardView; scope?: TFieldsScope };

/** The setting between the view and the period: opens the fields of the current view. */
export function BoardFieldsButton({ workspaceSlug, view, scope }: TButtonProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <div className={cn(BOARD_FRAME_CLASS, "flex items-center")}>
        <Tooltip label={t("product_board.fields.settings")}>
          {/* a bare gear: no ground of its own inside the frame */}
          <button
            type="button"
            aria-label={t("product_board.fields.settings")}
            aria-expanded={isOpen}
            aria-haspopup="dialog"
            onClick={() => setIsOpen((current) => !current)}
            className="grid size-7 place-items-center rounded-md bg-transparent text-secondary hover:bg-layer-transparent-hover hover:text-primary focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:outline-none"
          >
            <SettingsOutline className="size-4" aria-hidden />
          </button>
        </Tooltip>
      </div>
      {/* a new window starts from the saved fields */}
      {isOpen && (
        <FieldsPanel
          key={view}
          workspaceSlug={workspaceSlug}
          view={view}
          scope={scope}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}
