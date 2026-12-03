# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Work items of chosen people over a period, for the "Current activity" page."""

import pytest

from plane.db.models import Issue, IssueAssignee, Project, ProjectMember
from plane.tests.contract.app import test_products_app as products
from plane.tests.contract.app.test_products_app import ADMIN, call, create, task

s = products.s
_no_celery = products._no_celery

PERIOD = {"from": "2026-11-30", "to": "2026-12-06"}


def assign(issue, *users):
    for user in users:
        IssueAssignee.objects.create(issue=issue, assignee=user, project=issue.project, workspace=issue.workspace)
    return issue


def dated(s, name, start, end, *users, group="backlog", **fields):
    issue = task(s, group=group, start_date=start, target_date=end, **fields)
    Issue.objects.filter(pk=issue.pk).update(name=name)
    return assign(issue, *(users or (s.member,)))


def fetch(s, reader=None, people=None, **period):
    params = {**PERIOD, **period, "people": ",".join(str(user.id) for user in (people or [s.member]))}
    query = "&".join(f"{key}={value}" for key, value in params.items())
    return call(reader or s.member, "get", f"/api/workspaces/{s.ws.slug}/current-activity/?{query}")


def names(response):
    assert response.status_code == 200, response.data
    return sorted(row["name"] for row in response.data)


@pytest.mark.django_db
def test_days_meet_the_period(s):
    dated(s, "inside", "2026-12-01", "2026-12-02")
    dated(s, "longer", "2026-11-01", "2027-01-31")
    dated(s, "starts inside", "2026-12-05", "2026-12-20")
    dated(s, "ends inside", "2026-11-20", "2026-11-30")
    dated(s, "on the last day", "2026-12-06", "2026-12-06")
    dated(s, "only the end", None, "2026-12-03")
    dated(s, "only the start", "2026-12-04", None)
    dated(s, "before", "2026-11-01", "2026-11-29")
    dated(s, "after", "2026-12-07", "2026-12-10")
    dated(s, "only the end outside", None, "2026-12-07")
    dated(s, "no dates", None, None)
    assert names(fetch(s)) == sorted(
        ["inside", "longer", "starts inside", "ends inside", "on the last day", "only the end", "only the start"]
    )


@pytest.mark.django_db
def test_people_and_their_items(s):
    dated(s, "mine", "2026-12-01", "2026-12-01", s.member)
    dated(s, "shared", "2026-12-01", "2026-12-01", s.member, s.root)
    dated(s, "root's", "2026-12-01", "2026-12-01", s.root)
    # a product belongs to its owner, not to the people assigned to it
    product = create(s, name="Owned product", start_date="2026-12-01", target_date="2026-12-03")
    assign(product, s.root)
    assert names(fetch(s)) == ["Owned product", "mine", "shared"]
    assert names(fetch(s, people=[s.root])) == ["root's", "shared"]
    rows = {row["name"]: row for row in fetch(s, people=[s.member, s.root]).data}
    assert len(rows) == 4
    assert sorted(rows["shared"]["responsible_ids"]) == sorted([str(s.member.id), str(s.root.id)])
    assert rows["Owned product"]["kind"] == "product"
    assert rows["Owned product"]["responsible_ids"] == [str(s.member.id)]
    assert str(rows["Owned product"]["product_type_id"]) == str(s.type.id)
    assert rows["mine"]["kind"] == "task" and rows["mine"]["work_priority"] == "none"
    assert str(rows["mine"]["team_id"]) == str(s.team.id)


@pytest.mark.django_db
def test_closed_items_are_given_for_the_client_to_hide(s):
    dated(s, "done", "2026-12-01", "2026-12-01", group="completed")
    row = fetch(s).data[0]
    assert row["state_group"] == "completed" and row["deadline"] == "completed"


@pytest.mark.django_db
def test_meeting_by_its_time(s):
    meeting = call(
        s.member,
        "post",
        f"{s.url}/issues/",
        {
            "name": "Meet",
            "kind": "meeting",
            "meeting": {"start_at": "2026-12-02T10:00:00Z", "end_at": "2026-12-02T11:00:00Z"},
        },
    )
    assert meeting.status_code == 201, meeting.data
    assign(Issue.objects.get(pk=meeting.data["id"]), s.member)
    row = next(row for row in fetch(s).data if row["name"] == "Meet")
    assert row["kind"] == "meeting"
    assert str(row["start_date"]) == "2026-12-02" and str(row["target_date"]) == "2026-12-02"
    assert names(fetch(s, **{"from": "2026-12-03", "to": "2026-12-06"})) == []


@pytest.mark.django_db
def test_only_what_the_reader_may_see(s):
    other = Project.objects.create(name="Two", identifier="TWO", workspace=s.ws)
    ProjectMember.objects.create(project=other, workspace=s.ws, member=s.root, role=ADMIN)
    hidden = Issue.objects.create(
        project=other, workspace=s.ws, name="elsewhere", start_date="2026-12-01", target_date="2026-12-01"
    )
    assign(hidden, s.member)
    dated(s, "shared project", "2026-12-01", "2026-12-01")
    # the member does not see the other project even about themselves
    assert names(fetch(s)) == ["shared project"]
    assert names(fetch(s, reader=s.root)) == ["elsewhere", "shared project"]
    # a guest of a project that hides work items sees only their own ones
    s.project.guest_view_all_features = False
    s.project.save()
    by_guest = dated(s, "by the guest", "2026-12-01", "2026-12-01")
    Issue.objects.filter(pk=by_guest.pk).update(created_by=s.guest)
    assert names(fetch(s, reader=s.guest)) == ["by the guest"]
    s.project.guest_view_all_features = True
    s.project.save()
    assert names(fetch(s, reader=s.guest)) == ["by the guest", "shared project"]
    # someone outside the project gets nothing
    assert names(fetch(s, reader=s.outsider)) == []


@pytest.mark.django_db
def test_bad_requests(s):
    assert fetch(s, **{"from": "2026-12-07", "to": "2026-12-01"}).status_code == 400
    response = call(
        s.member, "get", f"/api/workspaces/{s.ws.slug}/current-activity/?people=x&from=2026-12-01&to=2026-12-02"
    )
    assert response.status_code == 400
    empty = call(
        s.member, "get", f"/api/workspaces/{s.ws.slug}/current-activity/?people=&from=2026-12-01&to=2026-12-02"
    )
    assert empty.status_code == 200 and empty.data == []
