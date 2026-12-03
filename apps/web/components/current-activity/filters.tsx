/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { sortBy } from "lodash-es";
import { useId, useState } from "react";
import { observer } from "mobx-react";
import { Button } from "@makeplane/propel/components/button";
import { Checkbox } from "@makeplane/propel/components/checkbox";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@makeplane/propel/components/popover";
import { Switch } from "@makeplane/propel/components/switch";
import { ChevronDownOutline, CloseOutline } from "@makeplane/propel/icons";
// plane imports
import { Select } from "@plane/blocks/select";
import { useTranslation } from "@plane/i18n";
import type { TActivityItem } from "@plane/types";
import { cn } from "@plane/utils";
// components
import { BOARD_FRAME_CLASS, DEADLINE_RANGES, STATE_GROUPS, optionTextClass } from "@/components/product-board/board";
import { PRIORITIES } from "@/components/products/priority-badge";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useProject } from "@/hooks/store/use-project";
import { useTeam } from "@/hooks/store/use-team";
import { useProductTypes } from "@/hooks/use-product-types";
// local imports
import { matchesName, priorityKeyOf } from "./helper";
import type { TListFilters, TPeopleFilters } from "./helper";

type TOption = { id: string; name: string };
type TListKey = "kind" | "type" | "portfolio" | "project" | "status" | "priority" | "deadline";

const LIST_KEYS: TListKey[] = ["kind", "type", "portfolio", "project", "status", "priority", "deadline"];
const KINDS = ["task", "product", "meeting"] as const;

const WORK_PRIORITIES = ["urgent", "high", "medium", "low", "none"] as const;
const inputClassName = "h-7 rounded-md border border-strong bg-layer-2 px-2";
const pillClassName =
  "flex h-7 items-center gap-1 rounded-full border border-strong bg-layer-2 px-3 hover:bg-layer-transparent-hover focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:outline-none";

type TPeopleProps = {
  workspaceSlug: string;
  value: string[];
  onChange: (people: string[]) => void;
};

