import { requireSignedIn } from "@/lib/auth";
import { locationLabel, parseConversationId, parseOpensChat, parseSourceLocation } from "@/utils/locations";

import { ReaderWorkspace } from "./_components/reader-workspace";

export default async function DocumentPage({ params, searchParams }: PageProps<"/documents/[documentId]">) {
  await requireSignedIn();
  const { documentId } = await params;
  const query = await searchParams;
  const source = parseSourceLocation(query);
  const conversationId = parseConversationId(query);
  const opensChat = parseOpensChat(query);

  const keyParts = [documentId];
  if (source) {
    keyParts.push(locationLabel(source));
  }
  if (conversationId) {
    keyParts.push(conversationId);
  }
  if (opensChat) {
    keyParts.push("chat");
  }

  return (
    <ReaderWorkspace
      key={keyParts.join(":")}
      documentId={documentId}
      initialLocation={source}
      initialConversationId={conversationId}
      opensChat={opensChat}
    />
  );
}
