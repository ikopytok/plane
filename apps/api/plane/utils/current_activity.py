# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Work items of chosen people whose dates meet a period, for the "Current activity" page."""

# Python imports
from collections import defaultdict
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

# Django imports
from django.db.models import Q

# Module imports
from plane.db.models import Issue, IssueAssignee, ProjectMember, WorkItemKind
from plane.utils.product_board import deadline_of
from plane.utils.product_progress import product_rows, project_today

GUEST_ROLE = 5

# Fields of a product row that the other kinds do not have.
PRODUCT_ONLY = (
    "product_type_id",
    "priority",
    "manual_progress",
    "status_comment",
    "total_tasks",
    "completed_tasks",
    "calculated_progress",
    "progress",
)


def readable_items(user, slug):
    """Work items of the projects the reader is an active member of, as the work item lists show them."""
    memberships = ProjectMember.objects.filter(
        workspace__slug=slug,
        member=user,
        is_active=True,
        project__deleted_at__isnull=True,
        project__archived_at__isnull=True,
    ).values_list("project_id", "role", "project__guest_view_all_features")
    open_projects, own_projects = [], []
    for project_id, role, guests_see_all in memberships:
        (open_projects if role > GUEST_ROLE or guests_see_all else own_projects).append(project_id)
    return Issue.issue_objects.filter(workspace__slug=slug).filter(
        Q(project_id__in=open_projects) | Q(project_id__in=own_projects, created_by=user)
    )


def _local_date(moment, timezone_name):
    if moment is None:
        return None
    try:
        zone = ZoneInfo(timezone_name or "UTC")
    except ZoneInfoNotFoundError:
        zone = ZoneInfo("UTC")
    return moment.astimezone(zone).date()


def span_of(start, end):
    """The days of a work item: one day when it has one date, none without dates."""
    if start is None and end is None:
        return None
    start, end = start or end, end or start
    return (start, end) if start <= end else (end, start)


def activity_items(user, slug, people, period_from, period_to):
    """
    Items of the given people whose days meet the period, in the shape of the product board rows.

    A product belongs to its owner; a task or a meeting to the people assigned to it.
    """
    if not people:
        return []
    readable = readable_items(user, slug)
    assigned = IssueAssignee.objects.filter(assignee_id__in=people, deleted_at__isnull=True).values("issue_id")
    products = readable.filter(type__kind=WorkItemKind.PRODUCT, product_detail__owner_id__in=people)
    others = readable.filter(Q(type__isnull=True) | ~Q(type__kind=WorkItemKind.PRODUCT), id__in=assigned)

    rows = list(
        others.values(
            "id",
            "name",
            "sequence_id",
            "project_id",
            "project__identifier",
            "project__name",
            "project__timezone",
            "project__portfolio_id",
            "project__portfolio__team_id",
            "type__kind",
            "state_id",
            "state__name",
            "state__group",
            "priority",
            "start_date",
            "target_date",
            "meeting_detail__start_at",
            "meeting_detail__end_at",
        )
    )
    assignees = defaultdict(list)
    for issue_id, assignee_id in IssueAssignee.objects.filter(
        issue_id__in=[row["id"] for row in rows], deleted_at__isnull=True
    ).values_list("issue_id", "assignee_id"):
        assignees[issue_id].append(str(assignee_id))

    items = []
    for row in rows:
        kind = WorkItemKind.MEETING if row["type__kind"] == WorkItemKind.MEETING else "task"
        if kind == WorkItemKind.MEETING:
            start = _local_date(row["meeting_detail__start_at"], row["project__timezone"])
            end = _local_date(row["meeting_detail__end_at"], row["project__timezone"])
        else:
            start, end = row["start_date"], row["target_date"]
        items.append(
            _item(
                {
                    "id": row["id"],
                    "name": row["name"],
                    "sequence_id": row["sequence_id"],
                    "project_id": row["project_id"],
                    "project_identifier": row["project__identifier"],
                    "portfolio_id": row["project__portfolio_id"],
                    "state_id": row["state_id"],
                    "state_name": row["state__name"],
                    "state_group": row["state__group"],
                    "start_date": start,
                    "target_date": end,
                    "owner_id": None,
                    **{key: None for key in PRODUCT_ONLY},
                    "indicator": "not_started",
                },
                kind=kind,
                responsible=assignees[row["id"]],
                work_priority=row["priority"],
                project_name=row["project__name"],
                team_id=row["project__portfolio__team_id"],
                timezone=row["project__timezone"],
            )
        )
    for row, item in product_rows(products, "project__name", "project__portfolio__team_id"):
        items.append(
            _item(
                item,
                kind=WorkItemKind.PRODUCT,
                responsible=[str(item["owner_id"])] if item["owner_id"] else [],
                work_priority=None,
                project_name=row["project__name"],
                team_id=row["project__portfolio__team_id"],
                timezone=row["project__timezone"],
            )
        )

    result = []
    for item in items:
        span = span_of(item["start_date"], item["target_date"])
        if span is None or span[0] > period_to or span[1] < period_from:
            continue
        result.append(item)
    result.sort(key=lambda item: (item["target_date"] or item["start_date"], item["name"]))
    return result


def _item(item, kind, responsible, work_priority, project_name, team_id, timezone):
    days_left, deadline = deadline_of(
        item["state_group"], item["start_date"], item["target_date"] or item["start_date"], project_today(timezone)
    )
    return {
        **item,
        "kind": str(kind),
        "responsible_ids": responsible,
        "work_priority": work_priority,
        "project_name": project_name,
        "team_id": team_id,
        "days_left": days_left,
        "deadline": deadline,
        "status_comment_by": None,
        "status_comment_at": None,
        "is_closed": False,
        "is_limited": False,
        "can_edit": False,
        "can_open": True,
    }