/** Members of the workspace by their full names; the words of the search may be parts of either name. */
const PeopleFilter = observer(function PeopleFilter({ workspaceSlug, value, onChange }: TPeopleProps) {
  const { t } = useTranslation();
  const searchId = useId();
  const [query, setQuery] = useState("");
  const {
    getUserDetails,
    workspace: { getWorkspaceMemberIds },
  } = useMember();
  const people = sortBy(
    getWorkspaceMemberIds(workspaceSlug)
      .map((id) => {
        const user = getUserDetails(id);
        if (!user) return null;
        const full = [user.first_name, user.last_name].filter(Boolean).join(" ").trim();
        return { id, name: full || user.display_name };
      })
      .filter((person): person is TOption => person !== null),
    (person) => person.name.toLocaleLowerCase()
  );
  const shown = people.filter((person) => matchesName(person.name, query));
  const chosen = people.filter((person) => value.includes(person.id));
  const label = t("current_activity.user");
  const toggle = (id: string, isChosen: boolean) =>
    onChange(isChosen ? [...value, id] : value.filter((other) => other !== id));

  return (
    <span data-filter="people" className="flex items-center gap-0.5">
      <Popover onOpenChange={(isOpen) => !isOpen && setQuery("")}>
        <PopoverTrigger
          render={
            <button type="button" className={pillClassName}>
              <span data-selected={chosen.length > 0} className={`truncate ${optionTextClass(chosen.length > 0)}`}>
                {label}
                {chosen.length > 0 &&
                  `: ${chosen.length === 1 ? chosen[0].name : t("current_activity.users_selected", { count: chosen.length })}`}
              </span>
              <Icon icon={ChevronDownOutline} size="xs" tint="muted" />
            </button>
          }
        />
        <PopoverContent side="bottom" align="start" sideOffset={4}>
          <div className="flex w-72 flex-col gap-2 p-1">
            <input
              id={searchId}
              type="search"
              // oxlint-disable-next-line jsx_a11y/no-autofocus -- the list is searched right away
              autoFocus
              aria-label={t("current_activity.search_people")}
              placeholder={t("current_activity.search_people")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className={cn(inputClassName, "w-full text-body-xs-regular text-primary")}
            />
            <div
              role="listbox"
              aria-multiselectable
              aria-label={label}
              className="flex max-h-72 flex-col overflow-y-auto"
            >
              {shown.length === 0 && (
                <p className="px-2 py-1.5 text-body-xs-regular text-tertiary">{t("current_activity.no_people")}</p>
              )}
              {shown.map((person) => {
                const isChosen = value.includes(person.id);
                return (
                  <label
                    key={person.id}
                    role="option"
                    aria-selected={isChosen}
                    data-person={person.id}
                    className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-body-xs-regular text-primary hover:bg-layer-transparent-hover"
                  >
                    <Checkbox checked={isChosen} onCheckedChange={(checked) => toggle(person.id, !!checked)} />
                    {person.name}
                  </label>
                );
              })}
            </div>
          </div>
        </PopoverContent>
      </Popover>
      {chosen.length > 0 && (
        <IconButton
          variant="ghost"
          size="sm"
          icon={<Icon icon={CloseOutline} />}
          aria-label={t("current_activity.reset_filter")}
          title={t("current_activity.reset_filter")}
          onClick={() => onChange([])}
        />
      )}
    </span>
  );
});

type TPeopleTeamProps = {
  workspaceSlug: string;
  filters: TPeopleFilters;
  onChange: (changes: Partial<TPeopleFilters>) => void;
};

/** A cross that clears one filter, shown only while the filter has a value. */
function ResetOne({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <IconButton
      variant="ghost"
      size="sm"
      icon={<Icon icon={CloseOutline} />}
      aria-label={label}
      title={label}
      onClick={onClick}
    />
  );
}

/**
 * Whose items show: the people and the team, in a frame of their own beside the views. Always in sight; with
 * neither chosen nothing shows.
 */
export const PeopleTeamFilters = observer(function PeopleTeamFilters(props: TPeopleTeamProps) {
  const { workspaceSlug, filters, onChange } = props;
  const { t } = useTranslation();
  const { activeTeams } = useTeam();
  const teams: TOption[] = activeTeams.map((team) => ({ id: team.id, name: team.name }));
  const label = t("current_activity.team");

  return (
    <div
      role="group"
      aria-label={t("current_activity.whose")}
      data-people-team
      className={cn(BOARD_FRAME_CLASS, "flex items-center gap-1")}
    >
      <PeopleFilter workspaceSlug={workspaceSlug} value={filters.people} onChange={(people) => onChange({ people })} />
      {/* one team at a time: it narrows the people, not the projects */}
      <span data-filter-wrap="team" className="flex items-center gap-0.5">
        <Select<TOption>
          multiple
          getValues={() => teams}
          value={teams.filter((team) => team.id === filters.team)}
          onChange={(ids) => onChange({ team: ids.at(-1) ?? null })}
          getOptionValue={(option) => option.id}
          getOptionLabel={(option) => option.name}
          placeholder={label}
          pinSelected={false}
        >
          <Select.Trigger<TOption> variant="pill-md">
            {(selected) => (
              <span
                data-filter="team"
                data-selected={selected.length > 0}
                className={`truncate ${optionTextClass(selected.length > 0)}`}
              >
                {label}
                {selected.length > 0 && `: ${selected[0].name}`}
              </span>
            )}
          </Select.Trigger>
        </Select>
        {filters.team && <ResetOne label={t("current_activity.reset_team")} onClick={() => onChange({ team: null })} />}
      </span>
      {(filters.people.length > 0 || filters.team) && (
        <Button
          variant="ghost"
          size="sm"
          stretch="auto"
          label={t("product_board.reset")}
          onClick={() => onChange({ people: [], team: null })}
        />
      )}
    </div>
  );
});

type Props = {
  workspaceSlug: string;
  /** The loaded items: they give the options of the product type and the priority. */
  items: TActivityItem[];
  /** The chosen team narrows the portfolios and the projects to choose from. */
  team: string | null;
  filters: TListFilters;
  onChange: (changes: Partial<TListFilters>) => void;
  onReset: () => void;
  isChanged: boolean;
};

export const ActivityFilters = observer(function ActivityFilters(props: Props) {
  const { workspaceSlug, items, team, filters, onChange, onReset, isChanged } = props;
  const { t } = useTranslation();
  const { portfolioMap, getTeamPortfolios } = useTeam();
  const { joinedProjectIds, getProjectById } = useProject();
  const { typeMap } = useProductTypes(workspaceSlug);

  const collect = (key: (item: TActivityItem) => string, name: (item: TActivityItem) => string) =>
    sortBy(
      [...new Map(items.map((item) => [key(item), name(item)]))].map(([id, label]) => ({ id, name: label })),
      (option) => option.name.toLocaleLowerCase()
    );
  const priorityName = (item: TActivityItem) => {
    const key = priorityKeyOf(item);
    const [, value] = key.split(":");
    return key.startsWith("product:")
      ? `${t(`product.priorities.${value}`)} (${t("current_activity.kinds.product")})`
      : value === "none"
        ? t("none")
        : t(`issue.priority.${value}`);
  };
  const priorityOrder = (id: string) => {
    const [group, value] = id.split(":");
    return group === "product"
      ? PRIORITIES.indexOf(value as (typeof PRIORITIES)[number])
      : 100 + WORK_PRIORITIES.indexOf(value as (typeof WORK_PRIORITIES)[number]);
  };
  const byName = (options: TOption[]) => sortBy(options, (option) => option.name.toLocaleLowerCase());
  // with a team chosen, only its portfolios and the projects in them
  const portfolios = byName(
    (team
      ? getTeamPortfolios(team, false)
      : Object.values(portfolioMap).filter((portfolio) => !portfolio.archived_at)
    ).map((portfolio) => ({ id: portfolio.id, name: portfolio.name }))
  );
  const projects = byName(
    joinedProjectIds
      .map((id) => getProjectById(id))
      .filter((project) => !!project && (!team || portfolioMap[project.portfolio ?? ""]?.team === team))
      .map((project) => ({ id: project!.id, name: project!.name }))
  );

  const options: Record<TListKey, TOption[]> = {
    kind: KINDS.map((id) => ({ id, name: t(`current_activity.kinds.${id}`) })),
    type: collect(
      (item) => item.product_type_id,
      (item) => typeMap[item.product_type_id]?.name ?? ""
    ).filter((option) => option.id && option.name),
    portfolio: portfolios,
    project: projects,
    status: STATE_GROUPS.map((id) => ({ id, name: t(`workspace_projects.state.${id}`) })),
    priority: sortBy(collect(priorityKeyOf, priorityName), (option) => priorityOrder(option.id)),
    deadline: DEADLINE_RANGES.map((id) => ({ id, name: t(`product_board.deadline_ranges.${id}`) })),
  };
  const labels: Record<TListKey, string> = {
    kind: t("current_activity.kind"),
    type: t("current_activity.product_type"),
    portfolio: t("current_activity.portfolio"),
    project: t("current_activity.project"),
    status: t("common.state"),
    priority: t("current_activity.priority"),
    deadline: t("product.deadline"),
  };

  const renderSelect = (key: TListKey) => (
    <Select<TOption>
      key={key}
      multiple
      getValues={() => options[key]}
      value={options[key].filter((option) => filters[key].includes(option.id))}
      onChange={(ids) => onChange({ [key]: ids })}
      getOptionValue={(option) => option.id}
      getOptionLabel={(option) => option.name}
      placeholder={labels[key]}
      pinSelected={false}
    >
      <Select.Trigger<TOption> variant="pill-md">
        {(selected) => (
          <span
            data-filter={key}
            data-selected={selected.length > 0}
            className={`truncate ${optionTextClass(selected.length > 0)}`}
          >
            {labels[key]}
            {selected.length > 0 && `: ${selected.length === 1 ? selected[0].name : selected.length}`}
          </span>
        )}
      </Select.Trigger>
    </Select>
  );

  return (
    <div className={cn(BOARD_FRAME_CLASS, "flex flex-wrap items-center gap-2")}>
      {LIST_KEYS.map(renderSelect)}
      {/* the period moves to the next line as a whole */}
      <span className="flex shrink-0 items-center gap-1 whitespace-nowrap">
        <input
          type="date"
          required
          aria-label={t("product_board.period_from")}
          className={`${inputClassName} ${optionTextClass(true)}`}
          value={filters.from}
          max={filters.to}
          onChange={(event) => event.target.value && onChange({ from: event.target.value })}
        />
        <span aria-hidden>–</span>
        <input
          type="date"
          required
          aria-label={t("product_board.period_to")}
          className={`${inputClassName} ${optionTextClass(true)}`}
          value={filters.to}
          min={filters.from}
          onChange={(event) => event.target.value && onChange({ to: event.target.value })}
        />
      </span>
      <label className="ml-2 flex items-center gap-1.5 text-body-xs-regular text-secondary">
        <Switch
          size="sm"
          checked={filters.isDeadlineThisWeek}
          onCheckedChange={(isDeadlineThisWeek) => onChange({ isDeadlineThisWeek })}
          aria-label={t("current_activity.deadline_this_week")}
        />
        {t("current_activity.deadline_this_week")}
      </label>
      {isChanged && (
        <Button variant="ghost" size="sm" stretch="auto" label={t("product_board.reset")} onClick={onReset} />
      )}
    </div>
  );
});
