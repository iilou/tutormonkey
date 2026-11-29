import { SiteLayout } from "@/components/layouts/site-layout";

export default function NotFound() {
  return (
    <SiteLayout>
      <div className="flex flex-col gap-2">
        <p className="font-mono text-xs text-fg-muted">404</p>
        <h1 className="text-2xl tracking-[-0.02em]">Page not found</h1>
      </div>
    </SiteLayout>
  );
}
