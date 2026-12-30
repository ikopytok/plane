# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Contacts: who sees, changes and deletes them, the search, duplicates and the specializations."""

import pytest
from rest_framework.test import APIClient

from plane.db.models import Contact, ContactSpecialization, User, Workspace, WorkspaceMember
from plane.utils.contacts import normalize_telegram, phone_to_digits

ADMIN, MEMBER, GUEST = 20, 15, 5


@pytest.fixture(autouse=True)
def _no_celery(mock_celery):
    yield


def make_user(workspace, name, role=MEMBER):
    user = User.objects.create(email=f"{name}@plane.so", username=name, first_name=name, display_name=name)
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
    return user


@pytest.fixture
def s(db, workspace, create_user):
    class S:
        pass

    s = S()
    s.ws, s.root = workspace, create_user
    s.author, s.member, s.other = (make_user(workspace, name) for name in ("author", "member", "other"))
    s.guest = make_user(workspace, "guest", GUEST)
    s.law, s.press = (ContactSpecialization.objects.create(workspace=s.ws, name=name) for name in ("Право", "Пресса"))
    s.contacts = f"/api/workspaces/{s.ws.slug}/contacts/"
    s.search = f"{s.contacts}search/"
    s.specializations = f"/api/workspaces/{s.ws.slug}/contact-specializations/"
    return s


def call(user, method, url, data=None):
    client = APIClient()
    client.force_authenticate(user=user)
    return getattr(client, method)(url, data, format="json")


def create(s, user=None, **fields):
    response = call(user or s.author, "post", s.contacts, {"full_name": "Иванов Иван", **fields})
    assert response.status_code == 201, response.data
    return response.data


def names(s, **params):
    response = call(s.member, "post", s.search, params)
    assert response.status_code == 200, response.data
    return [row["full_name"] for row in response.data["results"]]


class TestNormalization:
    @pytest.mark.parametrize(
        "phone, digits",
        [
            ("+7 (916) 123-45-67", "79161234567"),
            ("8 916 123 45 67", "79161234567"),
            ("+7 495 123-45-67, доб. 12", "74951234567"),
            ("+8 613 800 13 80", "8613800" + "1380"),
            ("+44 20 7946 0958", "442079460958"),
            ("", ""),
        ],
    )
    def test_phone(self, phone, digits):
        assert phone_to_digits(phone) == digits

    @pytest.mark.parametrize("value", ["ivan_1", "@ivan_1", "t.me/ivan_1", "https://t.me/ivan_1/", "t.me/ivan_1?x=1"])
    def test_telegram(self, value):
        assert normalize_telegram(value) == "ivan_1"

    @pytest.mark.parametrize("value", ["иван", "a b c d", "t.me/", "@x", "https://example.com/ivan"])
    def test_not_telegram(self, value):
        assert normalize_telegram(value) is None


