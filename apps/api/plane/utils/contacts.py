# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Contacts: how phones, Telegram names and search text are brought to one form."""

# Python imports
import re

TELEGRAM_LINK = re.compile(r"^(?:https?://)?(?:www\.)?(?:t\.me|telegram\.me)/", re.IGNORECASE)
TELEGRAM_NAME = re.compile(r"^[A-Za-z0-9_]{4,32}$")
# Where an extension starts: "+7 495 123-45-67, доб. 12"
PHONE_BODY = re.compile(r"^[\d\s()+\-.]*")


def phone_to_digits(phone):
    """Digits of a phone without its extension. A Russian number is the same with 8 and with +7."""
    digits = re.sub(r"\D", "", PHONE_BODY.match(phone or "").group())
    if len(digits) == 11 and digits.startswith("8") and not phone.strip().startswith("+"):
        return "7" + digits[1:]
    return digits


def normalize_telegram(value):
    """The bare name from `name`, `@name` or a t.me link; None when it is not a Telegram name."""
    name = TELEGRAM_LINK.sub("", value.strip())
    name = name.split("?")[0].strip("/").removeprefix("@")
    return name if TELEGRAM_NAME.match(name) else None


def fold(text):
    """Text as it is compared in the search: case and the letter ё do not matter."""
    return " ".join((text or "").casefold().replace("ё", "е").split())
