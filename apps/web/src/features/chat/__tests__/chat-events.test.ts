import { parseServerSentEvents } from "../utils/chat-events";

test("parses complete events and keeps the unfinished part", () => {
  const text = 'event: delta\ndata: {"text": "Hel"}\n\nevent: delta\ndata: {"text": "lo"}\n\nevent: do';

  const { events, rest } = parseServerSentEvents(text);

  expect(events).toEqual([
    { event: "delta", data: { text: "Hel" } },
    { event: "delta", data: { text: "lo" } },
  ]);
  expect(rest).toBe("event: do");
});
