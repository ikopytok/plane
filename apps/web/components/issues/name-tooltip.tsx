/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactElement } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { Popover, PopoverContent, PopoverTrigger } from "@makeplane/propel/components/popover";
import { Tooltip } from "@makeplane/propel/components/tooltip";
// plane imports
import type { TIssue } from "@plane/types";
// components
import { kindOf, productTypeIdOf } from "@/components/products/kind-icon";
import { ProductTypeBadge } from "@/components/products/type-badge";
// hooks
import { useProductTypes } from "@/hooks/use-product-types";

type Props = {
  issue: Pick<TIssue, "name" | "kind" | "product_type_id" | "product"> | undefined;
  /** The name element the hint is about. */
  children: ReactElement;
  disabled?: boolean;
  align?: "start" | "center" | "end";
};

/**
 * The full name of a work item on hover. For a product the type follows under the name, on a plate in
 * its color, and the hint shows however short the name is; tasks and meetings keep the plain tooltip.
 */
export const WorkItemNameTooltip = observer(function WorkItemNameTooltip(props: Props) {
  const { issue, children, disabled = false, align } = props;
  const { workspaceSlug } = useParams();
  const { typeMap } = useProductTypes(workspaceSlug?.toString());
  const typeId = issue && kindOf(issue.kind) === "product" ? productTypeIdOf(issue) : null;
  const type = typeId ? typeMap[typeId] : undefined;

  if (!type)
    return (
      <Tooltip label={issue?.name ?? ""} layout="stacked" align={align} disabled={disabled}>
        {children}
      </Tooltip>
    );
  if (disabled) return children;

  return (
    <Popover>
      {/* hover only: a click on the name still opens the work item */}
      <PopoverTrigger openOnHover openOnClick={false} delay={300} render={children} />
      <PopoverContent side="top" align={align ?? "center"} sideOffset={6}>
        <div data-name-tooltip className="flex max-w-[500px] flex-col items-start gap-1.5">
          <p className="text-body-xs-medium wrap-break-word text-primary">{issue?.name}</p>
          <ProductTypeBadge type={type} />
        </div>
      </PopoverContent>
    </Popover>
  );
});
