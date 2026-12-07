const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const dateTimeFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
const relativeTimeFormat = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" });

const MINUTE_MS = 60_000;
const timeSteps: { unit: Intl.RelativeTimeFormatUnit; size: number; limit: number }[] = [
  { unit: "minute", size: MINUTE_MS, limit: 60 },
  { unit: "hour", size: 60 * MINUTE_MS, limit: 24 },
  { unit: "day", size: 24 * 60 * MINUTE_MS, limit: 7 },
  { unit: "week", size: 7 * 24 * 60 * MINUTE_MS, limit: 5 },
  { unit: "month", size: 30 * 24 * 60 * MINUTE_MS, limit: 12 },
  { unit: "year", size: 365 * 24 * 60 * MINUTE_MS, limit: Infinity },
];

export function formatDate(value: string) {
  return dateFormat.format(new Date(value));
}

export function formatDateTime(value: string) {
  return dateTimeFormat.format(new Date(value));
}

export function formatRelativeTime(value: string, now: Date = new Date()) {
  const elapsedMs = now.getTime() - new Date(value).getTime();
  const isUnderAMinute = elapsedMs < MINUTE_MS;
  if (isUnderAMinute) {
    return "just now";
  }
  for (const step of timeSteps) {
    const amount = Math.floor(elapsedMs / step.size);
    if (amount < step.limit) {
      return relativeTimeFormat.format(-amount, step.unit);
    }
  }
  return formatDate(value);
}
