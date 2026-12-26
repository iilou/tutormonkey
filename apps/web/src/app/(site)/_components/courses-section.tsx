import { SampleCover } from "./sample-cover";
import { sampleDrawings } from "./sample-drawings";
import { SectionTitle } from "./section-title";

const documents = [
  { title: "Action potentials", source: "Lecture 6", fileType: "pdf", drawing: sampleDrawings.spike },
  { title: "Cell structure", source: "Lecture 2", fileType: "slides", drawing: sampleDrawings.cell },
  { title: "Synapses", source: "Lecture 7", fileType: "slides", drawing: sampleDrawings.network },
  { title: "Amino acids", source: "Chapter 3", fileType: "pdf", drawing: sampleDrawings.molecule },
  { title: "Enzyme activity", source: "Lab 4", fileType: "pdf", drawing: sampleDrawings.bars },
  { title: "Normal distribution", source: "Statistics recap", fileType: "pdf", drawing: sampleDrawings.bell },
] as const;

export function CoursesSection() {
  return (
    <section className="flex flex-col gap-10">
      <SectionTitle title="Courses" detail="Ask about one file or all of them." />
      <div className="flex flex-col gap-4">
        <p className="flex items-baseline gap-2.5 text-sm font-medium text-fg">
          BIOL 201
          <span className="font-mono text-2xs font-normal text-fg-muted">{documents.length}</span>
        </p>
        <ul
          role="list"
          aria-label="Sample course files"
          className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-6"
        >
          {documents.map((document) => (
            <SampleCover key={document.title} {...document} />
          ))}
        </ul>
      </div>
    </section>
  );
}
