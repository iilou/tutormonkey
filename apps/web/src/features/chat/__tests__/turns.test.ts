import { findPinnedTurnId } from "../utils/pinned-turn";
import { canRetryTurn, groupTurns } from "../utils/turns";
import { makeQuestion, makeReply } from "./messages";

test("groups each question with the replies after it", () => {
  const turns = groupTurns([makeReply("0"), makeQuestion("1"), makeReply("2"), makeQuestion("3")]);

  const summary = turns.map(({ id, question, replies }) => [id, question?.id, replies.map((reply) => reply.id)]);
  expect(summary).toEqual([
    ["0", undefined, ["0"]],
    ["1", "1", ["2"]],
    ["3", "3", []],
  ]);
});

test("a turn can't be retried without its question, with a quiz or with two replies", () => {
  const canRetry = (...messages: Parameters<typeof groupTurns>[0]) => canRetryTurn(groupTurns(messages)[0]);

  expect(canRetry(makeQuestion("1"))).toBe(true);
  expect(canRetry(makeQuestion("1"), makeReply("2"))).toBe(true);
  expect(canRetry(makeReply("2"))).toBe(false);
  expect(canRetry(makeQuestion("1"), makeReply("2", { has_quiz: true }))).toBe(false);
  expect(canRetry(makeQuestion("1"), makeReply("2"), makeReply("3"))).toBe(false);
});

describe("the pinned question", () => {
  const boxes = [
    { id: "first", questionBottom: -500, bottom: -100 },
    { id: "second", questionBottom: -60, bottom: 400 },
    { id: "third", questionBottom: 450, bottom: 900 },
  ];

  test("is the one whose reply is at the top of the view", () => {
    expect(findPinnedTurnId(boxes, 0)).toBe("second");
  });

  test("is hidden while the question itself is in view", () => {
    expect(findPinnedTurnId(boxes, -70)).toBeNull();
  });

  test("lets go of a turn once only a sliver of its reply is left", () => {
    expect(findPinnedTurnId(boxes, 380)).toBeNull();
  });
});