@pytest.mark.django_db
class TestAccess:
    def test_guests_and_strangers_see_nothing(self, s):
        contact = create(s)
        stranger = User.objects.create(email="x@plane.so", username="x")
        for user in (s.guest, stranger):
            assert call(user, "post", s.search, {}).status_code == 403
            assert call(user, "post", s.contacts, {"full_name": "A"}).status_code == 403
            assert call(user, "get", f"{s.contacts}{contact['id']}/").status_code == 403
            assert call(user, "patch", f"{s.contacts}{contact['id']}/", {}).status_code == 403
            assert call(user, "delete", f"{s.contacts}{contact['id']}/").status_code == 403
            assert call(user, "get", f"{s.contacts}organizations/").status_code == 403
            assert call(user, "get", s.specializations).status_code == 403

    def test_everyone_edits_and_only_some_delete(self, s):
        contact = create(s, responsible_id=str(s.member.id))
        url = f"{s.contacts}{contact['id']}/"
        assert call(s.other, "patch", url, {"position": "Директор"}).data["position"] == "Директор"
        assert call(s.other, "get", url).data["can_delete"] is False
        assert call(s.other, "delete", url).status_code == 403
        for user in (s.author, s.member, s.root):
            assert call(user, "get", url).data["can_delete"] is True
        assert call(s.member, "delete", url).status_code == 204
        assert names(s) == []
        # the record stays in the database
        assert Contact.all_objects.filter(pk=contact["id"], deleted_at__isnull=False).exists()

    def test_author_and_admin_delete(self, s):
        assert call(s.author, "delete", f"{s.contacts}{create(s)['id']}/").status_code == 204
        assert call(s.root, "delete", f"{s.contacts}{create(s)['id']}/").status_code == 204

    def test_other_workspace(self, s):
        foreign = Workspace.objects.create(name="Other", slug="other", owner=s.root)
        WorkspaceMember.objects.create(workspace=foreign, member=s.root, role=ADMIN)
        contact = Contact.objects.create(workspace=foreign, full_name="Чужой")
        area = ContactSpecialization.objects.create(workspace=foreign, name="Чужая")
        assert names(s) == []
        assert call(s.root, "get", f"{s.contacts}{contact.id}/").status_code == 404
        assert call(s.root, "patch", f"{s.contacts}{contact.id}/", {}).status_code == 404
        assert call(s.root, "delete", f"{s.contacts}{contact.id}/").status_code == 404
        assert call(s.root, "patch", f"{s.specializations}{area.id}/", {"name": "X"}).status_code == 404
        body = {"full_name": "A", "specialization_ids": [str(area.id)]}
        assert call(s.root, "post", s.contacts, body).status_code == 400


@pytest.mark.django_db
class TestFields:
    def test_all_fields_are_kept(self, s):
        contact = create(
            s,
            full_name="  Пётр   Петров ",
            position="Редактор",
            organization=" ООО  Ромашка ",
            email="Petr@Example.com",
            phone="8 (916) 123-45-67",
            telegram="https://t.me/petr_p",
            description_html="<p>Любит <strong>факты</strong></p><script>alert(1)</script>",
            responsible_id=str(s.member.id),
            specialization_ids=[str(s.press.id), str(s.law.id)],
        )
        assert contact["full_name"] == "Пётр Петров"
        assert contact["organization"] == "ООО Ромашка"
        assert contact["telegram"] == "petr_p"
        assert contact["phone"] == "8 (916) 123-45-67"
        assert "факты" in contact["description_html"] and "script" not in contact["description_html"]
        assert contact["responsible"] == {"id": str(s.member.id), "display_name": "member", "is_member": True}
        assert set(contact["specialization_ids"]) == {str(s.press.id), str(s.law.id)}
        row = call(s.member, "post", s.search, {}).data["results"][0]
        assert "description_html" not in row

    @pytest.mark.parametrize(
        "fields",
        [
            {"full_name": " "},
            {"email": "not an email"},
            {"phone": "нет"},
            {"telegram": "два слова"},
            {"responsible_id": "guest"},
            {"specialization_ids": ["00000000-0000-0000-0000-000000000000"]},
        ],
    )
    def test_invalid(self, s, fields):
        if fields.get("responsible_id"):
            fields = {"responsible_id": str(s.guest.id)}
        assert call(s.author, "post", s.contacts, {"full_name": "A", **fields}).status_code == 400
        assert not Contact.objects.exists()

    def test_responsible_who_left_stays_until_changed(self, s):
        contact = create(s, responsible_id=str(s.member.id))
        WorkspaceMember.objects.filter(member=s.member).update(is_active=False)
        url = f"{s.contacts}{contact['id']}/"
        response = call(s.author, "patch", url, {"position": "X", "responsible_id": str(s.member.id)})
        assert response.status_code == 200
        assert response.data["responsible"]["is_member"] is False
        assert create(s)["responsible"] is None
        body = {"full_name": "A", "responsible_id": str(s.member.id)}
        assert call(s.author, "post", s.contacts, body).status_code == 400

    def test_specializations_are_replaced(self, s):
        contact = create(s, specialization_ids=[str(s.law.id)])
        url = f"{s.contacts}{contact['id']}/"
        # one that is disabled stays with its contact, but is not given to others
        call(s.root, "patch", f"{s.specializations}{s.law.id}/", {"is_active": False})
        both = [str(s.law.id), str(s.press.id)]
        assert set(call(s.author, "patch", url, {"specialization_ids": both}).data["specialization_ids"]) == set(both)
        assert call(s.author, "post", s.contacts, {"full_name": "B", "specialization_ids": both}).status_code == 400
        assert call(s.author, "patch", url, {"specialization_ids": []}).data["specialization_ids"] == []
        # untouched when the field is not sent
        call(s.author, "patch", url, {"specialization_ids": [str(s.press.id)]})
        assert call(s.author, "patch", url, {"position": "Y"}).data["specialization_ids"] == [str(s.press.id)]

    def test_change_by_someone_else_is_not_overwritten(self, s):
        contact = create(s)
        url = f"{s.contacts}{contact['id']}/"
        seen = str(
            contact["updated_at"].isoformat() if hasattr(contact["updated_at"], "isoformat") else contact["updated_at"]
        )
        assert call(s.other, "patch", url, {"position": "First", "expected_updated_at": seen}).status_code == 200
        late = call(s.author, "patch", url, {"position": "Second", "expected_updated_at": seen})
        assert late.status_code == 409 and late.data["error"] == "CONTACT_CHANGED"
        assert Contact.objects.get().position == "First"
        assert call(s.author, "patch", url, {"position": "X", "expected_updated_at": "soon"}).status_code == 400


