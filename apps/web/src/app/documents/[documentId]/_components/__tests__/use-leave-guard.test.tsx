import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { LeaveModal } from "../leave-modal";
import { useLeaveGuard } from "../use-leave-guard";

const router = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));

const otherDocument = "/documents/doc-2?page=3";
const goNext = vi.fn();

class FakeNavigation extends EventTarget {
  traverseTo = vi.fn();
}

let navigation: FakeNavigation;

function Page() {
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const guard = useLeaveGuard(hasUnsaved);
  return (
    <>
      <button onClick={() => setHasUnsaved(true)}>Write</button>
      <button onClick={() => guard.leaveOrAsk(goNext)}>Next document</button>
      <a href={otherDocument} onClick={(event) => event.preventDefault()}>
        Other
      </a>
      <LeaveModal isOpen={guard.isAsking} onStay={guard.stay} onLeave={guard.leave} />
    </>
  );
}

beforeEach(() => {
  navigation = new FakeNavigation();
  vi.stubGlobal("navigation", navigation);
  router.push.mockReset();
  goNext.mockReset();
  render(<Page />);
});

afterEach(() => vi.unstubAllGlobals());

function write() {
  return userEvent.click(screen.getByRole("button", { name: "Write" }));
}

function goBack() {
  const event = Object.assign(new Event("navigate", { cancelable: true }), {
    navigationType: "traverse",
    destination: { key: "previous" },
  });
  fireEvent(navigation as unknown as Window, event);
  return event;
}

test("nothing is held without unsaved text", async () => {
  await userEvent.click(screen.getByRole("button", { name: "Next document" }));

  expect(goNext).toHaveBeenCalledOnce();
  expect(goBack().defaultPrevented).toBe(false);
  expect(fireEvent(window, new Event("beforeunload", { cancelable: true }))).toBe(true);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("a link asks first, then opens on discard", async () => {
  await write();
  await userEvent.click(screen.getByRole("link", { name: "Other" }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(router.push).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole("button", { name: "Discard" }));

  expect(router.push).toHaveBeenCalledWith(otherDocument);
});

test("staying keeps the guard on", async () => {
  await write();
  await userEvent.click(screen.getByRole("button", { name: "Next document" }));
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(goNext).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole("button", { name: "Next document" }));

  expect(screen.getByRole("dialog")).toBeInTheDocument();
});

test("the back button asks first, then goes back on discard", async () => {
  await write();
  expect(goBack().defaultPrevented).toBe(true);

  await userEvent.click(await screen.findByRole("button", { name: "Discard" }));

  expect(navigation.traverseTo).toHaveBeenCalledWith("previous");
});

test("closing the tab warns", async () => {
  await write();

  expect(fireEvent(window, new Event("beforeunload", { cancelable: true }))).toBe(false);
});
