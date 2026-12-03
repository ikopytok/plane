/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { observer } from "mobx-react";
import { Controller, useForm } from "react-hook-form";
import { Button } from "@makeplane/propel/components/button";
import {
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { InputField } from "@makeplane/propel/components/input-field";
// plane imports
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import { validateDisplayName, validateOptionalPersonName, validatePersonName } from "@plane/utils";
// hooks
import { useMember } from "@/hooks/store/use-member";

type TValues = { first_name: string; last_name: string; display_name: string };

/** The user of a member row: its id is the user's. */
type TMember = { id: string; first_name?: string; last_name?: string; display_name?: string; email?: string };

type Props = {
  workspaceSlug: string;
  /** The member being renamed; the dialog is closed without one. */
  member: TMember | null;
  onClose: () => void;
};

const EMPTY: TValues = { first_name: "", last_name: "", display_name: "" };

/** A workspace admin changes the names of a member: the full name and the display name, nothing else. */
export const EditMemberNameDialog = observer(function EditMemberNameDialog(props: Props) {
  const { workspaceSlug, member, onClose } = props;
  const { t } = useTranslation();
  const {
    workspace: { updateMemberName },
  } = useMember();
  const {
    control,
    formState: { errors, isSubmitting },
    handleSubmit,
    reset,
  } = useForm<TValues>({ defaultValues: EMPTY });

  useEffect(() => {
    if (member)
      reset({
        first_name: member.first_name ?? "",
        last_name: member.last_name ?? "",
        display_name: member.display_name ?? "",
      });
  }, [member, reset]);

  const submit = async (values: TValues) => {
    if (!member) return;
    try {
      await updateMemberName(workspaceSlug, member.id, {
        first_name: values.first_name.trim(),
        last_name: values.last_name.trim(),
        display_name: values.display_name.trim(),
      });
      setToast({ type: "success", title: t("toast.success"), message: t("workspace_members.name_updated") });
      onClose();
    } catch (error) {
      const reason = error && typeof error === "object" ? Object.values(error).flat()[0] : undefined;
      setToast({
        type: "error",
        title: t("toast.error"),
        message: typeof reason === "string" ? reason : t("something_went_wrong_please_try_again"),
      });
    }
  };

  const field = (name: keyof TValues, label: string, isRequired: boolean) => (
    <Controller
      control={control}
      name={name}
      rules={{ required: isRequired ? t("workspace_members.name_required") : false, validate: validator(name) }}
      render={({ field: { value, onChange, ref } }) => (
        <InputField
          size="lg"
          orientation="vertical"
          id={`member-${name}`}
          name={name}
          type="text"
          label={label}
          required={isRequired}
          value={value}
          onChange={onChange}
          ref={ref}
          error={errors[name]?.message}
          maxLength={50}
        />
      )}
    />
  );

  return (
    <Dialog open={!!member} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="md">
        <form onSubmit={handleSubmit(submit)} className="flex min-h-0 flex-1 flex-col">
          <DialogMain>
            <DialogHeader>
              <DialogHeading>
                <DialogTitle>{t("workspace_members.edit_name_title")}</DialogTitle>
              </DialogHeading>
            </DialogHeader>
            <DialogBody tabIndex={0}>
              <div className="space-y-5">
                {field("first_name", t("first_name"), true)}
                {field("last_name", t("last_name"), false)}
                {field("display_name", t("display_name"), true)}
                {member?.email && <p className="text-body-xs-regular text-tertiary">{member.email}</p>}
              </div>
            </DialogBody>
          </DialogMain>
          <DialogActions>
            <Button variant="secondary" size="md" stretch="auto" onClick={onClose} label={t("cancel")} />
            <Button variant="primary" size="md" stretch="auto" type="submit" loading={isSubmitting} label={t("save")} />
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
});

/** The same checks as the profile form. */
const validator = (name: keyof TValues) => {
  if (name === "first_name") return (value: string) => validatePersonName(value);
  if (name === "last_name") return (value: string) => validateOptionalPersonName(value);
  return (value: string) => validateDisplayName(value);
};
