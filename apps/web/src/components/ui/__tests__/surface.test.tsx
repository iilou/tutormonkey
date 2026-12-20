import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { Surface, surfaceStyles } from "../surface";

test("floating surfaces get the lit top edge and resting ones do not", () => {
  const floating = surfaceStyles({ variant: "floating" });
  const resting = surfaceStyles({ variant: "resting" });

  expect(floating).toContain("inset-shadow-lit");
  expect(resting).not.toContain("inset-shadow-lit");
});

test("Surface renders the requested element with its props", () => {
  render(
    <Surface as="section" aria-label="Card" padding="lg">
      Hello
    </Surface>,
  );

  const card = screen.getByRole("region", { name: "Card" });

  expect(card.tagName).toBe("SECTION");
  expect(card).toHaveClass("p-5");
});

test("row surfaces lay children out in a row", () => {
  expect(surfaceStyles({ isRow: true })).toContain("flex");
});

test("bars with tight padding get the bar radius so control corners nest inside them", () => {
  expect(surfaceStyles({ padding: "xs" })).toContain("rounded-bar");
  expect(surfaceStyles({ padding: "xs" })).not.toContain("rounded-tray");
  expect(surfaceStyles({ padding: "md" })).toContain("rounded-tray");
});
