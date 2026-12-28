import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";

import { dismissNotification, getNotifications } from "@/lib/notifications";

import { server } from "./mocks/server";

if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
    this.querySelector<HTMLElement>("button, input, textarea, select, [tabindex]")?.focus();
  };
  HTMLDialogElement.prototype.close = function close() {
    const wasOpen = this.hasAttribute("open");
    this.removeAttribute("open");
    if (wasOpen) {
      this.dispatchEvent(new Event("close"));
    }
  };
}

if (!HTMLElement.prototype.showPopover) {
  HTMLElement.prototype.showPopover = function showPopover() {
    this.style.display = "block";
  };
  HTMLElement.prototype.hidePopover = function hidePopover() {
    this.style.display = "";
  };
  HTMLElement.prototype.togglePopover = function togglePopover() {
    return true;
  };
}

if (typeof ResizeObserver === "undefined") {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

if (typeof IntersectionObserver === "undefined") {
  window.IntersectionObserver = class implements IntersectionObserver {
    readonly root = null;
    readonly rootMargin = "";
    readonly scrollMargin = "";
    readonly thresholds = [];
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  };
}

vi.mock("@/lib/auth-client", () => ({
  authClient: { signIn: { social: vi.fn() } },
  getAccessToken: async () => "test-token",
}));

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
  getNotifications().forEach(({ id }) => dismissNotification(id));
});
afterAll(() => server.close());
