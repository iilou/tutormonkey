import { ButtonLink } from "@/components/ui/button";
import { paths } from "@/config/paths";
import { getSignedInUserId } from "@/lib/auth";

import { CoursesSection } from "./_components/courses-section";
import { LectureDemo } from "./_components/lecture-demo";
import { QuizSection } from "./_components/quiz-section";
import { SiteFooter } from "./_components/site-footer";

export default async function HomePage() {
  const isSignedIn = (await getSignedInUserId()) !== null;
  let href = paths.signUp.getHref();
  let label = "Create account";
  if (isSignedIn) {
    href = paths.library.getHref();
    label = "Open your library";
  }

  return (
    <div className="flex flex-col gap-24 lg:gap-40">
      <LectureDemo>
        <h1 className="headline text-[2.5rem] text-balance lg:text-[3rem]">The AI reader for your lectures</h1>
        <p className="mt-5 text-base leading-relaxed text-fg-secondary">
          Chat and quizzes on your own PDFs and PowerPoints. Answers link to the page.
        </p>
        <ButtonLink href={href} prefetch={false} variant="primary" size="xl" className="mt-7">
          {label}
        </ButtonLink>
      </LectureDemo>
      <QuizSection />
      <CoursesSection />
      <SiteFooter isSignedIn={isSignedIn} />
    </div>
  );
}
