# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Django imports
from django.db import IntegrityError, transaction
from django.db.models import Max, Prefetch, Q
from django.db.models.functions import Collate
from django.shortcuts import get_object_or_404
from django.utils.dateparse import parse_datetime

# Third party imports
from rest_framework import serializers, status
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ROLE, allow_permission
from plane.app.serializers.contact import (
    ContactDetailSerializer,
    ContactListSerializer,
    ContactSpecializationSerializer,
    ContactWriteSerializer,
)
from plane.app.views.base import BaseAPIView
from plane.db.models import Contact, ContactSpecialization, ContactSpecializationLink, Workspace, WorkspaceMember
from plane.utils.contacts import fold, phone_to_digits

# Guests do not see contacts.
READERS = [ROLE.ADMIN, ROLE.MEMBER]
# Alphabetical for any language; the database itself sorts by character codes.
COLLATION = "und-x-icu"
ORDERS = {
    "full_name": Collate("full_name", COLLATION),
    "organization": Collate("organization", COLLATION),
    "updated_at": "updated_at",
}


def bad_request(error):
    return Response({"error": error}, status=status.HTTP_400_BAD_REQUEST)


class ContactBaseView(BaseAPIView):
    use_read_replica = False

    def handle_exception(self, exc):
        if isinstance(exc, IntegrityError):
            return bad_request("NAME_ALREADY_EXISTS")
        return super().handle_exception(exc)

    def context(self, request, workspace):
        members = dict(
            WorkspaceMember.objects.filter(workspace=workspace, is_active=True).values_list("member_id", "role")
        )
        return {
            "workspace_id": workspace.id,
            "user": request.user,
            "member_ids": set(members),
            "is_workspace_admin": members.get(request.user.id) == ROLE.ADMIN.value,
        }


def contacts_of(workspace):
    return (
        Contact.objects.filter(workspace=workspace)
        .select_related("responsible")
        .prefetch_related(
            Prefetch(
                "specialization_links",
                queryset=ContactSpecializationLink.objects.order_by(
                    "specialization__sort_order", "specialization__created_at"
                ),
                to_attr="active_links",
            )
        )
    )


def search_condition(text):
    """Every word is found somewhere in the contact, or the whole text is a part of the phone."""
    # "@name" is how a Telegram name is usually written
    words = [word.removeprefix("@") for word in fold(text).split()]
    condition = Q()
    for word in filter(None, words):
        condition &= Q(search_text__contains=word)
    if not any(symbol.isalpha() or symbol in "@_" for symbol in text):
        digits = phone_to_digits(text)
        if len(digits) >= 3:
            condition |= Q(phone_digits__contains=digits)
            if digits.startswith("8") and not text.strip().startswith("+"):
                # the beginning of a number dialled with 8
                condition |= Q(phone_digits__startswith="7" + digits[1:])
    return condition


class SearchSerializer(serializers.Serializer):
    search = serializers.CharField(required=False, allow_blank=True, max_length=255, default="")
    specialization_ids = serializers.ListField(child=serializers.UUIDField(), required=False, default=list)
    organizations = serializers.ListField(child=serializers.CharField(max_length=255), required=False, default=list)
    responsible_ids = serializers.ListField(child=serializers.UUIDField(), required=False, default=list)
    order_by = serializers.ChoiceField(
        choices=[f"{sign}{field}" for field in ORDERS for sign in ("", "-")], required=False, default="full_name"
    )
    page = serializers.IntegerField(min_value=1, max_value=100000, required=False, default=1)
    per_page = serializers.IntegerField(min_value=1, max_value=200, required=False, default=50)


