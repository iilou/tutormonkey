# Parsers return pages of blocks, and evals score pages

A parser returns a list of pages, each a list of text, table and figure blocks, and everything after that (chunking, figure descriptions, embedding, saving) is shared. No library's types leave its parser file, so trying or dropping a library means one file. Because each parser cuts text differently, the eval marks which pages answer a question, not which chunks: chunk labels would break with every new parser. The cost is that a right page found through the wrong part of it still counts, so answer correctness is read next to it.

## Considered Options

- **Adopting one library's document model end to end** (for example Docling's): less code at first, but swapping parsers would then mean rewriting chunking and saving.
- **Chunk-level labels:** more precise, but only valid for the parser they were made with.
