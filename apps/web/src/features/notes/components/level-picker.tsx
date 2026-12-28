import { Button } from "@/components/ui/button";

import { HEADING_LEVELS } from "../utils/heading-levels";

type LevelPickerProps = {
  level: number;
  possibleLevels: number[];
  disabled: boolean;
  onChange: (level: number) => void;
};

export function LevelPicker({ level, possibleLevels, disabled, onChange }: LevelPickerProps) {
  return (
    <div role="group" aria-label="Heading level" className="flex items-center gap-0.5">
      {HEADING_LEVELS.map((option) => (
        <Button
          key={option}
          size="sm"
          variant="ghost"
          aria-label={`Heading ${option}`}
          aria-pressed={option === level}
          disabled={disabled || !possibleLevels.includes(option)}
          onClick={() => onChange(option)}
          className="px-2 aria-pressed:bg-active aria-pressed:text-fg"
        >
          H{option}
        </Button>
      ))}
    </div>
  );
}
