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
    <section className="flex max-w-4xl flex-col items-start gap-6 pt-8 lg:pt-16">
      <h1 className="headline-fill text-[2.75rem] md:text-[4rem] lg:text-[5rem]">
        Everything you study from, in one place.
      </h1>
      <p className="max-w-[40ch] text-sm text-fg-secondary">
        Read your PDFs and slides, ask about the page that lost you, then take a quiz on it. Flashcards are on the way.
      </p>
      <ButtonLink href={href} prefetch={false} variant="primary" size="xl" className="mt-2">
        {label}
      </ButtonLink>
    </section>
  );
}
