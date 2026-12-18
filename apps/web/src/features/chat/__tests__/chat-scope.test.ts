import { toChatScope } from "../utils/chat-scope";

const courses = [{ id: "c1", name: "MAT2141" }];

test("sends global, document and none as plain scopes", () => {
  expect(toChatScope("global", courses)).toEqual({ scope: "global" });
  expect(toChatScope("self", courses)).toEqual({ scope: "document" });
  expect(toChatScope("none", courses)).toEqual({ scope: "none" });
});

test("sends a course scope with its course id", () => {
  expect(toChatScope("course:c1", courses)).toEqual({ scope: "course", course_id: "c1" });
});

test("falls back to global for a course this document is not in", () => {
  expect(toChatScope("course:gone", courses)).toEqual({ scope: "global" });
});

test("falls back to global for an unknown scope", () => {
  expect(toChatScope("everything", courses)).toEqual({ scope: "global" });
});
