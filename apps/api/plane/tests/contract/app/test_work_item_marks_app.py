# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Every place that lists work items tells their kind and, for products, the product type, to draw the icon."""

import pytest

from plane.app.serializers.workspace import IssueRecentVisitSerializer
from plane.db.models import IssueActivity, IssueRelation, Notification
from plane.tests.contract.app import test_products_app as products
from plane.tests.contract.app.test_products_app import call, create, task

# the setup of the product tests, shared as fixtures
s = products.s
_no_celery = products._no_celery


def by_id(rows):
    return {str(row["id"]): row for row in rows}


@pytest.mark.django_db
def test_list_rows_carry_kind_and_product_type(s):
    product = create(s)
    plain = task(s)
    response = call(s.member, "get", f"{s.url}/issues/")
    assert response.status_code == 200
    rows = response.data["results"] if isinstance(response.data, dict) else response.data
    rows = by_id(rows)
    assert rows[str(product.id)]["kind"] == "product"
    assert str(rows[str(product.id)]["product_type_id"]) == str(s.type.id)
    assert rows[str(plain.id)]["kind"] == "task"
    assert rows[str(plain.id)]["product_type_id"] is None


@pytest.mark.django_db
def test_detail_and_sub_issues_carry_product_type(s):
    product = create(s)
    child = task(s, parent=product)
    detail = call(s.member, "get", f"{s.url}/issues/{product.id}/")
    assert str(detail.data["product_type_id"]) == str(s.type.id)
    subs = call(s.member, "get", f"{s.url}/issues/{product.id}/sub-issues/")
    assert subs.status_code == 200
    rows = by_id(subs.data["sub_issues"])
    assert rows[str(child.id)]["kind"] == "task"
    assert rows[str(child.id)]["product_type_id"] is None


@pytest.mark.django_db
def test_search_carries_product_type(s):
    product = create(s, name="Findable product")
    response = call(s.member, "get", f"{s.url}/search-issues/?search=Findable")
    assert response.status_code == 200
    row = next(row for row in response.data if str(row["id"]) == str(product.id))
    assert row["type__kind"] == "product"
    assert str(row["product_detail__product_type_id"]) == str(s.type.id)


@pytest.mark.django_db
def test_relations_carry_kind_and_product_type(s):
    product = create(s)
    plain = task(s)
    IssueRelation.objects.create(
        issue=plain, related_issue=product, relation_type="relates_to", project=s.project, workspace=s.ws
    )
    response = call(s.member, "get", f"{s.url}/issues/{plain.id}/issue-relation/")
    assert response.status_code == 200
    row = next(row for row in response.data["relates_to"] if str(row["id"]) == str(product.id))
    assert row["kind"] == "product"
    assert str(row["product_type_id"]) == str(s.type.id)


@pytest.mark.django_db
def test_history_marks_the_item_and_the_named_parent(s):
    product = create(s)
    child = task(s, parent=product)
    IssueActivity.objects.create(
        issue=child,
        project=s.project,
        workspace=s.ws,
        actor=s.member,
        verb="updated",
        field="parent",
        new_value="ONE-1",
        new_identifier=product.id,
    )
    response = call(s.member, "get", f"{s.url}/issues/{child.id}/history/")
    assert response.status_code == 200
    activity = next(row for row in response.data if row.get("field") == "parent")
    assert activity["issue_detail"]["kind"] == "task"
    assert activity["value_mark"] == {"kind": "product", "product_type_id": str(s.type.id)}


@pytest.mark.django_db
def test_notifications_mark_the_work_item_even_when_older(s):
    product = create(s)
    Notification.objects.create(
        workspace=s.ws,
        project=s.project,
        entity_identifier=product.id,
        entity_name="issue",
        title="t",
        sender="in_app:issue_activities:updated",
        receiver=s.member,
        data={"issue": {"id": str(product.id)}},
    )
    url = f"/api/workspaces/{s.ws.slug}/users/notifications/?type=assigned,created,subscribed"
    response = call(s.member, "get", url)
    assert response.status_code == 200
    rows = response.data["results"] if isinstance(response.data, dict) else response.data
    row = next(row for row in rows if str(row["entity_identifier"]) == str(product.id))
    assert row["issue_mark"] == {"kind": "product", "product_type_id": str(s.type.id)}


@pytest.mark.django_db
def test_recent_visit_carries_kind_and_product_type(s):
    product = create(s)
    data = IssueRecentVisitSerializer(product).data
    assert data["kind"] == "product"
    assert str(data["product_type_id"]) == str(s.type.id)