@pytest.mark.django_db
class TestSearch:
    @pytest.fixture(autouse=True)
    def _contacts(self, s):
        create(
            s,
            full_name="Семёнов Олег",
            organization="Газета",
            email="oleg@paper.ru",
            phone="+7 916 123-45-67",
            telegram="oleg_s",
            responsible_id=str(s.member.id),
            specialization_ids=[str(s.law.id), str(s.press.id)],
        )
        create(s, full_name="Ёлкина Анна", organization="Банк", position="Юрист", specialization_ids=[str(s.law.id)])
        create(s, full_name="Жуков Пётр", organization="Газета")

    @pytest.mark.parametrize(
        "text",
        [
            "СЕМЕНОВ",
            "семёнов",
            "олег газета",
            "oleg@paper",
            "@Oleg_S",
            "+7 (916) 123",
            "8916123",
            "89161234567",
            "123-45-67",
            "4567",
        ],
    )
    def test_found(self, s, text):
        assert names(s, search=text) == ["Семёнов Олег"]

    def test_not_found(self, s):
        assert names(s, search="олег банк") == []
        assert names(s, search="100%") == []
        assert names(s, search="999999") == []

    def test_alphabetical_order(self, s):
        assert names(s) == ["Ёлкина Анна", "Жуков Пётр", "Семёнов Олег"]
        assert names(s, order_by="-full_name") == ["Семёнов Олег", "Жуков Пётр", "Ёлкина Анна"]
        assert names(s, order_by="organization") == ["Ёлкина Анна", "Жуков Пётр", "Семёнов Олег"]
        assert names(s, order_by="-updated_at") == ["Жуков Пётр", "Ёлкина Анна", "Семёнов Олег"]
        assert call(s.member, "post", s.search, {"order_by": "email"}).status_code == 400

    def test_filters(self, s):
        both = [str(s.law.id), str(s.press.id)]
        assert names(s, specialization_ids=both) == ["Ёлкина Анна", "Семёнов Олег"]
        assert names(s, specialization_ids=[str(s.press.id)]) == ["Семёнов Олег"]
        assert names(s, organizations=["Газета"]) == ["Жуков Пётр", "Семёнов Олег"]
        assert names(s, organizations=["Газета", "Банк"], specialization_ids=both, search="анна") == ["Ёлкина Анна"]
        assert names(s, responsible_ids=[str(s.member.id)]) == ["Семёнов Олег"]
        assert call(s.member, "get", f"{s.contacts}organizations/").data == ["Банк", "Газета"]

    def test_pages(self, s):
        page = call(s.member, "post", s.search, {"per_page": 2, "page": 2}).data
        assert page["total"] == 3 and [row["full_name"] for row in page["results"]] == ["Семёнов Олег"]
        assert call(s.member, "post", s.search, {"per_page": 1000}).status_code == 400

    def test_queries_do_not_grow_with_rows(self, s, django_assert_max_num_queries):
        for index in range(20):
            create(s, full_name=f"К {index}", responsible_id=str(s.member.id), specialization_ids=[str(s.law.id)])
        with django_assert_max_num_queries(10):
            call(s.member, "post", s.search, {})


