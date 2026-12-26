import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";

import { type ChatInput, streamReply } from "../api/stream-reply";
import { useChatStream } from "../hooks/use-chat-stream";

vi.mock("../api/stream-reply", () => ({ streamReply: vi.fn() }));

const input: ChatInput = { question: "Why?", model: "qwen3:4b", document_id: "document-1", page: 1, context: [], scope: "global" };

function renderChatStream(onReplyFinished: () => void) {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useChatStream("conversation-1", { onReplyFinished }), { wrapper });
}

test.each([
  ["finishes", () => Promise.resolve()],
  ["is refused", () => Promise.reject(new Error("You're out of chat credit."))],
])("calls back when a reply %s", async (_, outcome) => {
  vi.mocked(streamReply).mockImplementation(outcome);
  const onReplyFinished = vi.fn();
  const { result } = renderChatStream(onReplyFinished);

  await act(() => result.current.send(input));

  expect(onReplyFinished).toHaveBeenCalledOnce();
});

test("passes on the saved reply with the model that wrote it", async () => {
  const saved = { message_id: "reply-1", status: "completed" as const, citations: [], has_quiz: true };
  vi.mocked(streamReply).mockImplementation(async ({ onEvent }) => onEvent({ event: "done", data: saved }));
  const onReplySaved = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useChatStream("conversation-1", { onReplySaved }), { wrapper });

  await act(() => result.current.send(input));

  expect(onReplySaved).toHaveBeenCalledExactlyOnceWith(saved, "qwen3:4b");
});
