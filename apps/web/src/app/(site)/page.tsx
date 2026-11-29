import Link from "next/link";

import { paths } from "@/config/paths";
import { getSignedInUserId } from "@/lib/auth";

export default async function HomePage() {
  const isSignedIn = (await getSignedInUserId()) !== null;

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">TutorMonkey</h1>
      <Link
        href={isSignedIn ? paths.library.getHref() : paths.signIn.getHref()}
        prefetch={false}
        className="button button-primary"
      >
        {isSignedIn ? "Open your library" : "Sign in"}
      </Link>
    </div>
  );
}