@pytest.mark.django_db
class TestDuplicates:
    def test_same_data_needs_a_confirmation(self, s):
        first = create(s, email="a@b.ru", phone="+7 916 123-45-67", telegram="ivan_1")
        body = {"full_name": "B", "email": "A@B.RU", "phone": "8 (916) 1234567", "telegram": "@IVAN_1"}
        response = call(s.other, "post", s.contacts, body)
        assert response.status_code == 409 and response.data["error"] == "DUPLICATES"
        assert response.data["duplicates"] == [
            {
                "id": str(first["id"]),
                "full_name": "Иванов Иван",
                "organization": "",
                "matches": ["email", "phone", "telegram"],
            }
        ]
        assert Contact.objects.count() == 1
        assert call(s.other, "post", s.contacts, {**body, "allow_duplicates": True}).status_code == 201

    def test_editing_checks_only_what_changes(self, s):
        create(s, email="a@b.ru")
        twin = create(s, email="a@b.ru", allow_duplicates=True)
        url = f"{s.contacts}{twin['id']}/"
        assert call(s.author, "patch", url, {"email": "a@b.ru", "position": "X"}).status_code == 200
        assert call(s.author, "patch", url, {"email": ""}).status_code == 200
        assert call(s.author, "patch", url, {"email": "a@b.ru"}).status_code == 409

    def test_empty_fields_are_not_duplicates(self, s):
        create(s)
        create(s)


@pytest.mark.django_db
class TestSpecializations:
    def test_only_admins_change_the_directory(self, s):
        assert [row["name"] for row in call(s.member, "get", s.specializations).data] == ["Право", "Пресса"]
        assert call(s.member, "post", s.specializations, {"name": "X"}).status_code == 403
        assert call(s.member, "patch", f"{s.specializations}{s.law.id}/", {"name": "X"}).status_code == 403
        assert call(s.member, "delete", f"{s.specializations}{s.law.id}/").status_code == 403
        assert call(s.root, "post", s.specializations, {"name": "Экономика"}).status_code == 201
        assert [row["name"] for row in call(s.member, "get", s.specializations).data][-1] == "Экономика"

    def test_names_are_unique_whatever_the_case(self, s):
        assert call(s.root, "post", s.specializations, {"name": "ПРАВО"}).status_code == 400
        assert call(s.root, "patch", f"{s.specializations}{s.press.id}/", {"name": "право"}).status_code == 400
        assert call(s.root, "patch", f"{s.specializations}{s.law.id}/", {"name": "ПРАВО"}).status_code == 200

    def test_used_one_is_not_deleted(self, s):
        contact = create(s, specialization_ids=[str(s.law.id)])
        response = call(s.root, "delete", f"{s.specializations}{s.law.id}/")
        assert response.status_code == 400 and response.data["error"] == "SPECIALIZATION_IN_USE"
        assert call(s.root, "delete", f"{s.specializations}{s.press.id}/").status_code == 204
        call(s.author, "delete", f"{s.contacts}{contact['id']}/")
        assert call(s.root, "delete", f"{s.specializations}{s.law.id}/").status_code == 204
