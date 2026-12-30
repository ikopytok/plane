# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Django imports
from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

# Module imports
from plane.utils.contacts import fold, phone_to_digits

from .base import BaseModel


class ContactSpecialization(BaseModel):
    """What contacts are experts in. The directory is kept by workspace admins."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="contact_specializations")
    name = models.CharField(max_length=255)
    sort_order = models.FloatField(default=65535)
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.name} <{self.workspace_id}>"

    class Meta:
        constraints = [
            models.UniqueConstraint(
                "workspace",
                Lower("name"),
                condition=Q(deleted_at__isnull=True),
                name="contact_specialization_unique_name_workspace_when_deleted_at_null",
            )
        ]
        verbose_name = "Contact Specialization"
        verbose_name_plural = "Contact Specializations"
        db_table = "contact_specializations"
        ordering = ("sort_order", "created_at")


class Contact(BaseModel):
    """A person outside the workspace. Personal data: never sent to webhooks, the public API or logs."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="contacts")
    full_name = models.CharField(max_length=255)
    position = models.CharField(max_length=255, blank=True, default="")
    organization = models.CharField(max_length=255, blank=True, default="", db_index=True)
    email = models.CharField(max_length=255, blank=True, default="")
    phone = models.CharField(max_length=64, blank=True, default="")
    telegram = models.CharField(max_length=32, blank=True, default="")
    description_html = models.TextField(blank=True, default="<p></p>")
    # The workspace member who keeps in touch with the contact.
    responsible = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="responsible_contacts"
    )
    # Derived from the fields above on every save.
    phone_digits = models.CharField(max_length=64, blank=True, default="", editable=False)
    search_text = models.TextField(blank=True, default="", editable=False)

    def save(self, *args, **kwargs):
        self.phone_digits = phone_to_digits(self.phone)
        self.search_text = fold(
            " ".join([self.full_name, self.position, self.organization, self.email, self.telegram, self.phone])
        )
        super().save(*args, **kwargs)

    def __str__(self):
        # No name here: the text of an object ends up in logs.
        return f"Contact <{self.id}>"

    class Meta:
        verbose_name = "Contact"
        verbose_name_plural = "Contacts"
        db_table = "contacts"
        ordering = ("full_name", "created_at")


class ContactSpecializationLink(BaseModel):
    contact = models.ForeignKey(Contact, on_delete=models.CASCADE, related_name="specialization_links")
    specialization = models.ForeignKey(ContactSpecialization, on_delete=models.CASCADE, related_name="contact_links")

    def __str__(self):
        return f"{self.contact_id}:{self.specialization_id}"

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["contact", "specialization"],
                condition=Q(deleted_at__isnull=True),
                name="contact_specialization_link_unique_when_deleted_at_null",
            )
        ]
        verbose_name = "Contact Specialization Link"
        verbose_name_plural = "Contact Specialization Links"
        db_table = "contact_specialization_links"
        ordering = ("created_at",)
