export type Light = "dawn" | "day" | "dusk" | "night";

export function lightAt(hour: number): Light {
  if (hour < 5 || hour >= 20) {
    return "night";
  }
  if (hour < 9) {
    return "dawn";
  }
  if (hour < 17) {
    return "day";
  }
  return "dusk";
}
