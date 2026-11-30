/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { Button } from "@makeplane/propel/components/button";
import {
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
// plane imports
import { useTranslation } from "@plane/i18n";
import { EFileAssetType } from "@plane/types";
import type { TBoardChanges, TBoardOwner, TBoardProduct, TBoardState } from "@plane/types";
import { calculateTimeAgo, cn, renderFormattedDate } from "@plane/utils";
// components
import { RichTextEditor } from "@/components/editor/rich-text";
import { formatMeetingTime } from "@/components/meetings/time";
import { useReaderTimezone } from "@/components/meetings/use-reader-timezone";
import { ProductIndicatorBadge } from "@/components/products/indicator-badge";
import { ProductPrioritySelect } from "@/components/products/priority-select";
import { ProductTypeBadge } from "@/components/products/type-badge";
import { ProductTypeSelect } from "@/components/products/type-select";
// hooks
import { useEditorAsset } from "@/hooks/store/use-editor-asset";
import { useMember } from "@/hooks/store/use-member";
import { useWorkspace } from "@/hooks/store/use-workspace";
// services
import { WorkspaceService } from "@/services/workspace.service";
// local imports
import { useBoardNames } from "./use-names";
import { useBoardOwners, useBoardProduct } from "./use-board";

const workspaceService = new WorkspaceService();

/** Every field the card edits; the server takes exactly these (EDITABLE in the product board view). */
type TCard = Required<TBoardChanges>;

type TSubmit = (product: TBoardProduct, changes: TBoardChanges, expected: TBoardChanges) => Promise<string | null>;

type Props = {
  workspaceSlug: string;
  product: TBoardProduct | undefined;
  states: Record<string, TBoardState[]>;
  submit: TSubmit;
  onClose: () => void;
};

const cardOf = (product: TBoardProduct, description: string | undefined): TCard => ({
  name: product.name,
  product_type_id: product.product_type_id,
  owner_id: product.owner_id,
  start_date: product.start_date,
  target_date: product.target_date,
  state_id: product.state_id,
  priority: product.priority,
  manual_progress: product.manual_progress,
  status_comment: product.status_comment,
  description_html: description ?? "",
});

const controlClassName =
  "h-8 w-full min-w-0 rounded-md border border-subtle bg-transparent px-2 text-body-xs-regular text-primary focus:border-strong disabled:opacity-60";

/** The card of a product, opened from any view of the board. */
export const BoardPanel = observer(function BoardPanel(props: Props) {
  // a new card starts from the product as it is now
  if (!props.product) return null;
  return <ProductCard key={props.product.id} {...props} product={props.product} />;
});

const ProductCard = observer(function ProductCard(props: Props & { product: TBoardProduct }) {
  const { workspaceSlug, product, states, submit, onClose } = props;
  const { t, currentLocale } = useTranslation();
  const timeZone = useReaderTimezone();
  const { currentWorkspace } = useWorkspace();
  const { getUserDetails } = useMember();
  const { uploadEditorAsset, duplicateEditorAsset } = useEditorAsset();
  const names = useBoardNames(workspaceSlug);
  const { data: detail, mutate: reloadDetail } = useBoardProduct(workspaceSlug, product);
  const { data: owners } = useBoardOwners(workspaceSlug, product);
  const isEditable = product.can_edit;
  const isLimited = product.is_limited;
  // what the card opened with, and what the reader made of it
  const [opened, setOpened] = useState<TCard>(() => cardOf(product, undefined));
  const [draft, setDraft] = useState<TCard>(opened);
  const [isDescriptionLoaded, setIsDescriptionLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // the description comes with the details, after the card opens
  useEffect(() => {
    if (isDescriptionLoaded || !detail) return;
    const description = detail.description_html ?? "";
    setOpened((current) => ({ ...current, description_html: description }));
    setDraft((current) => ({ ...current, description_html: description }));
    setIsDescriptionLoaded(true);
  }, [detail, isDescriptionLoaded]);

  const set = <K extends keyof TCard>(key: K, value: TCard[K]) => setDraft((current) => ({ ...current, [key]: value }));

  const handleSave = async () => {
    // the same checks as when a product is made, before asking the server
    if (!draft.name.trim()) return setError(t("product.errors.name"));
    if (!draft.start_date || !draft.target_date) return setError(t("product.errors.required"));
    if (draft.start_date > draft.target_date) return setError(t("product.errors.dates_order"));
    setIsSaving(true);
    // every field, changed or not: saving the same values again is fine
    const fields = (Object.keys(draft) as (keyof TCard)[]).filter(
      (key) =>
        !(isLimited && (key === "owner_id" || key === "status_comment" || key === "manual_progress")) &&
        !(key === "description_html" && (isLimited || !isDescriptionLoaded))
    );
    const pick = (card: TCard) => Object.fromEntries(fields.map((key) => [key, card[key]])) as TBoardChanges;
    const refusal = await submit(product, { ...pick(draft), name: draft.name.trim() }, pick(opened));
    setIsSaving(false);
    if (refusal) {
      setError(t(refusal));
      // after someone else's change the next save goes over it
      if (refusal === "product_board.conflict") setOpened(cardOf(product, draft.description_html));
      return;
    }
    await reloadDetail();
    onClose();
  };

  const author = product.status_comment_by ? getUserDetails(product.status_comment_by)?.display_name : undefined;
  const stateOptions = states[product.project_id ?? ""] ?? [];
  const ownerOptions: TBoardOwner[] = owners ?? [];

  // The fields of the card, in order. A field added to the card goes here with its editor and into TCard,
  // so it is saved like the others; only fields that cannot change by their meaning are shown as text.
  const rows: [string, ReactNode][] = [
    [
      t("product.type"),
      isEditable ? (
        <ProductTypeSelect
          key="type"
          workspaceSlug={workspaceSlug}
          value={draft.product_type_id}
          onChange={(id) => set("product_type_id", id)}
        />
      ) : (
        <ProductTypeBadge key="type" type={names.typeOf(product)} />
      ),
    ],
    ...(isLimited
      ? []
      : ([
          [
            t("product.owner"),
            isEditable ? (
              <select
                key="owner"
                aria-label={t("product.owner")}
                className={controlClassName}
                value={draft.owner_id ?? ""}
                onChange={(event) => set("owner_id", event.target.value || null)}
              >
                {!draft.owner_id && <option value="">{t("product_board.card.owner_none")}</option>}
                {/* the current owner stays choosable while the list loads or after they left */}
                {draft.owner_id && !ownerOptions.some((owner) => owner.id === draft.owner_id) && (
                  <option value={draft.owner_id}>{names.owner(product)}</option>
                )}
                {ownerOptions.map((owner) => (
                  <option key={owner.id} value={owner.id}>
                    {owner.display_name}
                  </option>
                ))}
              </select>
            ) : (
              names.owner(product)
            ),
          ],
        ] as [string, ReactNode][])),
    [
      t("start_date"),
      <input
        key="start"
        type="date"
        aria-label={t("start_date")}
        className={controlClassName}
        value={draft.start_date ?? ""}
        max={draft.target_date ?? undefined}
        disabled={!isEditable}
        onChange={(event) => set("start_date", event.target.value || null)}
      />,
    ],
    [
      t("due_date"),
      <input
        key="end"
        type="date"
        aria-label={t("due_date")}
        className={controlClassName}
        value={draft.target_date ?? ""}
        min={draft.start_date ?? undefined}
        disabled={!isEditable}
        onChange={(event) => set("target_date", event.target.value || null)}
      />,
    ],
    [
      t("product.priority"),
      <ProductPrioritySelect
        key="priority"
        value={draft.priority}
        onChange={(priority) => set("priority", priority)}
        disabled={!isEditable}
      />,
    ],
    [
      t("common.state"),
      isEditable && stateOptions.length ? (
        <select
          key="state"
          aria-label={t("common.state")}
          className={controlClassName}
          value={draft.state_id ?? ""}
          onChange={(event) => set("state_id", event.target.value)}
        >
          {stateOptions.map((state) => (
            <option key={state.id} value={state.id}>
              {state.name}
            </option>
          ))}
        </select>
      ) : (
        product.state_name
      ),
    ],
    [
      t("product.progress"),
      <span key="progress" className="flex items-center gap-2">
        {product.progress === null ? "—" : `${product.progress}%`}
        <ProductIndicatorBadge indicator={product.indicator} />
      </span>,
    ],
    ...(isLimited
      ? []
      : ([
          [
            t("product.manual_progress"),
            <input
              key="manual"
              type="number"
              min={0}
              max={100}
              aria-label={t("product.manual_progress")}
              className={cn(controlClassName, "w-24")}
              value={draft.manual_progress ?? ""}
              disabled={!isEditable}
              onChange={(event) => {
                const value = event.target.value;
                set("manual_progress", value === "" ? null : Math.min(100, Math.max(0, Math.round(Number(value)))));
              }}
            />,
          ],
          [
            t("product.status_comment"),
            <textarea
              key="comment"
              aria-label={t("product.status_comment")}
              className={cn(controlClassName, "h-auto min-h-16 py-1.5")}
              maxLength={500}
              value={draft.status_comment ?? ""}
              disabled={!isEditable}
              onChange={(event) => set("status_comment", event.target.value)}
            />,
          ],
        ] as [string, ReactNode][])),
  ];

  return (
    // Only "Cancel", "Save" and Esc close the card: a click outside keeps it and what was typed.
    <Dialog open disablePointerDismissal onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogMain>
          <DialogHeader>
            <DialogHeading>
              {isEditable ? (
                <DialogTitle>
                  <input
                    aria-label={t("product_board.card.name")}
                    className={cn(controlClassName, "h-9 text-body-md-medium")}
                    value={draft.name}
                    maxLength={255}
                    onChange={(event) => set("name", event.target.value)}
                  />
                </DialogTitle>
              ) : (
                <DialogTitle>{product.name}</DialogTitle>
              )}
            </DialogHeading>
          </DialogHeader>
          <DialogBody tabIndex={0}>
            <div className="space-y-5">
              <p className="text-body-xs-regular text-tertiary">
                {product.project_identifier && product.sequence_id !== null
                  ? `${product.project_identifier}-${product.sequence_id} · `
                  : ""}
                {names.team(product)} / {names.path(product)}
              </p>
              <dl className="grid grid-cols-[10rem_1fr] items-center gap-x-4 gap-y-2 text-body-xs-regular">
                {rows.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-tertiary">{label}</dt>
                    <dd className="min-w-0 text-primary">{value}</dd>
                  </div>
                ))}
              </dl>
              {author && product.status_comment_at && (
                <p className="text-caption-md-regular text-tertiary">
                  {author}, {calculateTimeAgo(product.status_comment_at)}
                </p>
              )}
              {isLimited && <p className="text-body-xs-regular text-tertiary">{t("product_board.limited")}</p>}
              {!isLimited && isDescriptionLoaded && currentWorkspace && (
                <section aria-label={t("description")} className="space-y-1">
                  <h6 className="text-body-sm-semibold text-primary">{t("description")}</h6>
                  {isEditable ? (
                    <div className="rounded-md border border-subtle px-2 py-1">
                      <RichTextEditor
                        editable
                        id={`card-${product.id}`}
                        initialValue={opened.description_html || "<p></p>"}
                        workspaceSlug={workspaceSlug}
                        workspaceId={currentWorkspace.id}
                        projectId={product.project_id ?? undefined}
                        containerClassName="border-none p-0! min-h-24"
                        onChange={(_json, html) => set("description_html", html)}
                        searchMentionCallback={async (payload) =>
                          await workspaceService.searchEntity(workspaceSlug, {
                            ...payload,
                            project_id: product.project_id ?? undefined,
                          })
                        }
                        uploadFile={async (blockId, file) => {
                          const { asset_id } = await uploadEditorAsset({
                            blockId,
                            data: { entity_identifier: product.id, entity_type: EFileAssetType.ISSUE_DESCRIPTION },
                            file,
                            projectId: product.project_id ?? undefined,
                            workspaceSlug,
                          });
                          return asset_id;
                        }}
                        duplicateFile={async (assetId: string) => {
                          const { asset_id } = await duplicateEditorAsset({
                            assetId,
                            entityType: EFileAssetType.ISSUE_DESCRIPTION,
                            projectId: product.project_id ?? undefined,
                            workspaceSlug,
                          });
                          return asset_id;
                        }}
                      />
                    </div>
                  ) : (
                    opened.description_html && (
                      <RichTextEditor
                        editable={false}
                        id={product.id}
                        initialValue={opened.description_html}
                        workspaceSlug={workspaceSlug}
                        workspaceId={currentWorkspace.id}
                        projectId={product.project_id ?? undefined}
                        containerClassName="border-none p-0!"
                      />
                    )
                  )}
                </section>
              )}
              {!!detail?.tasks?.length && (
                <section aria-label={t("product.items")} className="space-y-1">
                  <h6 className="text-body-sm-semibold text-primary">
                    {t("product.items")} {detail.tasks.length}
                  </h6>
                  <ul className="space-y-1 text-body-xs-regular">
                    {detail.tasks.map((task) => (
                      <li key={task.id} className="flex gap-2">
                        <span className="text-tertiary">
                          {product.project_identifier}-{task.sequence_id}
                        </span>
                        <span className="grow text-primary">{task.name}</span>
                        <span className="text-tertiary">{task.state_name}</span>
                        <span className="text-tertiary">{renderFormattedDate(task.target_date) ?? ""}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {!!detail?.meetings?.length && (
                <section aria-label={t("meeting.meetings")} className="space-y-1">
                  <h6 className="text-body-sm-semibold text-primary">
                    {t("meeting.meetings")} {detail.meetings.length}
                  </h6>
                  <ul className="space-y-1 text-body-xs-regular">
                    {detail.meetings.map((meeting) => (
                      <li key={meeting.id} className="flex gap-2">
                        <span className="text-tertiary">{formatMeetingTime(meeting, timeZone, currentLocale)}</span>
                        <span className="text-primary">{meeting.name}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {product.can_open && (
                <Link
                  href={`/${workspaceSlug}/browse/${product.project_identifier}-${product.sequence_id}/`}
                  className="text-body-xs-medium text-accent-primary hover:underline"
                >
                  {t("product_board.open_in_project")}
                </Link>
              )}
            </div>
          </DialogBody>
        </DialogMain>
        <DialogActions>
          {error && (
            <p role="alert" data-card-error className="mr-auto text-body-xs-regular text-danger-primary">
              {error}
            </p>
          )}
          {isEditable ? (
            <>
              <Button variant="secondary" size="md" stretch="auto" onClick={onClose} label={t("cancel")} />
              <Button
                variant="primary"
                size="md"
                stretch="auto"
                loading={isSaving}
                disabled={!isLimited && !isDescriptionLoaded}
                onClick={() => void handleSave()}
                label={t("save")}
              />
            </>
          ) : (
            <Button variant="secondary" size="md" stretch="auto" onClick={onClose} label={t("close")} />
          )}
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
});
