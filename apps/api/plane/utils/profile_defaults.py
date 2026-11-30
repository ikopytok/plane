# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""What a profile starts with in this fork, wherever the user comes from."""

# Module imports
from plane.db.models import Profile


def new_profile_defaults():
    """Russian and a week from Monday; the model defaults stay, so no migration is needed."""
    return {"language": "ru", "start_of_the_week": Profile.MONDAY}
