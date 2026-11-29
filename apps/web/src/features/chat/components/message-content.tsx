import { showCitationMarkers } from "@/utils/citations";

export function MessageContent({ content }: { content: string }) {
  return (
    <p className="max-w-[65ch] text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap text-fg">
      {showCitationMarkers(content)}
    </p>
  );
}
