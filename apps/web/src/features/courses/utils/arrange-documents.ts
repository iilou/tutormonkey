export function arrangeDocuments<Item extends { id: string }>(documents: Item[], orderedIds: string[]): Item[] {
  const byId = new Map(documents.map((document) => [document.id, document]));
  const listed = orderedIds.flatMap((documentId) => byId.get(documentId) ?? []);
  const listedIds = new Set(orderedIds);
  const unlisted = documents.filter((document) => !listedIds.has(document.id));
  return [...listed, ...unlisted];
}
