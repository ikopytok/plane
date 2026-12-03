# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from html import escape

from django.db import migrations

# A copy of plane.db.models.product as of this migration.
EMPTY_REQUIREMENTS = ("", "<p></p>")


def requirements_template(name):
    return f"<h2>Требования к {escape(name.strip())}</h2><p></p>"


def add_requirements_pages(apps, schema_editor):
    """
    Give every product type without requirements a page with only its heading. The deploy log lists the types
    that already had requirements and those that got the template.
    """
    ProductType = apps.get_model("db", "ProductType")
    had, created = [], []
    for product_type in ProductType.objects.filter(deleted_at__isnull=True).order_by("workspace_id", "sort_order"):
        if (product_type.requirements_html or "").strip() in EMPTY_REQUIREMENTS:
            product_type.requirements_html = requirements_template(product_type.name)
            product_type.save(update_fields=["requirements_html"])
            created.append(product_type.name)
        else:
            had.append(product_type.name)
    print(f"\n  Product type requirements already there ({len(had)}): {', '.join(had) or '-'}")
    print(f"  Product type requirements created ({len(created)}): {', '.join(created) or '-'}")


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0134_workspace_user_current_activity"),
    ]

    operations = [
        migrations.RunPython(add_requirements_pages, migrations.RunPython.noop),
    ]
