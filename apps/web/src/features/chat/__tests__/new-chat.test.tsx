import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";

import { API_URL } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { ConversationHeader } from "../components/conversation-header";
import { useActiveConversation } from "../hooks/use-active-conversation";

const older = { id: "old", title: "Older chat", created_at: "2026-12-01T10:00:00Z", last_activity_at: "2026-12-01T10:00:00Z" };
const created = { ...older, id: "new", title: "Mitosis" };

function Header() {
  const conversation = useActiveConversation(null);
  return conversation.conversationsQuery.data ? <ConversationHeader conversation={conversation} /> : null;
}

test("a new chat opens straight away, before the list reloads", async () => {
  server.use(
    http.get(`${API_URL}/conversations`, () => HttpResponse.json([older]), { once: true }),
    http.get(`${API_URL}/conversations`, () => delay("infinite")),
    http.post(`${API_URL}/conversations`, () => HttpResponse.json(created, { status: 201 })),
  );
  renderWithQueryClient(<Header />);
  await userEvent.click(await screen.findByRole("button", { name: "New chat" }));

  await userEvent.type(screen.getByRole("textbox"), "Mitosis{Enter}");

  expect(await screen.findByRole("button", { name: /Mitosis/ })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Older chat/ })).not.toBeInTheDocument();
});
