# OCR stays on our machine, but figure crops go to the chat provider

Documents are private, so parsing and OCR run locally and no file is sent to an outside OCR service. Figure descriptions are the exception: the cropped picture and its caption go, once at indexing, to a provider that chat already uses, because local models can't describe diagrams well enough. With no image model available, only captions are used.

## Considered Options

- **A hosted OCR or document service:** likely better results, but whole files would leave to a new party.
- **Describing figures at question time:** no upfront cost, but search couldn't find a figure by what it shows.
- **Captions only:** free and fully local, but questions about something only drawn in a figure would stay unanswerable.
