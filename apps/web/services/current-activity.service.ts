/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import type { TActivityItem } from "@plane/types";
// services
import { APIService } from "@/services/api.service";

export type TActivityQuery = { people: string[]; from: string; to: string };

export class CurrentActivityService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  /** Work items of the people whose days meet the period, among the ones the reader may see. */
  async list(workspaceSlug: string, query: TActivityQuery): Promise<TActivityItem[]> {
    const response: { data: TActivityItem[] } = await this.get(`/api/workspaces/${workspaceSlug}/current-activity/`, {
      params: { people: query.people.join(), from: query.from, to: query.to },
    });
    return response.data;
  }
}
