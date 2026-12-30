import { Wordmark } from "@/components/layouts/wordmark";
import { ButtonLink } from "@/components/ui/button";
import { TextLink } from "@/components/ui/text-link";
import { paths } from "@/config/paths";
import { GoogleSignInButton } from "@/features/auth/components/google-sign-in-button";
import { StartSignUpForm } from "@/features/auth/components/start-sign-up-form";
import { getSignedInUserId } from "@/lib/auth";

import { LectureScene } from "./_components/lecture-scene";

export default async function HomePage() {
  const isSignedIn = (await getSignedInUserId()) !== null;

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="min-h-dvh min-[861px]:grid min-[861px]:grid-cols-[minmax(27.5rem,41fr)_59fr]"
    >
      <div className="flex flex-col items-start gap-11 px-5 pt-5.5 pb-9 min-[861px]:gap-8 min-[861px]:px-[clamp(1.75rem,4.4vw,4.75rem)] min-[861px]:py-8">
        <Wordmark size="lg" />
        <div className="my-auto flex w-full flex-col gap-11">
          <h1 className="headline text-[clamp(3rem,4.7vw,4.9rem)] leading-[1.02] tracking-[-0.035em] text-balance">
            The AI reader for your lectures
          </h1>
          <div className="flex w-full flex-col gap-6.5 min-[861px]:max-w-[25rem]">
            {isSignedIn && (
              <ButtonLink href={paths.library.getHref()} prefetch={false} variant="primary" size="2xl">
                Open your library
              </ButtonLink>
            )}
            {!isSignedIn && (
              <>
                <GoogleSignInButton variant="primary" size="2xl" />
                <StartSignUpForm />
              </>
            )}
          </div>
        </div>
        {!isSignedIn && (
          <p className="text-md">
            <TextLink href={paths.signIn.getHref()} prefetch={false}>
              Sign in
            </TextLink>
          </p>
        )}
      </div>
      <LectureScene />
    </main>
  );
}
