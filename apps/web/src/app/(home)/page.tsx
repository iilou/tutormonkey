import { Wordmark } from "@/components/layouts/wordmark";
import { ButtonLink } from "@/components/ui/button";
import { paths } from "@/config/paths";
import { AuthDivider } from "@/features/auth/components/auth-divider";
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
      className="relative isolate flex min-h-svh flex-col overflow-clip min-[861px]:grid min-[861px]:grid-cols-[minmax(27.5rem,41fr)_59fr]"
    >
      <div className="relative z-2 flex flex-col items-start gap-13 px-5 pt-5.5 pb-9 min-[861px]:gap-8 min-[861px]:px-[clamp(1.75rem,4.4vw,4.75rem)] min-[861px]:py-8">
        <Wordmark size="lg" />
        <div className="flex w-full flex-col gap-7.5 min-[861px]:my-auto min-[861px]:gap-11">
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
                <ButtonLink
                  href={paths.signUp.getHref()}
                  prefetch={false}
                  variant="primary"
                  size="2xl"
                  className="max-w-[25rem] min-[861px]:hidden"
                >
                  Create account
                </ButtonLink>
                <div className="flex flex-col gap-5 max-[861px]:hidden">
                  <GoogleSignInButton variant="primary" size="2xl" />
                  <AuthDivider />
                  <StartSignUpForm />
                </div>
              </>
            )}
          </div>
        </div>
        {!isSignedIn && (
          <ButtonLink
            href={paths.signIn.getHref()}
            prefetch={false}
            variant="link"
            className="text-md text-fg max-[861px]:absolute max-[861px]:top-4 max-[861px]:right-5 max-[861px]:h-11 max-[861px]:font-medium max-[861px]:no-underline"
          >
            Sign in
          </ButtonLink>
        )}
      </div>
      <LectureScene />
    </main>
  );
}
