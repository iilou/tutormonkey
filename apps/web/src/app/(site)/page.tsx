import { Badge } from "@/components/ui/badge";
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
      <Badge>Private library · answers cite the page</Badge>
      <h1 className="headline-fill text-[2.75rem] md:text-[4rem] lg:text-[5rem]">
        Read your course files. Ask them anything.
      </h1>
      <p className="max-w-[40ch] text-sm text-fg-secondary">
        TutorMonkey keeps your PDFs and slides in one private library, and answers with the page it found.
      </p>
      <ButtonLink href={href} prefetch={false} variant="primary" size="xl" className="mt-2">
        {label}
      </ButtonLink>
    </section>
  );
}
