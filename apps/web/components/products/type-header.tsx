/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// hooks
import { useProductTypes } from "@/hooks/use-product-types";
// local imports
import { ProductRequirementsLink } from "./requirements-link";
import { ProductTypeIcon } from "./type-badge";
import { ProductTypeSelect } from "./type-select";
import { useProduct, useProductUpdate } from "./use-product";

type TFieldProps = {
  workspaceSlug: string;
  value: string | null | undefined;
  onChange: (id: string) => void;
  disabled?: boolean;
};

/** The type of a product with the link to its requirements on its right, once a type is chosen. */
export const ProductTypeField = observer(function ProductTypeField(props: TFieldProps) {
  const { workspaceSlug, value, onChange, disabled } = props;
  const { typeMap } = useProductTypes(workspaceSlug);
  const type = value ? typeMap[value] : undefined;

  return (
    <div data-product-type-field className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <div className="flex items-center gap-1.5">
        {type && <ProductTypeIcon type={type} size={16} useTypeColor />}
        <ProductTypeSelect
          workspaceSlug={workspaceSlug}
          value={value}
          onChange={onChange}
          variant="pill-md"
          disabled={disabled}
        />
      </div>
      {value && <ProductRequirementsLink workspaceSlug={workspaceSlug} productTypeId={value} />}
    </div>
  );
});

type THeaderProps = { workspaceSlug: string; projectId: string; issueId: string; disabled: boolean };

/** The type of an existing product under its name; the link follows a new type at once. */
export const ProductTypeHeader = observer(function ProductTypeHeader(props: THeaderProps) {
  const { workspaceSlug, projectId, issueId, disabled } = props;
  // the type just picked, shown before the server answers
  const [pickedTypeId, setPickedTypeId] = useState<string | null>(null);
  const { product, reload } = useProduct(workspaceSlug, projectId, issueId);
  const update = useProductUpdate(workspaceSlug, projectId, issueId);

  if (!product) return null;

  const changeType = async (product_type_id: string) => {
    setPickedTypeId(product_type_id);
    if (await update({ product: { product_type_id } })) await reload();
    setPickedTypeId(null);
  };

  return (
    <ProductTypeField
      workspaceSlug={workspaceSlug}
      value={pickedTypeId ?? product.product_type_id}
      onChange={(id) => void changeType(id)}
      disabled={disabled}
    />
  );
});
