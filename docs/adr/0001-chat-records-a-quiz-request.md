# Chat records a quiz request and the quiz API fulfils it

A quiz belongs to a chat reply, but chat and quizzes are separate slices that never import each other, and the first question takes several seconds to write. Chat saves the reply with a quiz request on the message, and the browser then asks the quiz API to create the quiz for that message. A failed or interrupted question never costs the reader their reply, and the quiz can still be created after a reload.

## Considered Options

- **A layer above both slices writes the first question inside the reply's stream.** One request, but the reply stays unfinished for longer, and Stop or a closed tab loses the question.
- **The browser spots "quiz me" and calls the quiz API instead of chat.** We did this in v1 and dropped it: the request was never saved as a message, chat couldn't see the quiz, and only one phrasing worked.

## Consequences

A reply can have a quiz request and no quiz yet. The page shows that state and never creates the quiz just because an old conversation was opened, since that would spend credit.
