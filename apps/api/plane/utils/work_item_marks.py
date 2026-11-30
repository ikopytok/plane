# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""What a work item is, as clients need it to draw its icon: the kind and, for a product, its type."""

# Django imports
from django.core.exceptions import ObjectDoesNotExist
from django.db.models import F, Value
from django.db.models.functions import Coalesce

# Module imports
from plane.db.models import Issue

TASK = "task"


def kind_expression(prefix=""):
    """task, meeting or product; a missing type and the types without a kind mean a task."""
    return Coalesce(f"{prefix}type__kind", Value(TASK))


def product_type_expression(prefix=""):
    """The type of the product part. It stays when a product becomes a task, so only a product's counts."""
    return F(f"{prefix}product_detail__product_type_id")


def kind_of_issue(issue):
    """The kind of a loaded work item."""
    return (issue.type.kind if issue.type_id and issue.type else None) or TASK


def product_type_id_of(issue):
    """The type of an issue's product part, if it has one. Select "product_detail" to save a query per item."""
    # the list querysets already carry it as an annotation
    if "product_type_id" in issue.__dict__:
        return issue.__dict__["product_type_id"]
    # only a product has a type that counts, and only a saved one has a product part to read
    if issue.pk is None or kind_of_issue(issue) != "product":
        return None
    try:
        return issue.product_detail.product_type_id
    except ObjectDoesNotExist:
        return None


def marks_of(issue_ids):
    """{id: {"kind", "product_type_id"}} for the given work items, in one query."""
    ids = {str(issue_id) for issue_id in issue_ids if issue_id}
    if not ids:
        return {}
    rows = Issue.all_objects.filter(pk__in=ids).values("id", "type__kind", "product_detail__product_type_id")
    return {
        str(row["id"]): {
            "kind": row["type__kind"] or TASK,
            "product_type_id": str(row["product_detail__product_type_id"])
            if row["product_detail__product_type_id"]
            else None,
        }
        for row in rows
    }
