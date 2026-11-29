import { requireSignedIn } from "@/lib/auth";
import { locationLabel, parseSourceLocation } from "@/utils/locations";

import { ReaderWorkspace } from "./_components/reader-workspace";

export default async function DocumentPage({ params, searchParams }: PageProps<"/documents/[documentId]">) {
  await requireSignedIn();
  const { documentId } = await params;
  const source = parseSourceLocation(await searchParams);
  const workspaceKey = source ? `${documentId}:${locationLabel(source)}` : documentId;

  return <ReaderWorkspace key={workspaceKey} documentId={documentId} initialLocation={source} />;
}
