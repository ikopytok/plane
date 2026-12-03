/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { isEqual } from "lodash-es";
import { useEffect, useMemo, useRef, useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
// plane imports
import { useTranslation } from "@plane/i18n";
import type { TActivityItem } from "@plane/types";
// components
import { LogoSpinner } from "@/components/common/logo-spinner";
import { PageHead } from "@/components/core/page-title";
import { IssuePeekOverview } from "@/components/issues/peek-overview";
import { SCALES } from "@/components/product-board/board";
import type { TScale } from "@/components/product-board/board";
import { BoardFieldsButton } from "@/components/product-board/board-fields-dialog";
import { OptionSwitch } from "@/components/product-board/root";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";
import { useTeam } from "@/hooks/store/use-team";
import { useUser } from "@/hooks/store/user";
// services
import { CurrentActivityService } from "@/services/current-activity.service";
// local imports
import { ActivityFilters, PeopleTeamFilters } from "./filters";
import { defaultListFilters, defaultPeopleFilters, localToday, matchesActivity, peopleToLoad } from "./helper";
import type { TListFilters, TPeopleFilters } from "./helper";
import { ActivityKanbanView, ActivityTableView, ActivityTimelineView, usePersonGroups } from "./views";

const service = new CurrentActivityService();
const VIEWS = ["timeline", "table", "kanban"] as const;
type TView = (typeof VIEWS)[number];

type Props = { workspaceSlug: string };

/**
 * Work items of chosen people over a period, on the frame of the product board. Every visit starts the same:
 * the table, the week scale, the current week and the reader; only the fields are kept, on the server.
 */
export const CurrentActivityRoot = observer(function CurrentActivityRoot({ workspaceSlug }: Props) {
  const { t } = useTranslation();
  const { data: user } = useUser();
  const { getTeamMembers, fetchTeamMembers, portfolioMap } = useTeam();
  const { getProjectById } = useProject();
  const { peekIssue, setPeekIssue } = useIssueDetail();
  // states
  const [view, setView] = useState<TView>("table");
  const [scale, setScale] = useState<TScale>("week");
  // whose items, and the filters of the block under the views: each block resets on its own
  const [whose, setWhose] = useState<TPeopleFilters>(() => defaultPeopleFilters(user?.id));
  const [filters, setFilters] = useState<TListFilters>(defaultListFilters);
  // derived values
  const initial = useMemo(defaultListFilters, []);
  const teamMembers = whose.team ? (getTeamMembers(whose.team)?.map((member) => member.member) ?? null) : null;
  const isTeamLoading = !!whose.team && teamMembers === null;
  const people = peopleToLoad(whose.people, whose.team ? (teamMembers ?? []) : null);

  // the reader may be known only after the first draw; a reset of the block later keeps it empty
  const isReaderSet = useRef(!!user?.id);
  useEffect(() => {
    if (!user?.id || isReaderSet.current) return;
    isReaderSet.current = true;
    setWhose((current) => (current.people.length || current.team ? current : defaultPeopleFilters(user.id)));
  }, [user?.id]);

  useEffect(() => {
    if (whose.team) void fetchTeamMembers(workspaceSlug, whose.team);
  }, [fetchTeamMembers, whose.team, workspaceSlug]);

  // a portfolio or a project outside a newly chosen team is let go
  const changeWhose = (changes: Partial<TPeopleFilters>) => {
    setWhose((current) => ({ ...current, ...changes }));
    const team = changes.team;
    if (!team) return;
    setFilters((current) => ({
      ...current,
      portfolio: current.portfolio.filter((id) => portfolioMap[id]?.team === team),
      project: current.project.filter((id) => portfolioMap[getProjectById(id)?.portfolio ?? ""]?.team === team),
    }));
  };

  const { data, error, mutate } = useSWR(
    isTeamLoading || !people.length
      ? null
      : ["CURRENT_ACTIVITY", workspaceSlug, people.join(), filters.from, filters.to],
    () => service.list(workspaceSlug, { people, from: filters.from, to: filters.to }),
    { keepPreviousData: true }
  );

  // changes made in the peek view show once it closes
  const wasPeeked = useRef(false);
  useEffect(() => {
    if (peekIssue) wasPeeked.current = true;
    else if (wasPeeked.current) {
      wasPeeked.current = false;
      void mutate();
    }
  }, [peekIssue, mutate]);

  // nobody to show, or a chosen person outside the chosen team: nothing is loaded and nothing shows
  const loaded = people.length ? (data ?? null) : [];
  const today = localToday();
  const shown = (loaded ?? []).filter((item) => matchesActivity(item, filters, today));
  const groups = usePersonGroups(shown, people);

  const open = (item: TActivityItem) => {
    if (item.project_id) setPeekIssue({ workspaceSlug, projectId: item.project_id, issueId: item.id });
  };
  const common = { workspaceSlug, items: shown, groups, onOpen: open };

  return (
    <div className="flex size-full flex-col gap-3 overflow-hidden px-page-x py-4">
      <PageHead title={t("current_activity.title")} />
      <div className="flex flex-wrap items-center gap-3">
        <OptionSwitch
          label={t("product_board.view")}
          options={VIEWS}
          value={view}
          getLabel={(option) => t(`product_board.views.${option}`)}
          onChange={setView}
        />
        <BoardFieldsButton workspaceSlug={workspaceSlug} view={view} scope="activity" />
        <PeopleTeamFilters workspaceSlug={workspaceSlug} filters={whose} onChange={changeWhose} />
        {view === "timeline" && (
          <OptionSwitch
            label={t("product_board.scale")}
            options={SCALES}
            value={scale}
            getLabel={(option) => t(`product_board.scales.${option}`)}
            onChange={setScale}
          />
        )}
        <span role="status" className="ml-auto text-caption-md-regular text-tertiary">
          {t("product_board.shown", { shown: shown.length, total: loaded?.length ?? 0 })}
        </span>
      </div>
      <ActivityFilters
        workspaceSlug={workspaceSlug}
        items={loaded ?? []}
        team={whose.team}
        filters={filters}
        onChange={(changes) => setFilters((current) => ({ ...current, ...changes }))}
        onReset={() => setFilters(initial)}
        isChanged={!isEqual(filters, initial)}
      />
      <div className="min-h-0 grow">
        {error && !data ? (
          <p className="text-body-sm-regular text-tertiary">{t("something_went_wrong_please_try_again")}</p>
        ) : loaded === null || isTeamLoading ? (
          <div className="grid size-full place-items-center">
            <LogoSpinner />
          </div>
        ) : shown.length === 0 ? (
          <p className="text-body-sm-regular text-tertiary">{t("current_activity.empty")}</p>
        ) : view === "timeline" ? (
          <ActivityTimelineView {...common} scale={scale} />
        ) : view === "table" ? (
          <ActivityTableView {...common} />
        ) : (
          <ActivityKanbanView {...common} />
        )}
      </div>
      <IssuePeekOverview />
    </div>
  );
});
