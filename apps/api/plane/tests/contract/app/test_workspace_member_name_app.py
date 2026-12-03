# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""A workspace admin renames members; nothing else of the account changes, and nobody else may do it."""

import pytest
from rest_framework.test import APIClient

from plane.db.models import WorkspaceMember
from plane.tests.factories import UserFactory, WorkspaceFactory


def _url(slug, pk):
    return f"/api/workspaces/{slug}/members/{pk}/name/"


def _add(workspace, username, role):
    return WorkspaceMember.objects.create(
        workspace=workspace, member=UserFactory(username=username, email=f"{username}@example.com"), role=role
    )


def _client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.mark.contract
@pytest.mark.django_db
class TestWorkspaceMemberName:
    def test_admin_renames_members_and_admins(self, create_user, workspace):
        admin = _client(create_user)
        for username, role in (("member", 15), ("other-admin", 20)):
            target = _add(workspace, username, role)
            response = admin.patch(
                _url(workspace.slug, target.id),
                {"first_name": " Анастасия ", "last_name": "Иванова", "display_name": "anastasia"},
                format="json",
            )
            assert response.status_code == 200, response.data
            target.member.refresh_from_db()
            assert (target.member.first_name, target.member.last_name, target.member.display_name) == (
                "Анастасия",
                "Иванова",
                "anastasia",
            )
            assert target.member.email == f"{username}@example.com"
            assert response.data["member"]["first_name"] == "Анастасия"
        # one field alone, and the admin themselves
        own = WorkspaceMember.objects.get(workspace=workspace, member=create_user)
        assert admin.patch(_url(workspace.slug, own.id), {"display_name": "boss"}, format="json").status_code == 200
        create_user.refresh_from_db()
        assert create_user.display_name == "boss"

    def test_only_admins(self, workspace):
        target = _add(workspace, "target", 15)
        for username, role in (("plain-member", 15), ("guest", 5)):
            caller = _add(workspace, username, role)
            response = _client(caller.member).patch(_url(workspace.slug, target.id), {"first_name": "X"}, format="json")
            assert response.status_code == 403
        target.member.refresh_from_db()
        assert target.member.first_name != "X"

    def test_only_the_names(self, create_user, workspace):
        admin = _client(create_user)
        target = _add(workspace, "target", 15)
        first_name = target.member.first_name
        for payload in (
            {"first_name": "X", "email": "hacker@example.com"},
            {"password": "secret-123"},
            {"first_name": "X", "role": 20},
            {},
        ):
            assert admin.patch(_url(workspace.slug, target.id), payload, format="json").status_code == 400
        target.member.refresh_from_db()
        target.refresh_from_db()
        assert (target.member.email, target.member.first_name, target.role) == ("target@example.com", first_name, 15)

    def test_invalid_names(self, create_user, workspace):
        admin = _client(create_user)
        target = _add(workspace, "target", 15)
        for payload in (
            {"first_name": "  "},
            {"display_name": ""},
            {"first_name": "https://evil.example"},
            {"last_name": "x" * 256},
            {"first_name": None},
        ):
            assert admin.patch(_url(workspace.slug, target.id), payload, format="json").status_code == 400, payload
        # the last name alone may be empty
        assert admin.patch(_url(workspace.slug, target.id), {"last_name": ""}, format="json").status_code == 200

    def test_member_of_another_workspace(self, create_user, workspace):
        other = WorkspaceFactory(owner=UserFactory(username="other-owner"))
        stranger = _add(other, "stranger", 15)
        response = _client(create_user).patch(_url(workspace.slug, stranger.id), {"first_name": "X"}, format="json")
        assert response.status_code == 404
        stranger.member.refresh_from_db()
        assert stranger.member.first_name != "X"
