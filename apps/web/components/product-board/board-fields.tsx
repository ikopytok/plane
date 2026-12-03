/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { LinkOutline } from "@makeplane/propel/icons";
// plane imports
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import { cn } from "@plane/utils";
import { PriorityIcon } from "@plane/blocks/icons";
import type { TActivityItem, TBoardField, TBoardProduct, TBoardState, TBoardView } from "@plane/types";
// components
import { ProductIndicatorBadge } from "@/components/products/indicator-badge";
import { PRIORITIES, ProductPriorityBadge } from "@/components/products/priority-badge";
import { WorkItemKindIcon } from "@/components/products/kind-icon";
import { ProductTypeBadge, getTypeColor, productTint } from "@/components/products/type-badge";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useWorkspace } from "@/hooks/store/use-workspace";
// local imports
import { INDICATORS, STATE_GROUPS } from "./board";
import { BoardDaysLeft, daysLeftOf } from "./deadline-badge";
import { BoardCommentField, BoardDateField, BoardProgressField, BoardStateField } from "./fields";
import type { TSave } from "./fields";
import { useBoardNames } from "./use-names";

/** Every field a view may show, in the order the settings list them. */
export const BOARD_FIELDS: TBoardField[] = [
  "name",
  "identifier",
  "team",
  "portfolio",
  "project",
  "type",
  "owner",
  "start_date",
  "target_date",
  "state",
  "comment",
  "progress",
  "manual_progress",
  "priority",
  "link",
  "indicator",
  "days_left",
];

/** What each view shows until its reader changes it: what it showed before the setting, with the priority. */
export const DEFAULT_BOARD_FIELDS: Record<TBoardView, TBoardField[]> = {
  timeline: ["name", "type", "portfolio", "project", "priority"],
  table: [
    "team",
    "portfolio",
    "project",
    "name",
    "type",
    "priority",
    "owner",
    "start_date",
    "target_date",
    "state",
    "comment",
    "progress",
    "manual_progress",
    "indicator",
  ],
  kanban: ["name", "type", "priority", "portfolio", "project", "state", "days_left"],
};

/**
 * Whose settings the shared parts of the board read and write: the product board's or the "Current activity"
 * page's. The product board passes nothing and keeps its own.
 */
export type TFieldsScope = "products" | "activity";

/** The fields of the "Current activity" page until its reader changes them. */
export const DEFAULT_ACTIVITY_FIELDS: Record<TBoardView, TBoardField[]> = {
  timeline: ["name", "type", "owner", "project"],
  table: ["name", "type", "owner", "project", "team", "start_date", "target_date", "state", "days_left"],
  kanban: ["name", "type", "owner", "project", "days_left"],
};

const SETTINGS = {
  products: { fields: "product_board_fields", width: "product_board_timeline_width", defaults: DEFAULT_BOARD_FIELDS },
  activity: { fields: "activity_fields", width: "activity_timeline_width", defaults: DEFAULT_ACTIVITY_FIELDS },
} as const;

const NAME_LIMIT = 25;

/** The name as the board shows it: at most 25 characters, longer ones cut to 22 and three dots. */
export const shortName = (name: string, limit = NAME_LIMIT, cut = NAME_LIMIT - 3, dots = "..."): string =>
  name.length > limit ? `${name.slice(0, cut)}${dots}` : name;

/** Short text as the timeline labels and the kanban show it: at most 21 characters, longer cut to 19 and two dots. */
export const shortText = (text: string): string => shortName(text, 21, 19, "..");

/**
 * Known fields of a saved setting. The former "days to deadline (status)" field gives its place to the number,
 * unless the number is there already.
 */
const cleanFields = (fields: readonly string[] | undefined): TBoardField[] | undefined => {
  if (!fields) return undefined;
  const next = fields.map((field) => (field === "deadline" && !fields.includes("days_left") ? "days_left" : field));
  return next.filter((field): field is TBoardField => BOARD_FIELDS.includes(field as TBoardField));
};

const cleanStored = (stored: Partial<Record<TBoardView, TBoardField[]>> | undefined) =>
  Object.fromEntries(Object.entries(stored ?? {}).map(([view, fields]) => [view, cleanFields(fields)])) as Partial<
    Record<TBoardView, TBoardField[]>
  >;

