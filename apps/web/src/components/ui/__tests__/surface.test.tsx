import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { Surface } from "../surface";

test("Surface renders the requested element with its props", () => {
  render(
    <Surface as="section" aria-label="Card" padding="lg">
      Hello
    </Surface>,
  );

  const card = screen.getByRole("region", { name: "Card" });

  expect(card.tagName).toBe("SECTION");
});
