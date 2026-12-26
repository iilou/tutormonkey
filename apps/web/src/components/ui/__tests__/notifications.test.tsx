import { act, fireEvent, render, screen } from "@testing-library/react";

import { notifyError } from "@/lib/notifications";

import { MAX_VISIBLE_NOTIFICATIONS, NOTIFICATION_MS, Notifications } from "../notifications";

beforeEach(() => {
  vi.useFakeTimers();
  render(<Notifications />);
});
afterEach(() => vi.useRealTimers());

function notify(...messages: string[]) {
  act(() => messages.forEach(notifyError));
}

function wait(milliseconds: number) {
  act(() => vi.advanceTimersByTime(milliseconds));
}

function shownMessages() {
  return screen.queryAllByRole("alert").map((alert) => alert.textContent);
}

test("an error shows for eight seconds", () => {
  notify("The model took too long to respond.");

  wait(NOTIFICATION_MS - 1);
  expect(shownMessages()).toEqual(["The model took too long to respond."]);

  wait(1);
  expect(shownMessages()).toEqual([]);
});

test("a repeated error replaces the old one and restarts its time", () => {
  notify("Can't reach the server.");
  wait(NOTIFICATION_MS - 1);

  notify("Can't reach the server.");
  expect(shownMessages()).toEqual(["Can't reach the server."]);

  wait(NOTIFICATION_MS - 1);
  expect(shownMessages()).toEqual(["Can't reach the server."]);
});

test("errors past the limit wait for a free place, so none is lost", () => {
  const messages = Array.from({ length: MAX_VISIBLE_NOTIFICATIONS + 1 }, (_, index) => `File ${index + 1} failed.`);
  notify(...messages);
  expect(shownMessages()).toEqual(messages.slice(0, MAX_VISIBLE_NOTIFICATIONS));

  fireEvent.click(screen.getAllByRole("button", { name: "Dismiss" })[0]);
  expect(shownMessages()).toEqual(messages.slice(1));

  wait(NOTIFICATION_MS);
  expect(shownMessages()).toEqual([]);
});

test.each([
  ["hovered", fireEvent.pointerEnter, fireEvent.pointerLeave],
  ["focused", fireEvent.focus, fireEvent.blur],
])("an error stays while it is %s", (_, start, stop) => {
  notify("Annotation not found.");
  start(screen.getByRole("alert"));

  wait(NOTIFICATION_MS * 2);
  expect(shownMessages()).toEqual(["Annotation not found."]);

  stop(screen.getByRole("alert"));
  wait(NOTIFICATION_MS);
  expect(shownMessages()).toEqual([]);
});
