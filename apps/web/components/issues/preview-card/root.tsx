/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// plane imports
import { PriorityIcon, StateGroupIcon } from "@plane/blocks/icons";
import type { TIssue, TStateGroups } from "@plane/types";
import { cn } from "@plane/utils";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
// components
import { IssueIdentifier } from "@/components/issues/issue-detail/issue-identifier";
// local imports
import { WorkItemPreviewCardDate } from "./date";
import { kindOf, productTypeIdOf, useProductTint } from "@/components/products/kind-icon";
import { ProductTypeBadge } from "@/components/products/type-badge";
import { useProductTypes } from "@/hooks/use-product-types";

type Props = {
  projectId: string;
  stateDetails: {
    group?: TStateGroups;
    id?: string;
    name?: string;
  };
  workItem: Pick<
    TIssue,
    | "id"
    | "name"
    | "sequence_id"
    | "priority"
    | "start_date"
    | "target_date"
    | "type_id"
    | "kind"
    | "product_type_id"
    | "product"
  >;
  /** A product lights up in a translucent color of its type. */
  isTinted?: boolean;
};

export const WorkItemPreviewCard = observer(function WorkItemPreviewCard(props: Props) {
  const { projectId, stateDetails, workItem, isTinted = false } = props;
  // store hooks
  const { getProjectIdentifierById } = useProject();
  const { getStateById } = useProjectState();
  // derived values
  const projectIdentifier = getProjectIdentifierById(projectId);
  const fallbackStateDetails = stateDetails.id ? getStateById(stateDetails.id) : undefined;
  const stateGroup = stateDetails?.group ?? fallbackStateDetails?.group ?? "backlog";
  const stateName = stateDetails?.name ?? fallbackStateDetails?.name;
  const tint = useProductTint({ kind: workItem.kind, product_type_id: productTypeIdOf(workItem) });
  const { workspaceSlug } = useParams();
  const { typeMap } = useProductTypes(workspaceSlug?.toString());
  const typeId = kindOf(workItem.kind) === "product" ? productTypeIdOf(workItem) : null;
  const productType = typeId ? typeMap[typeId] : undefined;

  return (
    <div
      data-preview-card
      className={cn("w-72 space-y-2", isTinted && tint && "rounded-md border p-2")}
      style={isTinted ? tint : undefined}
    >
      <div className="flex items-center justify-between gap-3 text-secondary">
        <IssueIdentifier
          size="xs"
          variant="secondary"
          projectId={projectId}
          projectIdentifier={projectIdentifier}
          issueSequenceId={workItem.sequence_id}
          kind={workItem.kind}
          productTypeId={productTypeIdOf(workItem)}
          issueTypeId={workItem.type_id}
        />
        <div className="flex shrink-0 items-center gap-1">
          <StateGroupIcon stateGroup={stateGroup} className="size-3 shrink-0" />
          <p className="text-caption-sm-medium">{stateName}</p>
        </div>
      </div>
      <div>
        <h6 className="text-body-xs-regular wrap-break-word">{workItem.name}</h6>
        {/* a product's type under its name, as in the hint over the name in the other layouts */}
        {productType && <ProductTypeBadge type={productType} className="mt-1.5" />}
      </div>
      <div className="flex h-5 items-center gap-1">
        <PriorityIcon priority={workItem.priority} />
        <WorkItemPreviewCardDate
          startDate={workItem.start_date}
          stateGroup={stateGroup}
          targetDate={workItem.target_date}
        />
      </div>
    </div>
  );
});
