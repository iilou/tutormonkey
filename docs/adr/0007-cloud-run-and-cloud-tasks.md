# Cloud Run and Cloud Tasks replace Railway, SQS and Lambda

The API and a separate, private indexer run as Cloud Run services that are billed only while handling a request, with Cloud Tasks calling the indexer and Postgres still holding each document's status. This gives the indexer the memory and time the parser needs, at close to nothing while there are no users, with one provider instead of two and fewer parts. The price is Cloud Tasks' 30-minute limit per document, a slow first request after a quiet period, and no sweeper: a lost call is recovered by the student pressing retry.

## Considered Options

- **Staying on Lambda:** it could be raised to 10 GB and 15 minutes, so it would work, but keeps two providers and the dead-letter and sweeper functions.
- **Cloud Run Jobs:** no 30-minute limit, but reports of 90 seconds or more to start.
- **Cloudflare:** Workers have 128 MB of memory, and Containers need the $5 plan.
- **Everything on Railway:** charged for as long as it's in use, with no free monthly amount beyond the plan's $5.
