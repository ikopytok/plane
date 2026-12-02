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


@pytest.mark.contract
@pytest.mark.django_db
class TestCurrentActivitySettings:
    def test_kept_apart_from_the_product_board(self, workspace, create_user):
        url = URL.format(slug=workspace.slug)
        board = {"table": ["name", "team"]}
        activity = {"table": ["type", "name", "owner"], "timeline": ["name"]}
        client = _client(create_user)
        assert (
            client.patch(
                url, {"product_board_fields": board, "product_board_timeline_width": 300}, format="json"
            ).status_code
            == 200
        )
        assert (
            client.patch(url, {"activity_fields": activity, "activity_timeline_width": 500}, format="json").status_code
            == 200
        )
        data = client.get(url).data
        assert data["product_board_fields"] == board and data["product_board_timeline_width"] == 300
        assert data["activity_fields"] == activity and data["activity_timeline_width"] == 500

    def test_empty_for_another_user(self, workspace, create_user):
        unique = uuid4().hex[:8]
        other = User.objects.create(email=f"act-{unique}@plane.so", username=f"act_{unique}")
        WorkspaceMember.objects.create(workspace=workspace, member=other, role=15, is_active=True)
        _client(create_user).patch(
            URL.format(slug=workspace.slug), {"activity_fields": {"table": ["name"]}}, format="json"
        )
        data = _client(other).get(URL.format(slug=workspace.slug)).data
        assert data["activity_fields"] == {} and data["activity_timeline_width"] is None

    @pytest.mark.parametrize(
        "payload",
        [
            {"activity_fields": {"table": ["team"]}},
            {"activity_fields": {"gantt": ["name"]}},
            {"activity_timeline_width": 10},
        ],
    )
    def test_refused(self, workspace, create_user, payload):
        assert _client(create_user).patch(URL.format(slug=workspace.slug), payload, format="json").status_code == 400