/** The fields with one of them moved to the given edge of another, as a column dragged in the table. */
export const reorder = (
  fields: TBoardField[],
  field: TBoardField,
  target: TBoardField,
  edge: "left" | "right"
): TBoardField[] => {
  if (field === target) return fields;
  const rest = fields.filter((other) => other !== field);
  const index = rest.indexOf(target);
  if (index === -1) return fields;
  rest.splice(edge === "left" ? index : index + 1, 0, field);
  return rest;
};

/** Fields of a view as its reader set them, and the way to change them. Must be used in an observer. */
export const useBoardFields = (workspaceSlug: string, view: TBoardView, scope: TFieldsScope = "products") => {
  const { t } = useTranslation();
  const { getProjectNavigationPreferences, updateProjectNavigationPreferences } = useWorkspace();
  const settings = SETTINGS[scope];
  const stored = getProjectNavigationPreferences(workspaceSlug)?.[settings.fields];
  const saved = cleanFields(stored?.[view]);
  // the name is always there, even in a setting saved by mistake without it
  const fields = saved?.length
    ? saved.includes("name")
      ? saved
      : ["name" as const, ...saved]
    : settings.defaults[view];

  const save = useCallback(
    async (next: TBoardField[]) => {
      try {
        await updateProjectNavigationPreferences(workspaceSlug, {
          [settings.fields]: { ...cleanStored(stored), [view]: next },
        });
      } catch {
        setToast({ type: "error", title: t("toast.error"), message: t("something_went_wrong_please_try_again") });
      }
    },
    [settings.fields, stored, t, updateProjectNavigationPreferences, view, workspaceSlug]
  );

  return { fields, save };
};

/** Width of the left part of the timeline as its reader dragged it, and the way to keep it. Must be used in an observer. */
export const useTimelineWidth = (workspaceSlug: string, scope: TFieldsScope = "products") => {
  const { t } = useTranslation();
  const { getProjectNavigationPreferences, updateProjectNavigationPreferences } = useWorkspace();
  const key = SETTINGS[scope].width;
  const width = getProjectNavigationPreferences(workspaceSlug)?.[key] ?? undefined;

  const save = useCallback(
    async (next: number) => {
      try {
        await updateProjectNavigationPreferences(workspaceSlug, { [key]: Math.round(next) });
      } catch {
        setToast({ type: "error", title: t("toast.error"), message: t("something_went_wrong_please_try_again") });
      }
    },
    [key, t, updateProjectNavigationPreferences, workspaceSlug]
  );

  return { width, save };
};

/** Names of the fields in the settings and as table headers. */
export const useFieldLabels = (scope: TFieldsScope = "products"): Record<TBoardField, string> => {
  const { t } = useTranslation();
  const labels: Record<TBoardField, string> = {
    name: t("product.kinds.product"),
    identifier: t("product_board.fields.labels.identifier"),
    team: t("product_board.team"),
    portfolio: t("team_structure.portfolio"),
    project: t("common.project"),
    type: t("product.type"),
    owner: t("product.owner"),
    start_date: t("start_date"),
    target_date: t("due_date"),
    state: t("common.state"),
    comment: t("product.status_comment"),
    progress: t("product_board.fields.labels.progress"),
    manual_progress: t("product_board.fields.labels.manual_progress"),
    priority: t("product.priority"),
    link: t("product_board.fields.labels.link"),
    indicator: t("product.indicator"),
    days_left: t("product_board.fields.labels.days_left"),
  };
  // the page lists every kind of work item: the type is the kind, or the type of a product
  if (scope === "activity") {
    labels.name = t("product_board.card.name");
    labels.type = t("current_activity.type");
  }
  return labels;
};

type TValueProps = {
  workspaceSlug: string;
  states: Record<string, TBoardState[]>;
  save: TSave;
  onOpen: (product: TBoardProduct) => void;
  /** The table edits the dates, the state, the comment and the manual progress in place. */
  isEditable?: boolean;
  /** How the name is shortened; the table and the kanban keep the usual way. */
  formatName?: (name: string) => string;
  /** How the status comment is shortened; the table shows it whole. */
  formatComment?: (comment: string) => string;
  /** An empty field gives nothing instead of a dash, so the view can leave it out with its room. */
  hideEmpty?: boolean;
  /**
   * Every field whole, as the timeline shows them: the name wraps word by word, the others stay on one line
   * and are not cut.
   */
  isWhole?: boolean;
  /** The "Current activity" page: work items of every kind, with their icons and the tint of products. */
  scope?: TFieldsScope;
};

const EMPTY = "—";

/** One field of a product, the same in every view. Must be used in an observer. */
export const useFieldValue = ({
  workspaceSlug,
  states,
  save,
  onOpen,
  isEditable = false,
  formatName = shortName,
  formatComment,
  hideEmpty = false,
  isWhole = false,
  scope = "products",
}: TValueProps) => {
  const isActivity = scope === "activity";
  const { t, currentLocale } = useTranslation();
  const names = useBoardNames(workspaceSlug);
  const { getUserDetails } = useMember();
  const href = (product: TBoardProduct) =>
    product.project_identifier && product.sequence_id !== null
      ? `/${workspaceSlug}/browse/${product.project_identifier}-${product.sequence_id}/`
      : null;
  const text = (value: string | null | undefined, shown: string | null | undefined = value) =>
    !value && hideEmpty ? null : (
      <span
        className={cn("text-caption-md-regular text-secondary", isWhole ? "whitespace-nowrap" : "truncate")}
        title={value || undefined}
      >
        {shown || EMPTY}
      </span>
    );
  const formatDate = (date: string | null) =>
    date
      ? new Date(`${date}T00:00:00Z`).toLocaleDateString(currentLocale, {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        })
      : null;

  return (field: TBoardField, product: TBoardProduct): ReactNode => {
    const link = href(product);
    switch (field) {
      case "name": {
        // whole, the name is plain text in the line of the fields: a button cannot break between lines
        const nameButton = isWhole ? (
          <span
            // oxlint-disable-next-line jsx_a11y/prefer-tag-over-role -- a button cannot break between lines
            role="button"
            tabIndex={0}
            data-name
            onClick={() => onOpen(product)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              onOpen(product);
            }}
            className="inline cursor-pointer text-body-xs-medium wrap-break-word text-primary hover:underline focus-visible:underline focus-visible:outline-none"
          >
            {product.name}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onOpen(product)}
            title={product.name}
            className="max-w-full truncate text-left text-body-xs-medium text-primary hover:underline"
          >
            {formatName(product.name)}
          </button>
        );
        if (!isActivity) return nameButton;
        // the kind first, and a product on the tint of its type, as in the layouts of a project
        const item = product as TActivityItem;
        const productType = item.kind === "product" ? names.typeOf(product) : undefined;
        if (isWhole)
          // the tint follows the text from line to line
          return (
            <span
              data-kind={item.kind}
              className={cn("inline box-decoration-clone", productType && "rounded-sm border px-1")}
              style={productType ? productTint(getTypeColor(productType)) : undefined}
            >
              <span className="me-1.5 inline-flex align-middle">
                <WorkItemKindIcon kind={item.kind} productTypeId={product.product_type_id} />
              </span>
              {nameButton}
            </span>
          );
        return (
          <span
            data-kind={item.kind}
            className={cn("flex max-w-full min-w-0 items-center gap-1.5", productType && "rounded-sm border px-1")}
            style={productType ? productTint(getTypeColor(productType)) : undefined}
          >
            <WorkItemKindIcon kind={item.kind} productTypeId={product.product_type_id} />
            {nameButton}
          </span>
        );
      }
      case "identifier": {
        const identifier = link ? `${product.project_identifier}-${product.sequence_id}` : null;
        return identifier && link ? (
          <Link href={link} className="text-caption-md-medium whitespace-nowrap text-accent-primary hover:underline">
            {identifier}
          </Link>
        ) : (
          text(null)
        );
      }
      case "link":
        return link ? (
          <Link
            href={link}
            aria-label={`${t("product_board.fields.labels.open")}: ${product.name}`}
            title={t("product_board.fields.labels.open")}
            className="inline-grid size-5 place-items-center rounded-sm text-accent-primary hover:bg-layer-transparent-hover"
          >
            <LinkOutline className="size-3.5" />
          </Link>
        ) : (
          text(null)
        );
      case "team":
        return text(names.team(product));
      case "portfolio":
        return text(product.is_limited ? t("product_board.closed_project") : names.portfolio(product));
      case "project":
        return text(product.is_limited ? t("product_board.closed_project") : names.project(product));
      case "type": {
        if (isActivity && (product as TActivityItem).kind !== "product") {
          const { kind } = product as TActivityItem;
          return (
            <span className="flex items-center gap-1 text-caption-md-regular whitespace-nowrap text-secondary">
              <WorkItemKindIcon kind={kind} />
              {t(`current_activity.kinds.${kind}`)}
            </span>
          );
        }
        const type = names.typeOf(product);
        if (!type && hideEmpty) return null;
        return <ProductTypeBadge type={type} useShortName />;
      }
      case "owner":
        if (isActivity) {
          const people = (product as TActivityItem).responsible_ids
            .map((id) => {
              // full names, as the people filter of the page lists them
              const user = getUserDetails(id);
              return [user?.first_name, user?.last_name].filter(Boolean).join(" ").trim() || user?.display_name;
            })
            .filter(Boolean)
            .join(", ");
          return text(people || null);
        }
        return text(names.owner(product));
      case "start_date":
      case "target_date":
        return isEditable ? (
          <BoardDateField product={product} save={save} field={field} />
        ) : (
          text(formatDate(product[field]))
        );
      case "state":
        return isEditable ? (
          <BoardStateField product={product} save={save} states={states[product.project_id ?? ""]} />
        ) : (
          text(product.state_name)
        );
      case "comment":
        return isEditable ? (
          <BoardCommentField product={product} save={save} isMultiline />
        ) : (
          text(
            product.status_comment,
            formatComment && product.status_comment ? formatComment(product.status_comment) : product.status_comment
          )
        );
      case "progress":
        return text(product.progress === null ? null : `${product.progress}%`);
      case "manual_progress":
        return isEditable ? (
          <BoardProgressField product={product} save={save} className="min-w-16" />
        ) : (
          text(product.manual_progress === null ? null : `${product.manual_progress}%`)
        );
      case "priority":
        if (isActivity && (product as TActivityItem).kind !== "product") {
          const priority = (product as TActivityItem).work_priority ?? "none";
          if (hideEmpty && priority === "none") return null;
          return <PriorityIcon priority={priority} />;
        }
        return <ProductPriorityBadge priority={product.priority} />;
      case "indicator":
        return <ProductIndicatorBadge indicator={product.indicator} />;
      case "days_left":
        // without an end date or once finished there is no number
        if (hideEmpty && daysLeftOf(product) === null) return null;
        return <BoardDaysLeft product={product} />;
    }
  };
};

