/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// components
import { CurrentActivityRoot } from "@/components/current-activity/root";
// local imports
import type { Route } from "./+types/page";

export default function CurrentActivityPage({ params }: Route.ComponentProps) {
  return <CurrentActivityRoot workspaceSlug={params.workspaceSlug} />;
}
