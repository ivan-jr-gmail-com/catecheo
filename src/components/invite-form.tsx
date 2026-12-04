"use client";

import { useState } from "react";

import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ParishRole } from "@/lib/tenant";

const selectClass =
  "h-11 w-full rounded-md border border-input bg-transparent px-3 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export function InviteForm({
  action,
  emailLabel,
  roleLabel,
  groupsLabel,
  groupsHint,
  adminHint,
  noGroups,
  selectAllLabel,
  submitLabel,
  roles,
  groups,
}: {
  action: (formData: FormData) => void;
  emailLabel: string;
  roleLabel: string;
  groupsLabel: string;
  groupsHint: string;
  adminHint: string;
  noGroups: string;
  selectAllLabel: string;
  submitLabel: string;
  roles: Record<ParishRole, string>;
  groups: { id: string; label: string }[];
}) {
  const [role, setRole] = useState<ParishRole>("parish_admin");
  const [selected, setSelected] = useState<string[]>([]);
  const needsGroups = role !== "parish_admin";

  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label={emailLabel} htmlFor="email">
        <Input name="email" type="email" autoComplete="email" required />
      </Field>
      <Field label={roleLabel} htmlFor="role">
        <select
          name="role"
          className={selectClass}
          value={role}
          onChange={(event) => setRole(event.target.value as ParishRole)}
        >
          {(Object.keys(roles) as ParishRole[]).map((value) => (
            <option key={value} value={value}>
              {roles[value]}
            </option>
          ))}
        </select>
      </Field>
      {needsGroups ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-base font-medium">{groupsLabel}</legend>
          <p className="text-base text-muted-foreground">
            {groups.length === 0 ? noGroups : groupsHint}
          </p>
          {groups.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelected(groups.map((group) => group.id))}
            >
              {selectAllLabel}
            </Button>
          ) : null}
          {groups.map((group) => (
            <label key={group.id} className="flex min-h-11 items-center gap-3 text-base">
              <input
                type="checkbox"
                name="group_id"
                value={group.id}
                checked={selected.includes(group.id)}
                onChange={() =>
                  setSelected((current) =>
                    current.includes(group.id)
                      ? current.filter((id) => id !== group.id)
                      : [...current, group.id],
                  )
                }
                className="size-5"
              />
              {group.label}
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="text-base text-muted-foreground">{adminHint}</p>
      )}
      <Button type="submit">{submitLabel}</Button>
    </form>
  );
}
