/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TActivityItem } from "@plane/types";
// local imports
import { DEADLINE_RANGES, SOON_DAYS, addDays } from "@/components/product-board/board";

/** Today as the reader's calendar has it. */
export const localToday = (): string => new Date().toLocaleDateString("en-CA");

/** Monday and Sunday of the week of a day: 2 December 2026 gives 30 November – 6 December. */
export const weekOf = (day: string): { from: string; to: string } => {
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  const from = addDays(day, -weekday);
  return { from, to: addDays(from, 6) };
};

/** The last day of an item: its end, or its only date. */
export const lastDayOf = (item: Pick<TActivityItem, "start_date" | "target_date">): string | null =>
  item.target_date ?? item.start_date;

/** The filters of the page; none of them is kept between visits. */
export type TActivityFilters = {
  people: string[];
  team: string | null;
  from: string;
  to: string;
  type: string[];
  status: string[];
  priority: string[];
  deadline: string[];
  isDeadlineThisWeek: boolean;
};

export const defaultFilters = (userId: string | undefined): TActivityFilters => ({
  people: userId ? [userId] : [],
  team: null,
  ...weekOf(localToday()),
  type: [],
  status: [],
  priority: [],
  deadline: [],
  isDeadlineThisWeek: false,
});

/** The value of the type filter: the kind of a task or a meeting, the type of a product. */
export const typeKeyOf = (item: TActivityItem): string =>
  item.kind === "product" ? `product:${item.product_type_id}` : item.kind;

/** The value of the priority filter, the product's own for a product. */
export const priorityKeyOf = (item: TActivityItem): string =>
  item.kind === "product" ? `product:${item.priority}` : `work:${item.work_priority ?? "none"}`;

const CLOSED = new Set(["completed", "cancelled"]);

const rangeOf = (daysLeft: number | null): (typeof DEADLINE_RANGES)[number] | null => {
  if (daysLeft === null) return null;
  if (daysLeft < 0) return "passed";
  return daysLeft <= SOON_DAYS ? "under_week" : "over_week";
};

/** Whether an item passes the filters the page applies itself; all of them at once. */
export const matchesActivity = (item: TActivityItem, filters: TActivityFilters, today: string): boolean => {
  // finished and cancelled items show only when the state filter asks for them
  if (filters.status.length ? !filters.status.includes(item.state_group) : CLOSED.has(item.state_group)) return false;
  if (filters.type.length && !filters.type.includes(typeKeyOf(item))) return false;
  if (filters.priority.length && !filters.priority.includes(priorityKeyOf(item))) return false;
  if (filters.deadline.length) {
    const range = rangeOf(item.days_left);
    if (!range || !filters.deadline.includes(range)) return false;
  }
  if (filters.isDeadlineThisWeek) {
    // the week of today, whatever the period is
    const week = weekOf(today);
    const last = lastDayOf(item);
    if (!last || last < week.from || last > week.to) return false;
  }
  return true;
};

/**
 * Whose items to load: the chosen people, narrowed to the members of the chosen team; with nobody chosen,
 * the whole team.
 */
export const peopleToLoad = (people: string[], teamMembers: string[] | null): string[] => {
  if (teamMembers === null) return people;
  if (!people.length) return teamMembers;
  return people.filter((id) => teamMembers.includes(id));
};

/** Words of the query, each found anywhere in the full name, in any order, whatever the case. */
export const matchesName = (name: string, query: string): boolean => {
  const text = name.toLocaleLowerCase();
  return query
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
};
