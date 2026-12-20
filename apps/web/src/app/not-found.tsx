import { SiteLayout } from "@/components/layouts/site-layout";
import { Badge } from "@/components/ui/badge";

export default function NotFound() {
  return (
    <SiteLayout>
      <div className="flex flex-col items-start gap-4">
        <Badge>404</Badge>
        <h1 className="page-title">Page not found</h1>
      </div>
    </SiteLayout>
  );
}
