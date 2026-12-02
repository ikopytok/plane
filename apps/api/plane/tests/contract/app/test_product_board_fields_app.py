# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Contract tests for the personal fields of the product board views."""

from uuid import uuid4

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import User, WorkspaceMember

URL = "/api/workspaces/{slug}/user-properties/"


def _client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.mark.contract
@pytest.mark.django_db
class TestProductBoardFields:
    def test_empty_by_default(self, workspace, create_user):
        response = _client(create_user).get(URL.format(slug=workspace.slug))
        assert response.status_code == status.HTTP_200_OK
        assert response.data["product_board_fields"] == {}

    def test_saved_for_the_caller_only(self, workspace, create_user):
        unique = uuid4().hex[:8]
        other = User.objects.create(email=f"fields-{unique}@plane.so", username=f"fields_{unique}")
        WorkspaceMember.objects.create(workspace=workspace, member=other, role=15, is_active=True)
        value = {"table": ["identifier", "name", "days_left"], "kanban": ["priority", "name"]}

        response = _client(create_user).patch(
            URL.format(slug=workspace.slug), {"product_board_fields": value}, format="json"
        )
        assert response.status_code == status.HTTP_200_OK
        assert _client(create_user).get(URL.format(slug=workspace.slug)).data["product_board_fields"] == value
        assert _client(other).get(URL.format(slug=workspace.slug)).data["product_board_fields"] == {}

    @pytest.mark.parametrize(
        "value",
        [
            {"gantt": ["name"]},
            {"table": ["name", "secret"]},
            {"table": ["name", "team", "team"]},
            {"table": ["team"]},
            {"table": "name"},
            ["name"],
        ],
    )
    def test_refused(self, workspace, create_user, value):
        response = _client(create_user).patch(
            URL.format(slug=workspace.slug), {"product_board_fields": value}, format="json"
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.contract
@pytest.mark.django_db
class TestProductBoardTimelineWidth:
    def test_empty_by_default(self, workspace, create_user):
        response = _client(create_user).get(URL.format(slug=workspace.slug))
        assert response.data["product_board_timeline_width"] is None

    def test_saved_for_the_caller_only(self, workspace, create_user):
        unique = uuid4().hex[:8]
        other = User.objects.create(email=f"width-{unique}@plane.so", username=f"width_{unique}")
        WorkspaceMember.objects.create(workspace=workspace, member=other, role=15, is_active=True)

        response = _client(create_user).patch(
            URL.format(slug=workspace.slug), {"product_board_timeline_width": 512}, format="json"
        )
        assert response.status_code == status.HTTP_200_OK
        assert _client(create_user).get(URL.format(slug=workspace.slug)).data["product_board_timeline_width"] == 512
        assert _client(other).get(URL.format(slug=workspace.slug)).data["product_board_timeline_width"] is None

    @pytest.mark.parametrize("value", [76, 8000, None])
    def test_bounds_kept(self, workspace, create_user, value):
        response = _client(create_user).patch(
            URL.format(slug=workspace.slug), {"product_board_timeline_width": value}, format="json"
        )
        assert response.status_code == status.HTTP_200_OK

    @pytest.mark.parametrize("value", [75, 8001, -1, "wide"])
    def test_refused(self, workspace, create_user, value):
        response = _client(create_user).patch(
            URL.format(slug=workspace.slug), {"product_board_timeline_width": value}, format="json"
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST
