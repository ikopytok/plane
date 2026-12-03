/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TMeetingListItem } from "./meeting";
import type { TProductIndicator, TProductPriority } from "./product";
import type { TStateGroups } from "./state";
import type { TIssuePriorities } from "./issues";

/** Views of the product board. */
export type TBoardView = "timeline" | "table" | "kanban";

/** Fields a view of the product board may show; the name is always shown. */
export type TBoardField =
  | "name"
  | "identifier"
  | "team"
  | "portfolio"
  | "project"
  | "type"
  | "owner"
  | "start_date"
  | "target_date"
  | "state"
  | "comment"
  | "progress"
  | "manual_progress"
  | "priority"
  | "link"
  | "indicator"
  | "days_left";

/** "Days to deadline" of a product on the board: from its dates only, finished products by their state. */
export type TBoardDeadline = "not_started" | "soon" | "on_track" | "overdue" | "completed" | "cancelled";

/** A product on the board. In a closed project without access only the plain fields are given. */
export type TBoardProduct = {
  id: string;
  name: string;
  team_id: string;
  product_type_id: string;
  start_date: string | null;
  target_date: string | null;
  state_id: string;
  state_name: string;
  state_group: TStateGroups;
  progress: number | null;
  indicator: TProductIndicator;
  priority: TProductPriority;
  /** Days from today to the end date, negative once it passed; null without an end date. */
  days_left: number | null;
  deadline: TBoardDeadline;
  is_closed: boolean;
  is_limited: boolean;
  can_edit: boolean;
  can_open: boolean;
  // null without access to a closed project
  sequence_id: number | null;
  project_id: string | null;
  project_identifier: string | null;
  project_name: string | null;
  portfolio_id: string | null;
  owner_id: string | null;
  manual_progress: number | null;
  calculated_progress: number | null;
  total_tasks: number | null;
  completed_tasks: number | null;
  status_comment: string | null;
  status_comment_by: string | null;
  status_comment_at: string | null;
};

/** A work item on the "Current activity" page: a row of the board's shape for any kind. */
export type TActivityItem = TBoardProduct & {
  kind: "task" | "meeting" | "product";
  /** The owner of a product, the people assigned to a task or a meeting. */
  responsible_ids: string[];
  /** The priority of a task or a meeting; a product has its own one in `priority`. */
  work_priority: TIssuePriorities | null;
};

export type TBoardChanges = Partial<
  Pick<
    TBoardProduct,
    | "name"
    | "product_type_id"
    | "owner_id"
    | "start_date"
    | "target_date"
    | "state_id"
    | "priority"
    | "manual_progress"
    | "status_comment"
  > & { description_html: string }
>;

/** Who may own a product. */
export type TBoardOwner = { id: string; display_name: string };

export type TBoardState = { id: string; name: string; group: TStateGroups; color: string };

export type TBoardTask = {
  id: string;
  name: string;
  sequence_id: number;
  state_name: string;
  state_group: TStateGroups;
  target_date: string | null;
};

export type TBoardProductDetail = TBoardProduct & {
  description_html?: string;
  tasks?: TBoardTask[];
  meetings?: TMeetingListItem[];
};

export type TBoardPage = { results: TBoardProduct[]; total: number; next_offset: number | null };
