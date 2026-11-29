const CITATION_MARKER = /\[\[(S\d+)\]\]/g;

export function showCitationMarkers(content: string) {
  return content.replace(CITATION_MARKER, "[$1]");
}
