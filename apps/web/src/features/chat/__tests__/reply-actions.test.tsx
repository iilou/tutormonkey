import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { getNotifications } from "@/lib/notifications";
import { API_URL } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { ChatModel, Message } from "@/types/api";

import { ConversationChat } from "../components/conversation-chat";
import { CopyReplyButton } from "../components/copy-reply-button";
import { makeQuestion, makeReply } from "./messages";

const model: ChatModel = {
  id: "qwen3:4b",
  label: "Qwen",
  provider: "ollama",
  tier: "free",
  cost_level: "free",
  is_local: true,
};

test("trying again sends the chosen model and scope, then shows the new reply", async () => {
  let saved: Message[] = [makeQuestion("1"), makeReply("2", { status: "failed", content: "" })];
  let retried: unknown;
  server.use(
    http.get(`${API_URL}/conversations/conv-1/messages`, () => HttpResponse.json(saved)),
    http.post(`${API_URL}/conversations/conv-1/messages/1/retry`, async ({ request }) => {
      retried = await request.json();
      saved = [makeQuestion("1"), makeReply("3", { content: "A better answer" })];
      return new HttpResponse("", { headers: { "Content-Type": "text/event-stream" } });
    }),
  );
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  onTestFinished(() => void vi.unstubAllGlobals());
  renderWithQueryClient(
    <ConversationChat
      conversationId="conv-1"
      documentId="doc-1"
      settings={{ model, scope: "document", page: 12, context: [], includePage: () => {} }}
      contextPreview={null}
      controls={null}
      focus={{ isRequested: false, onFocused: () => {} }}
      messageExtras={{ renderAction: () => null }}
    />,
  );

  await userEvent.click(await screen.findByRole("button", { name: "Try again" }));

  expect(await screen.findByText("A better answer")).toBeInTheDocument();
  expect(screen.queryByText("No reply.")).not.toBeInTheDocument();
  expect(retried).toEqual({ model: "qwen3:4b", scope: "document" });
});

describe("the copy button", () => {
  function stubClipboard(write: (items: ClipboardItem[]) => Promise<void>) {
    vi.stubGlobal("ClipboardItem", class { constructor(readonly data: Record<string, Blob>) {} });
    vi.stubGlobal("navigator", { clipboard: { write } });
    onTestFinished(() => void vi.unstubAllGlobals());
  }

  test("copies text and formatting, and says so", async () => {
    const write = vi.fn(async () => {});
    stubClipboard(write);
    render(<CopyReplyButton message={makeReply("1", { content: "**BFS**" })} documentId="doc-1" />);

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));

    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(write).toHaveBeenCalledOnce();
  });

  test("says when the browser refuses", async () => {
    stubClipboard(() => Promise.reject(new Error("denied")));
    render(<CopyReplyButton message={makeReply("1")} documentId="doc-1" />);

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));

    await waitFor(() => expect(getNotifications()).toHaveLength(1));
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
  });
});
