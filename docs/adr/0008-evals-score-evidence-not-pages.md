# Evals score evidence, not pages

The eval marks the quotes and figures that state each fact an answer needs, and looks for them in the retrieved passages. Pages were too coarse: several passages often come from one page, so a page score can't show which held the answer or how well search ranked it. Quotes keep working when a parser cuts text differently, which chunk labels don't. The cost is more labelling, and a word-matching cutoff that has to be right for garbled text too.

## Considered Options

- **Pages:** we did this first, because every parser agrees on them. A right page found through the wrong part of it still counted.
- **Chunk labels:** only valid for the parser they were made with.
- **Relevance grades without facts:** can't tell finding one of two needed facts twice from finding both.
- **Longest unbroken run of the quote:** what the first retrieval eval used. It fails on readable text whose columns are mixed.
- **A model as the matcher:** could find evidence nobody labelled, but costs money on every run and can vary.
