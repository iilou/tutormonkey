# Hosting on Google Cloud

Status: approved on 2026-12-30. Written against `dev` at `55480cd`.
Moves the API from Railway and indexing from AWS to Google Cloud Run. The parser it has to run is pdfium with RapidOCR, chosen in [Evals](../evals.md#parsers). Until 2027-01-01 it was Docling.

## 1. Goal

- Hosting costs close to nothing while there are no users, and never much more than $10 a month.
- Indexing gets the memory and time that the chosen parser needs. Today it has 1.5 GB and 5 minutes.
- One provider and fewer parts than SQS, a dead-letter queue, three Lambdas and Railway.

**Not in this project:** the website, which stays where it is, and Neon, Neon Auth and R2, which don't change.

## 2. The parts

Everything runs in one Google Cloud project, in `us-east4` (Virginia). Ohio is closer to the database, but Google's queue isn't offered there.

| Part | What it is | Size |
| :--- | :--- | :--- |
| API | Public Cloud Run service, today's image | 1 CPU, 1 GB to start. 0 to 1 copies |
| Indexer | Private Cloud Run service, its own image with the parser | 4 CPUs and 4 GB. 0 to 1 copies, one document at a time |
| Queue | Cloud Tasks | One document at a time |

- Both services are billed only while they handle a request.
- Only the queue may call the indexer. Google checks this before a request reaches our code.
- The API stays at one copy, because the rate limits are counted in memory.
- After a quiet period the first request waits for the API to start. This is accepted for now.

## 3. How a document gets indexed

1. The API saves the document as `queued` and adds its id to the queue.
2. The queue calls the indexer, which claims the document in Postgres exactly as today. Postgres still holds the status, so a repeated call does nothing.
3. The indexer parses, embeds and saves it, then answers the queue.

**When something goes wrong**

| Problem | What happens |
| :--- | :--- |
| The API can't reach the queue | The document is marked failed straight away, and the student can retry |
| A temporary error | Back to `queued`. The queue calls again after a minute |
| The indexer crashes, for example out of memory | The document counts as abandoned after 5 minutes, and the next call picks it up |
| Three failed attempts | Marked failed: "Indexing failed repeatedly. Retry indexing." |
| It takes longer than 25 minutes | The indexer stops and marks it failed, with no further attempts. The queue's own limit is 30 |
| A call is lost some other way | After 5 minutes the student can retry, as today |

- While it works, the indexer updates the document's timestamp every minute. Without this, any document that takes over 5 minutes would look abandoned and be started twice.
- The queue allows more calls than three, because a call that finds the document busy isn't a failed attempt.
- A PDF can have at most 250 scanned pages, so that it finishes within 25 minutes. One with more fails with a message that says the limit.
- Local development keeps the worker that reads from Postgres. It gets the same timestamp updates and the same limit of three attempts, which it lacks today: a document that crashes it is retried forever.

## 4. Money

| | Free each month | After that |
| :--- | :--- | :--- |
| Cloud Run | 180,000 CPU-seconds and 360,000 GB-seconds, shared by both services. About 12 hours of indexing at 4 CPUs and 4 GB | About $0.38 per hour at that size |
| Queue | 1 million calls | $0.40 per million |
| Images | 0.5 GB | $0.10 per GB |
| Secrets | 6 | $0.06 each |

- I expect $0 to $1 a month without real users. Prices were read on 2026-12-30.
- Cloud Run gets a monthly spending cap of **$8**, with an email at $4. When it's reached, the API and indexing both stop until the next month, or until you lift it. It can react some minutes late.
- The cap doesn't cover images, secrets or the queue. They should stay under $1, and a separate $10 alert covers the whole project.
- Only the newest three images of each service are kept.

## 5. Deploying

- A merge into `main` deploys the API and the indexer once the checks pass.
- GitHub signs in to Google with short-lived access, so no Google key is stored in GitHub. Only `main` can deploy.
- Migrations stay a manual step before the merge.
- Settings that are secret live in Google's Secret Manager. Each service only gets the ones it uses.
- If a new version doesn't start, the old one keeps serving.

## 6. Order of work

| Step | Who | Result |
| :--- | :--- | :--- |
| 1. Code | Me | The indexer service, the queue call, the timestamp updates, the attempt limit and the 25-minute stop, all tested locally |
| 2. Google account | You, with a guided script | Project, billing card, spending cap, secrets, and GitHub access |
| 3. First deploy | Both | API and indexer running next to the old ones |
| 4. Measure | Me | Start-up times, and the time and memory of a large PDF, a deck and a long scan. Sizes and the scan limit set from these |
| 5. Switch | Both | The website points at the new API |
| 6. Clean up | You, with my list | Railway cancelled, the AWS stack deleted, and the old AWS keys revoked |

- Step 2 is `infra/google/setup.sh`, and the deploy is `.github/workflows/deploy.yml`. It stays off until step 3 sets the GitHub variable `DEPLOY_TO_GOOGLE` to `true`.
- Step 1 is done. It matches what the deploy uses: `apps/api/Dockerfile.indexer`, and the API settings `INDEXING_QUEUE` (the queue's full name), `INDEXER_URL` and `QUEUE_SERVICE_ACCOUNT` (the account the queue calls the indexer as).
- Step 4 is done. On 2027-01-01, with 4 CPUs and 4 GB, a 700-page PDF with stored text took 2 min 8 s, and a 150-page scan 10 min 36 s, or 4.2 s a page. Memory peaked at about 1.1 GB. The first API request after a quiet period took about 10 s.
- Step 5 is done. On 2027-01-01 the website was pointed at the Google API. On the live site, a PDF, a deck and a scan were indexed, the deck and the scan were cited in chat, and a blank PDF failed with its message.
- Before the merge for step 3, turn off automatic deploys on Railway. The new API refuses to start there, because it has no Google queue settings.
- Before step 5, wait until no document is being indexed, so the old and new systems don't both work on one.
- There are no real users, so a short outage during the switch is fine.
- If something fails after step 5, the website is pointed back at Railway. Clean-up waits until the new setup has worked for a few days.

**Removed:** `infra/indexing`, `Dockerfile.lambda`, the Lambda handler, the sweeper, the SQS code and settings, their tests, and the Lambda image build in CI.

**I ask you first before:** touching the hosted database, and every step that changes your Google, Railway or AWS account.

## 7. Tests

No test calls Google.

| Area | What is tested |
| :--- | :--- |
| Queue call | The right document is sent. A failure marks the document failed |
| Indexer | A repeated call does nothing. A busy document is asked for again later. A bad request is dropped |
| Attempts | Three failures end in failed, for both the indexer and the local worker |
| Long documents | The timestamp moves while a document is being worked on, so it's never started twice. The 25-minute stop marks it failed |
| Start-up | The API refuses to start in production without a queue |

After the switch, in the browser: upload a PDF, a deck and a scan, ask about each, and open a citation. The failure path is a file that can't be read.

## 8. Settled along the way

- **Why not Cloud Run Jobs:** several people report that they take 90 seconds or more to start, even for tiny containers. The trade is the 30-minute limit per document, which Jobs don't have.
- **Why not Cloudflare:** its Workers have 128 MB of memory, and its Containers need the $5 plan.
- **Why not stay on Lambda:** it could be raised to 10 GB and 15 minutes, so it would work. It was dropped to have one provider and fewer parts.
- **Why not everything on Railway:** memory and CPU are charged for as long as they're in use, with no free monthly amount beyond the plan's $5.
- **Langfuse traces:** Langfuse sends them in the background, and Cloud Run pauses the CPU between requests. So both services send them before a response ends.
- **No `google-cloud-tasks` package:** adding a document to the queue is one HTTP call, made with `httpx`, which the API already has.
- **No open transaction while parsing:** Neon closes a connection that sits idle in a transaction for 5 minutes, which would have failed every long document.
- **The 25-minute stop ends the whole process:** Python can't stop a thread that is busy parsing. The queue calls once more, finds the document failed, and is done.

Decision: [ADR 0007](../adr/0007-cloud-run-and-cloud-tasks.md). `docs/architecture.md`, `docs/deploy.md` and the README are updated with the code.
