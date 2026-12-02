# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Python imports
from datetime import date
from uuid import UUID

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.utils.current_activity import activity_items

# Enough for a team; a longer list is a mistake of the client.
MAX_PEOPLE = 500


class CurrentActivityEndpoint(BaseAPIView):
    # Permission checks must not read a lagging replica.
    use_read_replica = False

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        """Work items of the given people whose days meet the period, among the ones the reader may see."""
        try:
            people = [UUID(value) for value in request.GET.get("people", "").split(",") if value]
            period_from = date.fromisoformat(request.GET["from"])
            period_to = date.fromisoformat(request.GET["to"])
        except (KeyError, ValueError):
            return Response(
                {"error": "people, from and to are required and must be valid"}, status=status.HTTP_400_BAD_REQUEST
            )
        if period_from > period_to or len(people) > MAX_PEOPLE:
            return Response({"error": "The period or the people are not valid"}, status=status.HTTP_400_BAD_REQUEST)
        return Response(activity_items(request.user, slug, people, period_from, period_to), status=status.HTTP_200_OK)
