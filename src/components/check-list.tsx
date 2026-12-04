"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

export function CheckList({
  name,
  legend,
  hint,
  selectAllLabel,
  options,
  initiallySelected,
}: {
  name: string;
  legend: string;
  hint?: string;
  selectAllLabel: string;
  options: { id: string; label: string }[];
  initiallySelected: string[];
}) {
  const [selected, setSelected] = useState(initiallySelected);

  if (options.length === 0) return null;

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-base font-medium">{legend}</legend>
      {hint ? <p className="text-base text-muted-foreground">{hint}</p> : null}
      <Button type="button" variant="outline" onClick={() => setSelected(options.map((option) => option.id))}>
        {selectAllLabel}
      </Button>
      {options.map((option) => (
        <label key={option.id} className="flex min-h-11 items-center gap-3 text-base">
          <input
            type="checkbox"
            name={name}
            value={option.id}
            checked={selected.includes(option.id)}
            onChange={() =>
              setSelected((current) =>
                current.includes(option.id)
                  ? current.filter((id) => id !== option.id)
                  : [...current, option.id],
              )
            }
            className="size-5"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
