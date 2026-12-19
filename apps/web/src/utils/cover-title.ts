const EXTENSION = /\.([a-z0-9]{2,5})$/i;
const HAS_LETTER = /[a-z]/i;

export function coverTitle(displayName: string) {
  const withoutExtension = stripExtension(displayName);
  const spaced = withoutExtension.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (spaced === "") {
    return displayName;
  }
  return spaced;
}

function stripExtension(name: string) {
  const match = EXTENSION.exec(name);
  if (!match) {
    return name;
  }
  const extension = match[1];
  const stem = name.slice(0, match.index);
  const isRealExtension = stem !== "" && HAS_LETTER.test(extension);
  if (!isRealExtension) {
    return name;
  }
  return stem;
}
