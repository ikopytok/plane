/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// components
import { useTranslation } from "@plane/i18n";
import { AppHeader } from "@/components/core/app-header";
import { ContentWrapper } from "@/components/core/content-wrapper";
import { PageHead } from "@/components/core/page-title";
import { WorkspaceHomeView } from "@/components/home";
// hooks
import { useTeam } from "@/hooks/store/use-team";
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useAppRouter } from "@/hooks/use-app-router";
import { useSidebarSectionPreferences } from "@/hooks/use-navigation-preferences";
import { takeSignInLanding } from "@/lib/sign-in-landing";
// local components
import { WorkspaceDashboardHeader } from "./header";

function WorkspaceDashboardPage() {
  const { currentWorkspace } = useWorkspace();
  const { workspaceSlug } = useParams();
  const router = useAppRouter();
  const { isLoaded, isHomeShown } = useSidebarSectionPreferences();
  const { activeTeams } = useTeam();
  // opened by signing in rather than by a link; read once
  const [isSignInLanding] = useState(() => takeSignInLanding(workspaceSlug?.toString() ?? ""));
  const [isDecided, setIsDecided] = useState(!isSignInLanding);
  const firstTeamId = activeTeams[0]?.id;

  // without the home item in the sidebar, signing in opens the first team instead
  useEffect(() => {
    if (isDecided || !isLoaded) return;
    if (isHomeShown) {
      setIsDecided(true);
      return;
    }
    if (!firstTeamId) return;
    router.replace(`/${workspaceSlug?.toString()}/teams/${firstTeamId}`);
  }, [isDecided, isLoaded, isHomeShown, firstTeamId, router, workspaceSlug]);
  const { t } = useTranslation();
  // derived values
  const pageTitle = currentWorkspace?.name ? `${currentWorkspace?.name} - ${t("home.title")}` : undefined;

  // nothing flashes while it is decided
  if (!isDecided) return null;

  return (
    <>
      <AppHeader header={<WorkspaceDashboardHeader />} />
      <ContentWrapper>
        <PageHead title={pageTitle} />
        <WorkspaceHomeView />
      </ContentWrapper>
    </>
  );
}

export default observer(WorkspaceDashboardPage);
