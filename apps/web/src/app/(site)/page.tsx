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
    <section className="flex max-w-3xl flex-col items-start gap-6 pt-8 lg:pt-16">
      <h1 className="text-4xl leading-none font-bold tracking-[-0.05em] text-fg lg:text-5xl">
        Read your course files. Ask them anything.
      </h1>
      <p className="max-w-[40ch] text-base text-fg-secondary">
        TutorMonkey keeps your PDFs and slides in one private library, and answers with the page it found.
      </p>
      <ButtonLink href={href} prefetch={false} variant="primary" size="xl" className="mt-2">
        {label}
      </ButtonLink>
    </section>
  );
}
