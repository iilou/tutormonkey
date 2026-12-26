import Link from "next/link";

import { ThemeToggle } from "@/components/layouts/theme-toggle";
import { paths } from "@/config/paths";

const linkStyles = "transition-colors duration-150 ease-out hover:text-fg";

export function SiteFooter({ isSignedIn }: { isSignedIn: boolean }) {
  return (
    <footer className="flex items-center justify-between gap-4 border-t border-line pt-6">
      <span className="max-sm:hidden">TutorMonkey</span>
      <nav aria-label="Footer" className="flex items-center gap-6">
        <Link href={paths.library.getHref()} prefetch={false} className={linkStyles}>
          Library
        </Link>
        <Link href={paths.courses.getHref()} prefetch={false} className={linkStyles}>
          Courses
        </Link>
        {!isSignedIn && (
          <Link href={paths.signIn.getHref()} prefetch={false} className={linkStyles}>
            Sign in
          </Link>
        )}
      </nav>
      {!isSignedIn && <ThemeToggle />}
    </footer>
  );
}
