import { SiteLayout } from "@/components/layouts/site-layout";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { paths } from "@/config/paths";

export default function NotFound() {
  return (
    <SiteLayout>
      <EmptyState title="Page not found" message="The link may be wrong, or the page may have moved." headingLevel="h1">
        <ButtonLink href={paths.home.getHref()} variant="primary">
          Back to home
        </ButtonLink>
      </EmptyState>
    </SiteLayout>
  );
}
