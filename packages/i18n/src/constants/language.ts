/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TLanguage, ILanguageOption } from "../types";

/** Shown for a key the chosen language does not have. */
export const FALLBACK_LANGUAGE: TLanguage = "en";

/** The language before signing in and after signing out. */
export const DEFAULT_LANGUAGE: TLanguage = "ru";

export const SUPPORTED_LANGUAGES: ILanguageOption[] = [
  { label: "English", value: "en" },
  { label: "Français", value: "fr" },
  { label: "Español", value: "es" },
  { label: "日本語", value: "ja" },
  { label: "简体中文", value: "zh-CN" },
  { label: "繁體中文", value: "zh-TW" },
  { label: "Русский", value: "ru" },
  { label: "Italian", value: "it" },
  { label: "Čeština", value: "cs" },
  { label: "Slovenčina", value: "sk" },
  { label: "Deutsch", value: "de" },
  { label: "Українська", value: "ua" },
  { label: "Polski", value: "pl" },
  { label: "한국어", value: "ko" },
  { label: "Português Brasil", value: "pt-BR" },
  { label: "Indonesian", value: "id" },
  { label: "Română", value: "ro" },
  { label: "Tiếng việt", value: "vi-VN" },
  { label: "Türkçe", value: "tr-TR" },
  { label: "ქართული", value: "ka-ge" },
  { label: "Nederlands", value: "nl" },
  { label: "Български", value: "bg" },
];

/**
 * The languages a user can pick in this fork. The other translations stay in the code, so a user who
 * chose one of them earlier still sees it, but they are no longer offered.
 */
export const SELECTABLE_LANGUAGES: ILanguageOption[] = [
  { label: "Русский", value: "ru" },
  { label: "English", value: "en" },
];

export const LANGUAGE_STORAGE_KEY = "userLanguage";
