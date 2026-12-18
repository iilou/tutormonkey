import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { ChatModel } from "@/types/api";

import { CostIcon } from "../components/cost-icon";
import { ModelSelect } from "../components/model-select";

const models: ChatModel[] = [
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", provider: "anthropic", tier: "Economy", cost_level: "cheap", is_local: false },
  {
    id: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    provider: "anthropic",
    tier: "General purpose",
    cost_level: "pricey",
    is_local: false,
  },
  { id: "qwen3:4b", label: "Qwen3 4B (local)", provider: "ollama", tier: "Free local testing", cost_level: "free", is_local: true },
];

function renderModelSelect() {
  render(<ModelSelect models={models} selectedModel={models[0]} onSelect={vi.fn()} emptyLabel="No models" />);
  return screen.getByRole("button", { name: "Model: Claude Haiku 5.5" });
}

test("lists each model with its cost icon and tier", async () => {
  await userEvent.click(renderModelSelect());

  const haiku = screen.getByRole("menuitem", { name: /Claude Haiku 5.5/ });
  const sonnet = screen.getByRole("menuitem", { name: /Claude Sonnet 5.5/ });
  const qwen = screen.getByRole("menuitem", { name: /Qwen3 4B/ });
  expect(within(haiku).getByLabelText("Low cost")).toBeInTheDocument();
  expect(within(haiku).getByText("Economy")).toBeInTheDocument();
  expect(within(sonnet).getByLabelText("Higher cost")).toBeInTheDocument();
  expect(within(sonnet).getByText("General purpose")).toBeInTheDocument();
  expect(within(qwen).getByLabelText("Free")).toBeInTheDocument();
});

test.each([
  ["free", 0],
  ["cheap", 1],
  ["pricey", 3],
] as const)("a %s model fills %i bars", (level, filledBars) => {
  const { container } = render(<CostIcon level={level} />);

  expect(container.querySelectorAll("[data-filled=true]")).toHaveLength(filledBars);
  expect(container.querySelectorAll("[data-filled]")).toHaveLength(3);
});

test("the button shows only the model name", () => {
  const trigger = renderModelSelect();

  expect(trigger).toHaveTextContent("Claude Haiku 5.5");
  expect(within(trigger).queryByLabelText("Low cost")).not.toBeInTheDocument();
});

test("shows a leading icon inside the model button", () => {
  render(
    <ModelSelect
      models={models}
      selectedModel={models[0]}
      onSelect={vi.fn()}
      emptyLabel="No models"
      leadingIcon={<svg role="img" aria-label="Chat credit: $0.84 left" />}
    />,
  );

  const trigger = screen.getByRole("button", { name: "Model: Claude Haiku 5.5" });
  expect(within(trigger).getByRole("img", { name: "Chat credit: $0.84 left" })).toBe(trigger.firstElementChild);
});
