"use client";

import { useState } from "react";

import { RadioGroup } from "@/components/ui/radio-group";
import { VerdictLabel } from "@/features/quiz/components/verdict-label";

import { PageKeycap } from "./page-keycap";

const QUESTION = "When does firing again take a stronger stimulus than usual?";
const RIGHT_OPTION_ID = "B";
const options = [
  { id: "A", label: "A. In the absolute refractory period" },
  { id: "B", label: "B. In the relative refractory period" },
  { id: "C", label: "C. Once it’s back at rest" },
];

export function DemoQuiz() {
  const [answer, setAnswer] = useState<string | null>(null);
  const isRight = answer === RIGHT_OPTION_ID;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-fg">{QUESTION}</p>
      <RadioGroup label={QUESTION} options={options} value={answer} onChange={setAnswer} />
      {answer !== null && (
        <div>
          <VerdictLabel verdict={isRight ? "correct" : "incorrect"} />
          <p>
            {!isRight && "The right answer is B. "}
            Some potassium channels are still open then. <PageKeycap page={12} />
          </p>
        </div>
      )}
    </div>
  );
}
