# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""A new user starts in Russian with the week from Monday, however the account is created."""

import pytest
from django.urls import reverse

from plane.authentication.utils.redirection_path import get_redirection_path
from plane.db.models import Profile, User
from plane.tests.contract.app.test_authentication import django_client, setup_instance  # noqa: F401


@pytest.mark.contract
@pytest.mark.django_db
def test_sign_up_with_password_starts_in_russian_from_monday(django_client, setup_instance):  # noqa: F811
    response = django_client.post(
        reverse("sign-up"), {"email": "newcomer@plane.so", "password": "Str0ng!Passw0rd#2026"}, follow=False
    )
    assert response.status_code == 302
    assert "error_code" not in response.url, response.url
    profile = Profile.objects.get(user__email="newcomer@plane.so")
    assert profile.language == "ru"
    assert profile.start_of_the_week == Profile.MONDAY


@pytest.mark.contract
@pytest.mark.django_db
def test_a_profile_made_later_starts_the_same_way():
    user = User.objects.create(email="late@plane.so", username="late")
    get_redirection_path(user)
    profile = Profile.objects.get(user=user)
    assert (profile.language, profile.start_of_the_week) == ("ru", Profile.MONDAY)


@pytest.mark.contract
@pytest.mark.django_db
def test_existing_profiles_keep_their_choice():
    user = User.objects.create(email="old@plane.so", username="old")
    Profile.objects.create(user=user, language="en", start_of_the_week=Profile.SUNDAY)
    get_redirection_path(user)
    profile = Profile.objects.get(user=user)
    assert (profile.language, profile.start_of_the_week) == ("en", Profile.SUNDAY)
