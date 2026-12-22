import { requireSignedIn } from "@/lib/auth";
import { locationLabel, parseChatCourseId, parseConversationId, parseSourceLocation } from "@/utils/locations";

import { ReaderWorkspace } from "./_components/reader-workspace";

export default async function DocumentPage({ params, searchParams }: PageProps<"/documents/[documentId]">) {
  await requireSignedIn();
  const { documentId } = await params;
  const query = await searchParams;
  const source = parseSourceLocation(query);
  const conversationId = parseConversationId(query);
  const chatCourseId = parseChatCourseId(query);

  const keyParts = [documentId];
  if (source) {
    keyParts.push(locationLabel(source));
  }
  if (conversationId) {
    keyParts.push(conversationId);
  }
  if (chatCourseId) {
    keyParts.push(chatCourseId);
  }

  return (
    <ReaderWorkspace
      key={keyParts.join(":")}
      documentId={documentId}
      initialLocation={source}
      initialConversationId={conversationId}
      initialChatCourseId={chatCourseId}
    />
  );
}
