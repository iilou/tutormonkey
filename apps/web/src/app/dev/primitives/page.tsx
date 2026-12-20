import { notFound } from "next/navigation";

import { ChromeGallery } from "./_components/chrome-gallery";
import { InteractiveGallery } from "./_components/interactive-gallery";
import { StaticGallery } from "./_components/static-gallery";

export default function PrimitivesPage() {
  const isProduction = process.env.NODE_ENV === "production";
  if (isProduction) {
    notFound();
  }

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-12 px-6 py-12">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-fg-muted">dev / primitives</p>
        <h1 className="text-2xl font-medium tracking-[-0.02em]">Primitives</h1>
      </header>
      <StaticGallery />
      <InteractiveGallery />
      <ChromeGallery />
    </main>
  );
}
