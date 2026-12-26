export function SectionTitle({ title, detail }: { title: string; detail: string }) {
  return (
    <h2 className="headline text-[2rem] text-balance lg:text-[2.5rem]">
      {title} <span className="block text-fg-muted">{detail}</span>
    </h2>
  );
}
