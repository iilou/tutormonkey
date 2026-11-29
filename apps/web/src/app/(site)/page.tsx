import { ButtonLink } from "@/components/ui/button";
import { paths } from "@/config/paths";
import { getSignedInUserId } from "@/lib/auth";

export default async function HomePage() {
  const isSignedIn = (await getSignedInUserId()) !== null;
  let href = paths.signIn.getHref();
  let label = "Sign in";
  if (isSignedIn) {
    href = paths.library.getHref();
    label = "Open your library";
  }

  return (
    <div className="flex max-w-xl flex-col items-start gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl tracking-[-0.02em]">TutorMonkey</h1>
        <p className="text-fg-secondary">A private document reader with AI chat over the open document and your whole library.</p>
      </div>
      <ButtonLink href={href} prefetch={false} variant="primary">
        {label}
      </ButtonLink>
    </div>
  );
}
