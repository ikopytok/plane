/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IProject } from "@plane/types";
import { getRandomCoverImage } from "@/helpers/cover-image.helper";

export const getProjectFormValues = (): Partial<IProject> => ({
  cover_image_url: getRandomCoverImage(),
  description: "",
  // the "↳" arrow every new project starts with; it can be changed later as before
  logo_props: {
    in_use: "icon",
    icon: { name: "subdirectory_arrow_right", color: "#6d7b8a" },
  },
  identifier: "",
  name: "",
  network: 2,
  project_lead: null,
});
