# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Django imports
from django.db import transaction

# Third party imports
from rest_framework import serializers

# Module imports
from plane.db.models import Contact, ContactSpecialization, ContactSpecializationLink, WorkspaceMember
from plane.utils.contacts import normalize_telegram, phone_to_digits
from plane.utils.content_validator import validate_html_content

from .base import BaseSerializer

MEMBER = 15
MAX_SPECIALIZATIONS = 50


class ContactSpecializationSerializer(BaseSerializer):
    class Meta:
        model = ContactSpecialization
        fields = ["id", "name", "sort_order", "is_active", "created_at", "updated_at"]

    def validate_name(self, name):
        others = ContactSpecialization.objects.filter(workspace_id=self.context["workspace_id"], name__iexact=name)
        if self.instance is not None:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError("NAME_ALREADY_EXISTS")
        return name


class ContactListSerializer(BaseSerializer):
    """A row of the list: everything but the description."""

    specialization_ids = serializers.SerializerMethodField()
    responsible = serializers.SerializerMethodField()
    can_delete = serializers.SerializerMethodField()

    class Meta:
        model = Contact
        fields = [
            "id",
            "full_name",
            "position",
            "organization",
            "email",
            "phone",
            "telegram",
            "specialization_ids",
            "responsible",
            "can_delete",
            "created_by",
            "updated_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_specialization_ids(self, contact):
        return [str(link.specialization_id) for link in contact.active_links]

    def get_responsible(self, contact):
        """With the name: a person who has left is not among the members the browser knows."""
        if contact.responsible_id is None:
            return None
        return {
            "id": str(contact.responsible_id),
            "display_name": contact.responsible.display_name,
            "is_member": contact.responsible_id in self.context["member_ids"],
        }

    def get_can_delete(self, contact):
        user_id = self.context["user"].id
        return self.context["is_workspace_admin"] or user_id in (contact.created_by_id, contact.responsible_id)


class ContactDetailSerializer(ContactListSerializer):
    class Meta(ContactListSerializer.Meta):
        fields = [*ContactListSerializer.Meta.fields, "description_html"]
        read_only_fields = fields


class ContactWriteSerializer(BaseSerializer):
    email = serializers.EmailField(max_length=255, required=False, allow_blank=True)
    telegram = serializers.CharField(max_length=255, required=False, allow_blank=True)
    responsible_id = serializers.UUIDField(required=False, allow_null=True)
    specialization_ids = serializers.ListField(
        child=serializers.UUIDField(), required=False, max_length=MAX_SPECIALIZATIONS
    )

    class Meta:
        model = Contact
        fields = [
            "full_name",
            "position",
            "organization",
            "email",
            "phone",
            "telegram",
            "description_html",
            "responsible_id",
            "specialization_ids",
        ]

    def validate_full_name(self, value):
        return " ".join(value.split())

    def validate_organization(self, value):
        # Stray spaces would make another organization in the filter.
        return " ".join(value.split())

    def validate_phone(self, value):
        if value and len(phone_to_digits(value)) < 3:
            raise serializers.ValidationError("PHONE_NOT_VALID")
        return value

    def validate_telegram(self, value):
        if not value:
            return ""
        name = normalize_telegram(value)
        if name is None:
            raise serializers.ValidationError("TELEGRAM_NOT_VALID")
        return name

    def validate_description_html(self, value):
        if not value:
            return "<p></p>"
        is_valid, _, sanitized = validate_html_content(value)
        if not is_valid:
            raise serializers.ValidationError("html content is not valid")
        return sanitized if sanitized is not None else value

    def validate_responsible_id(self, value):
        # The current person may stay after leaving the workspace.
        if value is None or (self.instance is not None and self.instance.responsible_id == value):
            return value
        if not WorkspaceMember.objects.filter(
            workspace_id=self.context["workspace_id"],
            member_id=value,
            role__gte=MEMBER,
            is_active=True,
            member__is_active=True,
        ).exists():
            raise serializers.ValidationError("RESPONSIBLE_NOT_VALID")
        return value

    def validate_specialization_ids(self, value):
        wanted = set(value)
        known = dict(
            ContactSpecialization.objects.filter(workspace_id=self.context["workspace_id"], pk__in=wanted).values_list(
                "id", "is_active"
            )
        )
        # A specialization disabled since stays with those who have it.
        current = self._current_specializations()
        if any(pk not in known or not (known[pk] or pk in current) for pk in wanted):
            raise serializers.ValidationError("SPECIALIZATION_NOT_VALID")
        return wanted

    def _current_specializations(self):
        if self.instance is None:
            return set()
        return set(
            ContactSpecializationLink.objects.filter(contact=self.instance).values_list("specialization_id", flat=True)
        )

    @transaction.atomic
    def create(self, validated_data):
        wanted = validated_data.pop("specialization_ids", set())
        contact = Contact.objects.create(**validated_data)
        self._link(contact, wanted)
        return contact

    @transaction.atomic
    def update(self, instance, validated_data):
        wanted = validated_data.pop("specialization_ids", None)
        contact = super().update(instance, validated_data)
        if wanted is not None:
            current = self._current_specializations()
            # Links hold no history, so they go for good.
            ContactSpecializationLink.all_objects.filter(
                contact=contact, specialization_id__in=current - wanted
            ).delete()
            self._link(contact, wanted - current)
        return contact

    def _link(self, contact, specialization_ids):
        user = self.context["user"]
        ContactSpecializationLink.objects.bulk_create(
            [
                ContactSpecializationLink(contact=contact, specialization_id=pk, created_by=user)
                for pk in specialization_ids
            ]
        )
