# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Short names of product types and the initial list of types, for new and for existing workspaces."""

import importlib

import pytest
from django.apps import apps
from rest_framework.test import APIClient

from plane.db.models import IssueType, ProductType, WorkspaceMember, WorkItemKind
from plane.utils.work_item_types import INITIAL_PRODUCT_TYPES, get_product_work_item_type

migration = importlib.import_module("plane.db.migrations.0130_product_type_short_name")


def _client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.fixture
def admin(workspace, create_user):
    WorkspaceMember.objects.filter(workspace=workspace, member=create_user).update(role=20)
    return create_user


@pytest.mark.contract
@pytest.mark.django_db
class TestProductTypeShortName:
    def test_new_workspace_gets_the_initial_list(self, workspace):
        get_product_work_item_type(workspace.id)
        types = list(ProductType.objects.filter(workspace=workspace))
        assert [(t.name, t.short_name) for t in types] == [(name, short) for name, short, _, _ in INITIAL_PRODUCT_TYPES]
        reform = next(t for t in types if t.name == "Реформа")
        assert reform.is_active and reform.color == "#dc2626"
        assert reform.logo_props == {"in_use": "icon", "icon": {"name": "Flag", "color": "#dc2626"}}
        # every type looks different
        looks = [(t.logo_props.get("icon", {}).get("name"), t.color) for t in types if t.logo_props]
        assert len(looks) == 14 and len({icon for icon, _ in looks}) == 14 and len({color for _, color in looks}) == 14

    def test_short_name_through_the_api(self, workspace, admin):
        url = f"/api/workspaces/{workspace.slug}/product-types/"
        client = _client(admin)

        given = client.post(url, {"name": "Аналитическая сводка", "short_name": "сВодка"}, format="json")
        assert given.status_code == 201 and given.data["short_name"] == "сВодка"

        empty = client.post(url, {"name": "Отчёт"}, format="json")
        assert empty.data["short_name"] == "Отчёт"

        long_name = "Очень длинное название типа продукта для проверки"
        cut = client.post(url, {"name": long_name, "short_name": ""}, format="json")
        assert cut.data["short_name"] == long_name[:30]

        # the same short name twice is fine
        assert client.post(url, {"name": "Другая", "short_name": "сВодка"}, format="json").status_code == 201
        assert client.post(url, {"name": "Длинная", "short_name": "x" * 31}, format="json").status_code == 400

        cleared = client.patch(f"{url}{given.data['id']}/", {"short_name": ""}, format="json")
        assert cleared.data["short_name"] == "Аналитическая сводка"

    def test_migration_adds_missing_types_without_duplicates(self, workspace):
        IssueType.objects.create(workspace=workspace, kind=WorkItemKind.PRODUCT, name="Product")
        for index, name in enumerate(("Аналитическая презентация", "аналитическая ЗАПИСКА", "Датасет", "Своё")):
            ProductType.objects.create(workspace=workspace, name=name, sort_order=(index + 1) * 10000)
        ProductType.objects.filter(workspace=workspace).update(short_name="")

        migration.add_product_types(apps, None)

        types = {t.name: t for t in ProductType.objects.filter(workspace=workspace)}
        assert len(types) == 18
        assert types["аналитическая ЗАПИСКА"].short_name == "Записка"
        assert types["Аналитическая презентация"].short_name == "Презентация"
        assert types["Своё"].short_name == "Своё"
        assert "Аналитическая записка" not in types
        assert types["Реформа"].sort_order > types["Своё"].sort_order
        assert types["Заявка на грант"].short_name == "Грант"

    def test_migration_skips_workspaces_without_products(self, workspace):
        migration.add_product_types(apps, None)
        assert not ProductType.objects.filter(workspace=workspace).exists()
