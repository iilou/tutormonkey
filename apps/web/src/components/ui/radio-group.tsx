import { useId } from "react";

import { cn } from "@/utils/cn";

type RadioGroupProps = {
  label: string;
  options: { id: string; label: string }[];
  value: string | null;
  onChange: (id: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
};

export function RadioGroup({ label, options, value, onChange, disabled = false, autoFocus = false }: RadioGroupProps) {
  const name = useId();

  return (
    <fieldset aria-label={label} disabled={disabled} className="space-y-1">
      {options.map((option, index) => (
        <label
          key={option.id}
          className={cn(
            "flex cursor-pointer items-start gap-2 rounded-control px-3 py-2 text-sm transition-colors duration-150 ease-out",
            "text-fg-secondary hover:bg-hover has-checked:bg-active has-checked:text-fg",
            "has-disabled:cursor-default has-disabled:text-fg-disabled",
          )}
        >
          <input
            type="radio"
            name={name}
            value={option.id}
            checked={option.id === value}
            onChange={() => onChange(option.id)}
            autoFocus={autoFocus && index === 0}
            className="mt-0.5 shrink-0 accent-fg"
          />
          <span className="min-w-0 wrap-anywhere">{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
