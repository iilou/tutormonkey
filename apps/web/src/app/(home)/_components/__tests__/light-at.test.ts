import { lightAt } from "../light-at";

test.each([
  [0, "night"],
  [4, "night"],
  [5, "dawn"],
  [8, "dawn"],
  [9, "day"],
  [16, "day"],
  [17, "dusk"],
  [19, "dusk"],
  [20, "night"],
  [23, "night"],
])("at hour %i the light is %s", (hour, light) => {
  expect(lightAt(hour)).toBe(light);
});
