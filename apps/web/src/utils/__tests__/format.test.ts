import { formatRelativeTime } from "../format";

const now = new Date("2026-12-07T12:00:00Z");

test("says just now for the last minute", () => {
  expect(formatRelativeTime("2026-12-07T11:59:30Z", now)).toBe("just now");
});

test("uses the largest whole unit", () => {
  expect(formatRelativeTime("2026-12-07T11:55:00Z", now)).toBe("5 min. ago");
  expect(formatRelativeTime("2026-12-07T09:00:00Z", now)).toBe("3 hr. ago");
  expect(formatRelativeTime("2026-12-06T12:00:00Z", now)).toBe("yesterday");
  expect(formatRelativeTime("2026-11-23T12:00:00Z", now)).toBe("2 wk. ago");
  expect(formatRelativeTime("2026-09-01T12:00:00Z", now)).toBe("3 mo. ago");
});
