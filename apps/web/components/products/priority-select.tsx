/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import { Select } from "@plane/blocks/select";
import { useTranslation } from "@plane/i18n";
import type { TProductPriority } from "@plane/types";
// local imports
import { PRIORITIES, ProductPriorityBadge } from "./priority-badge";

type TOption = { id: TProductPriority; name: string };

type Props = {
  value: TProductPriority;
  onChange: (priority: TProductPriority) => void;
  variant?: "pill-md" | "select-md";
  disabled?: boolean;
};

/** Priority of a product: always one of three, base by default. */
export function ProductPrioritySelect(props: Props) {
  const { value, onChange, variant = "select-md", disabled } = props;
  const { t } = useTranslation();
  const options: TOption[] = PRIORITIES.map((id) => ({ id, name: t(`product.priorities.${id}`) }));

  return (
    <Select<TOption>
      getValues={() => options}
      value={options.find((option) => option.id === value) ?? null}
      onChange={(id) => onChange(String(id) as TProductPriority)}
      getOptionValue={(option) => option.id}
      getOptionLabel={(option) => option.name}
      placeholder={t("product.priority")}
      pinSelected={false}
      disabled={disabled}
    >
      <Select.Trigger<TOption> variant={variant} aria-label={t("product.priority")}>
        {() => <ProductPriorityBadge priority={value} withLabel />}
      </Select.Trigger>
    </Select>
  );
}
