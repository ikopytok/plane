# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Django imports
from django.db import transaction

# Module imports
from plane.db.models import IssueType, ProductType, Workspace, WorkItemKind

# The product types every workspace starts with: name, short name, lucide icon and color. The first three
# existed before the others and keep the look the web app gives them, so they come without an icon and a color.
# Migration 0130 adds the same list to the workspaces that already used products; keep the two in step.
INITIAL_PRODUCT_TYPES = (
    ("Реформа", "Реформа", "Flag", "#dc2626"),
    ("Доклад", "Доклад", "Mic", "#2563eb"),
    ("Научная статья", "Науч. статья", "BookOpen", "#4f46e5"),
    ("Обзор", "Обзор", "Eye", "#0891b2"),
    ("Аналитическая записка", "Записка", None, None),
    ("Аналитическая презентация", "Презентация", None, None),
    ("Датасет", "Датасет", None, None),
    ("IT-продукт", "IT-продукт", "Cpu", "#0d9488"),
    ("Мероприятие", "Мероприятие", "Calendar", "#db2777"),
    ("Публичная статья", "Публ. статья", "Globe", "#0ea5e9"),
    ("Заявка на грант", "Грант", "DollarSign", "#65a30d"),
    ("Концепция", "Концепция", "Compass", "#a21caf"),
    ("Справка", "Справка", "Info", "#475569"),
    ("Коммерческое предложение", "Ком. предложение", "Briefcase", "#92400e"),
    ("Код", "Код", "Code", "#ea580c"),
    ("Тезисы", "Тезисы", "List", "#ca8a04"),
    ("Проект мероприятия", "Проект мероприятия", "Clipboard", "#e11d48"),
)


def initial_product_type_fields(short_name, icon, color):
    """The fields of an initial product type besides its name."""
    fields = {"short_name": short_name}
    if icon:
        fields.update(logo_props={"in_use": "icon", "icon": {"name": icon, "color": color}}, color=color)
    return fields


def get_meeting_work_item_type(workspace_id):
    """Return the system type of meetings, creating it on first use."""
    found = IssueType.objects.filter(workspace_id=workspace_id, kind=WorkItemKind.MEETING).first()
    if found:
        return found
    with transaction.atomic():
        Workspace.objects.select_for_update().get(pk=workspace_id)
        work_item_type, _ = IssueType.objects.get_or_create(
            workspace_id=workspace_id, kind=WorkItemKind.MEETING, defaults={"name": "Meeting"}
        )
    return work_item_type


def get_product_work_item_type(workspace_id):
    """
    Return the system type of products, creating it on first use.

    The initial product types are created together with it, so the ones an admin deletes later
    do not come back.
    """
    found = IssueType.objects.filter(workspace_id=workspace_id, kind=WorkItemKind.PRODUCT).first()
    if found:
        return found
    with transaction.atomic():
        # Serializes concurrent first uses.
        Workspace.objects.select_for_update().get(pk=workspace_id)
        work_item_type, created = IssueType.objects.get_or_create(
            workspace_id=workspace_id, kind=WorkItemKind.PRODUCT, defaults={"name": "Product"}
        )
        if created:
            for index, (name, short_name, icon, color) in enumerate(INITIAL_PRODUCT_TYPES, start=1):
                ProductType.objects.get_or_create(
                    workspace_id=workspace_id,
                    name__iexact=name,
                    defaults={
                        "name": name,
                        "sort_order": index * 10000,
                        **initial_product_type_fields(short_name, icon, color),
                    },
                )
    return work_item_type
