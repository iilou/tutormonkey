# Parsers return pages of blocks

A parser returns a list of pages, each a list of text, table and figure blocks, and everything after that (chunking, figure descriptions, embedding, saving) is shared. No library's types leave its parser file, so trying or dropping a library means one file. How the eval compares parsers that cut text differently is in [ADR 0008](0008-evals-score-evidence-not-pages.md).

## Considered Options

- **Adopting one library's document model end to end** (for example Docling's): less code at first, but swapping parsers would then mean rewriting chunking and saving.
