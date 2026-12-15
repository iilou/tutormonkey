import { isTypingTarget, plainKey } from "../hotkeys";

function element(html: string, selector: string) {
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.append(container);
  return container.querySelector(selector)!;
}

afterEach(() => {
  document.body.innerHTML = "";
});

test.each([
  ["<input />", "input"],
  ["<textarea></textarea>", "textarea"],
  ["<select></select>", "select"],
  ['<div contenteditable="true"></div>', "div"],
  ['<div role="menu"><button>Item</button></div>', "button"],
])("%s is a typing target", (html, selector) => {
  expect(isTypingTarget(element(html, selector))).toBe(true);
});

test("a plain element or nothing is not a typing target", () => {
  expect(isTypingTarget(element("<div tabindex='0'></div>", "div"))).toBe(false);
  expect(isTypingTarget(null)).toBe(false);
});

function keydown(key: string, options: KeyboardEventInit = {}, target: Element = document.body) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, ...options });
  Object.defineProperty(event, "target", { value: target });
  return event;
}

test("a plain key comes back lowercased, with or without shift", () => {
  expect(plainKey(keydown("u"))).toBe("u");
  expect(plainKey(keydown("U", { shiftKey: true }))).toBe("u");
});

test.each([{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }])(
  "a key with %o is not a plain key",
  (options) => {
    expect(plainKey(keydown("u", options))).toBeNull();
  },
);

test("a key typed into a field is not a plain key", () => {
  expect(plainKey(keydown("u", {}, element("<input />", "input")))).toBeNull();
});
