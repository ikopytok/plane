/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Signing in and the site root open a workspace at its home page. A link to the home page opens it too.
// The mark tells the two apart, so that a user who hid the home item lands on a team after signing in.
const KEY = "plane_sign_in_landing";

export const markSignInLanding = (workspaceSlug: string) => {
  if (typeof window === "undefined" || !workspaceSlug) return;
  try {
    window.sessionStorage.setItem(KEY, workspaceSlug);
  } catch {
    // without storage the home page simply opens
  }
};

/** Whether the home page of this workspace was opened by signing in; the mark is used up. */
export const takeSignInLanding = (workspaceSlug: string): boolean => {
  if (typeof window === "undefined") return false;
  try {
    const marked = window.sessionStorage.getItem(KEY);
    if (marked === null) return false;
    window.sessionStorage.removeItem(KEY);
    return marked === workspaceSlug;
  } catch {
    return false;
  }
};
