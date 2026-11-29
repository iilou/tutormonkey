const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const dateTimeFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
const sizeFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

export function formatDate(value: string) {
  return dateFormat.format(new Date(value));
}

export function formatDateTime(value: string) {
  return dateTimeFormat.format(new Date(value));
}

export function formatFileSize(bytes: number) {
  if (bytes >= 1024 ** 2) {
    return `${sizeFormat.format(bytes / 1024 ** 2)} MB`;
  }
  if (bytes >= 1024) {
    return `${sizeFormat.format(bytes / 1024)} KB`;
  }
  return `${sizeFormat.format(bytes)} B`;
}
