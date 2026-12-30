import { ArrowLeft, Bookmark, Copy, FileText, MessageSquare, PanelRight, Plus, Search, Send, Trash2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input, Label, Textarea } from "@/components/ui/input";
import { TextLink } from "@/components/ui/text-link";

import { GallerySection } from "./gallery-section";

const variants = ["primary", "secondary", "ghost", "raised", "selected", "link"] as const;
const sizes = ["sm", "md", "lg", "xl", "2xl"] as const;
const icons = [ArrowLeft, Bookmark, Copy, FileText, MessageSquare, PanelRight, Plus, Search, Send, Trash2];

export function StaticGallery() {
  return (
    <>
      <GallerySection number="01" title="Buttons">
        <div className="flex flex-col gap-4">
          {variants.map((variant) => (
            <div key={variant} className="flex flex-wrap items-center gap-3">
              <span className="w-20 text-xs text-fg-muted">{variant}</span>
              {sizes.map((size) => (
                <Button key={size} variant={variant} size={size}>
                  <PanelRight />
                  Button
                </Button>
              ))}
              <Button variant={variant} hint="G">
                Get started
              </Button>
              <Button variant={variant} disabled>
                Disabled
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <span className="w-20 text-xs text-fg-muted">icon</span>
            {sizes.map((size) => (
              <IconButton key={size} label={`Close ${size}`} size={size}>
                <PanelRight />
              </IconButton>
            ))}
            <IconButton label="Add" variant="secondary">
              <Plus />
            </IconButton>
            <ButtonLink href="/library" variant="ghost">
              <ArrowLeft />
              Library
            </ButtonLink>
          </div>
        </div>
      </GallerySection>

      <GallerySection number="02" title="Inputs">
        <div className="grid max-w-3xl gap-6 sm:grid-cols-2">
          <FormField id="gallery-name" label="Name" placeholder="Course name" hint="Shown on the course card." />
          <FormField id="gallery-error" label="Name" error="Enter a name." />
          <FormField id="gallery-disabled" label="Disabled" placeholder="Not available" disabled />
          <FormField id="gallery-read-only" label="Read only" value="ada@example.com" readOnly />
          <Input variant="bare" placeholder="Bare, for toolbars" aria-label="Bare" />
          <p>
            Text with <TextLink href="/library">a link</TextLink> in it.
          </p>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="gallery-notes">Notes</Label>
            <Textarea id="gallery-notes" placeholder="Ask about this document" />
          </div>
        </div>
      </GallerySection>

      <GallerySection number="03" title="Alerts">
        <div className="flex max-w-3xl flex-col gap-3">
          <Alert>
            <AlertDescription>Indexing finishes in the background.</AlertDescription>
          </Alert>
          <Alert variant="success">
            <AlertDescription>Index ready.</AlertDescription>
          </Alert>
          <Alert variant="destructive">
            <AlertDescription>Upload failed. The file is larger than 50 MB.</AlertDescription>
          </Alert>
        </div>
      </GallerySection>

      <GallerySection number="04" title="Icons and hints">
        <div className="flex flex-wrap items-center gap-4 text-fg-muted">
          {icons.map((IconComponent, index) => (
            <IconComponent key={index} className="size-4" />
          ))}
          {icons.slice(0, 4).map((IconComponent, index) => (
            <IconComponent key={`large-${index}`} className="size-5 text-fg" />
          ))}
          <kbd className="inline-flex size-4 items-center justify-center rounded-chip bg-surface-subtle text-2xs">
            K
          </kbd>
        </div>
      </GallerySection>
    </>
  );
}