class ContactSearchEndpoint(ContactBaseView):
    """The list. A POST, because the text may be a phone or an email and addresses are written to logs."""

    @allow_permission(READERS, level="WORKSPACE")
    def post(self, request, slug):
        workspace = get_object_or_404(Workspace, slug=slug)
        params = SearchSerializer(data=request.data)
        params.is_valid(raise_exception=True)
        params = params.validated_data
        contacts = contacts_of(workspace).filter(search_condition(params["search"]))
        if params["specialization_ids"]:
            # a subquery, so that a contact with several of them comes once
            contacts = contacts.filter(
                pk__in=ContactSpecializationLink.objects.filter(
                    specialization_id__in=params["specialization_ids"]
                ).values("contact_id")
            )
        if params["organizations"]:
            contacts = contacts.filter(organization__in=params["organizations"])
        if params["responsible_ids"]:
            contacts = contacts.filter(responsible_id__in=params["responsible_ids"])

        name = params["order_by"].removeprefix("-")
        contacts = contacts.order_by(ORDERS[name], ORDERS["full_name"], "id")
        if params["order_by"].startswith("-"):
            contacts = contacts.reverse()
        start = (params["page"] - 1) * params["per_page"]
        rows = contacts.defer("description_html", "search_text")[start : start + params["per_page"]]
        return Response(
            {
                "total": contacts.count(),
                "results": ContactListSerializer(rows, many=True, context=self.context(request, workspace)).data,
            },
            status=status.HTTP_200_OK,
        )


def find_duplicates(workspace, values, exclude=None):
    """Contacts with the same email, phone or Telegram name, and which of them match."""
    digits = phone_to_digits(values.get("phone", ""))
    email, telegram = values.get("email", "").lower(), values.get("telegram", "").lower()
    condition = Q()
    if email:
        condition |= Q(email__iexact=email)
    if digits:
        condition |= Q(phone_digits=digits)
    if telegram:
        condition |= Q(telegram__iexact=telegram)
    if not condition:
        return []
    found = Contact.objects.filter(condition, workspace=workspace)
    if exclude is not None:
        found = found.exclude(pk=exclude)
    return [
        {
            "id": str(contact.id),
            "full_name": contact.full_name,
            "organization": contact.organization,
            "matches": [
                field
                for field, is_same in (
                    ("email", email and contact.email.lower() == email),
                    ("phone", digits and contact.phone_digits == digits),
                    ("telegram", telegram and contact.telegram.lower() == telegram),
                )
                if is_same
            ],
        }
        for contact in found[:10]
    ]


def duplicates_response(duplicates):
    return Response({"error": "DUPLICATES", "duplicates": duplicates}, status=status.HTTP_409_CONFLICT)


class ContactListEndpoint(ContactBaseView):
    @allow_permission(READERS, level="WORKSPACE")
    def post(self, request, slug):
        workspace = get_object_or_404(Workspace, slug=slug)
        context = self.context(request, workspace)
        serializer = ContactWriteSerializer(data=request.data, context=context)
        serializer.is_valid(raise_exception=True)
        if request.data.get("allow_duplicates") is not True:
            duplicates = find_duplicates(workspace, serializer.validated_data)
            if duplicates:
                return duplicates_response(duplicates)
        contact = serializer.save(workspace_id=workspace.id)
        data = ContactDetailSerializer(contacts_of(workspace).get(pk=contact.pk), context=context).data
        return Response(data, status=status.HTTP_201_CREATED)