/** Values to sort a column by. Must be used in an observer. */
export const useFieldSortValue = (workspaceSlug: string) => {
  const names = useBoardNames(workspaceSlug);
  return (field: TBoardField, product: TBoardProduct): string | number => {
    switch (field) {
      case "name":
        return product.name;
      case "identifier":
        return `${product.project_identifier ?? ""}-${String(product.sequence_id ?? 0).padStart(8, "0")}`;
      case "link":
        return product.sequence_id ?? 0;
      case "start_date":
      case "target_date":
        return product[field] ?? "";
      case "state":
        return STATE_GROUPS.indexOf(product.state_group);
      case "comment":
        return product.status_comment ?? "";
      case "progress":
        return product.progress ?? -1;
      case "manual_progress":
        return product.manual_progress ?? -1;
      case "priority":
        return PRIORITIES.indexOf(product.priority);
      case "indicator":
        return INDICATORS.indexOf(product.indicator);
      case "days_left":
        // finished products and the ones without an end date last
        return daysLeftOf(product) ?? Number.MAX_SAFE_INTEGER;
      case "type":
        return names.type(product);
      default:
        return names[field](product);
    }
  };
};

type TFlowProps = { fields: TBoardField[]; render: (field: TBoardField) => ReactNode };

/**
 * The fields of a timeline row as one run of text: each field stays whole, the name flows on from the field
 * before it and wraps word by word, its next lines starting at the left edge; the fields after it follow its
 * last word. An empty field is left out with its room.
 */
export function FieldsFlow({ fields, render }: TFlowProps) {
  return (
    <span className="block w-full min-w-0 leading-6">
      {fields.map((field) => {
        const value = render(field);
        if (value === null) return null;
        return (
          <span
            key={field}
            data-field={field}
            className={field === "name" ? "me-2 inline wrap-break-word" : "me-2 inline-flex max-w-full align-middle"}
          >
            {value}
          </span>
        );
      })}
    </span>
  );
}
