import { showCitationMarkers } from "@/utils/citations";

export function MessageContent({ content }: { content: string }) {
  return (
    <p className="font-serif text-[0.9375rem] leading-relaxed wrap-anywhere whitespace-pre-wrap">
      {showCitationMarkers(content)}
    </p>
  );
}