class ContactDetailEndpoint(ContactBaseView):
    @allow_permission(READERS, level="WORKSPACE")
    def get(self, request, slug, pk):
        workspace = get_object_or_404(Workspace, slug=slug)
        contact = get_object_or_404(contacts_of(workspace), pk=pk)
        data = ContactDetailSerializer(contact, context=self.context(request, workspace)).data
        return Response(data, status=status.HTTP_200_OK)

    @allow_permission(READERS, level="WORKSPACE")
    def patch(self, request, slug, pk):
        workspace = get_object_or_404(Workspace, slug=slug)
        context = self.context(request, workspace)
        with transaction.atomic():
            contact = get_object_or_404(Contact.objects.select_for_update(), pk=pk, workspace=workspace)
            # The version the user has been editing: someone else's change is not overwritten.
            expected = request.data.get("expected_updated_at")
            if expected is not None:
                try:
                    seen = parse_datetime(str(expected))
                except ValueError:
                    seen = None
                if seen is None or seen.tzinfo is None:
                    return bad_request("EXPECTED_UPDATED_AT_NOT_VALID")
                if seen != contact.updated_at:
                    return Response({"error": "CONTACT_CHANGED"}, status=status.HTTP_409_CONFLICT)
            serializer = ContactWriteSerializer(contact, data=request.data, partial=True, context=context)
            serializer.is_valid(raise_exception=True)
            if request.data.get("allow_duplicates") is not True:
                # Only what is being changed: a known duplicate must not get in the way of other edits.
                changed = {
                    field: value
                    for field, value in serializer.validated_data.items()
                    if field in ("email", "phone", "telegram") and value != getattr(contact, field)
                }
                duplicates = find_duplicates(workspace, changed, exclude=contact.pk)
                if duplicates:
                    return duplicates_response(duplicates)
            serializer.save()
        data = ContactDetailSerializer(contacts_of(workspace).get(pk=pk), context=context).data
        return Response(data, status=status.HTTP_200_OK)

    @allow_permission(READERS, level="WORKSPACE")
    def delete(self, request, slug, pk):
        workspace = get_object_or_404(Workspace, slug=slug)
        contact = get_object_or_404(Contact, pk=pk, workspace=workspace)
        is_own = request.user.id in (contact.created_by_id, contact.responsible_id)
        if not is_own and not self.context(request, workspace)["is_workspace_admin"]:
            return Response({"error": "CONTACT_DELETE_FORBIDDEN"}, status=status.HTTP_403_FORBIDDEN)
        contact.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ContactOrganizationListEndpoint(ContactBaseView):
    """Organizations entered so far, for suggestions and the filter."""

    @allow_permission(READERS, level="WORKSPACE")
    def get(self, request, slug):
        names = (
            Contact.objects.filter(workspace__slug=slug)
            .exclude(organization="")
            .order_by()
            .values_list("organization", flat=True)
            .distinct()
        )
        return Response(sorted(names, key=fold), status=status.HTTP_200_OK)


class ContactSpecializationListEndpoint(ContactBaseView):
    @allow_permission(READERS, level="WORKSPACE")
    def get(self, request, slug):
        specializations = ContactSpecialization.objects.filter(workspace__slug=slug)
        return Response(ContactSpecializationSerializer(specializations, many=True).data, status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def post(self, request, slug):
        workspace = get_object_or_404(Workspace, slug=slug)
        serializer = ContactSpecializationSerializer(data=request.data, context={"workspace_id": workspace.id})
        serializer.is_valid(raise_exception=True)
        values = {"workspace_id": workspace.id}
        if "sort_order" not in serializer.validated_data:
            last = ContactSpecialization.objects.filter(workspace=workspace).aggregate(last=Max("sort_order"))["last"]
            values["sort_order"] = (last or 0) + 10000
        with transaction.atomic():
            serializer.save(**values)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class ContactSpecializationDetailEndpoint(ContactBaseView):
    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def patch(self, request, slug, pk):
        specialization = get_object_or_404(ContactSpecialization, pk=pk, workspace__slug=slug)
        serializer = ContactSpecializationSerializer(
            specialization, data=request.data, partial=True, context={"workspace_id": specialization.workspace_id}
        )
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def delete(self, request, slug, pk):
        with transaction.atomic():
            # The lock keeps a contact from taking the specialization meanwhile.
            specialization = get_object_or_404(
                ContactSpecialization.objects.select_for_update(), pk=pk, workspace__slug=slug
            )
            if ContactSpecializationLink.objects.filter(
                specialization=specialization, contact__deleted_at__isnull=True
            ).exists():
                return bad_request("SPECIALIZATION_IN_USE")
            # Nothing depends on an unused specialization, so no cascade is needed.
            ContactSpecialization.objects.filter(pk=pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
