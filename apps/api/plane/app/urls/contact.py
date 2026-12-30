# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.urls import path

from plane.app.views import (
    ContactDetailEndpoint,
    ContactListEndpoint,
    ContactOrganizationListEndpoint,
    ContactSearchEndpoint,
    ContactSpecializationDetailEndpoint,
    ContactSpecializationListEndpoint,
)

urlpatterns = [
    path("workspaces/<str:slug>/contacts/", ContactListEndpoint.as_view(), name="contacts"),
    path("workspaces/<str:slug>/contacts/search/", ContactSearchEndpoint.as_view(), name="contacts-search"),
    path(
        "workspaces/<str:slug>/contacts/organizations/",
        ContactOrganizationListEndpoint.as_view(),
        name="contact-organizations",
    ),
    path("workspaces/<str:slug>/contacts/<uuid:pk>/", ContactDetailEndpoint.as_view(), name="contact-detail"),
    path(
        "workspaces/<str:slug>/contact-specializations/",
        ContactSpecializationListEndpoint.as_view(),
        name="contact-specializations",
    ),
    path(
        "workspaces/<str:slug>/contact-specializations/<uuid:pk>/",
        ContactSpecializationDetailEndpoint.as_view(),
        name="contact-specialization-detail",
    ),
]
