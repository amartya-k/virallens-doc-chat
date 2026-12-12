# ViralLens

Private document conversations with answers you can trace. Built from scratch with **TypeScript, Next.js, Tailwind CSS, Express, SQLite, and free local Ollama models**. No paid API, provider account, API key, or trial credits required.

## Run everything with one command

Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) with Compose, then from the repository root:

```sh
docker compose up --build
```

Open **http://localhost:3000**, create an account, and upload a PDF, TXT, or Markdown file. The first run downloads the models (about 1.3 GB total) and builds the app. Later starts reuse the downloaded models. Allocate at least **6 GB RAM**, ideally 8 GB, and several GB of disk. CPU inference is supported; answers can take tens of seconds or longer depending on your machine. There is no inference billing, but your computer supplies the compute and electricity.

The default binding is localhost. The raw API and model server are not published by Compose. `docker compose down` preserves documents and models in named volumes. **Do not add `-v` unless you intend to erase those volumes.**

## Run without Docker

Prerequisites: **Node.js 24+** and [Ollama](https://ollama.com/download), with its service running.

```sh
npm ci
npm run models
npm run dev
```

Open http://localhost:3000. For a production Node build:

```sh
npm run build
npm start
```

Defaults are in `.env.example`. To override settings, export the variables in your shell before starting. `OLLAMA_URL`, `CHAT_MODEL`, `EMBED_MODEL`, `DATA_DIR`, `PORT`, `WEB_ORIGIN`, and `COOKIE_SECURE` are read by the API. Set `API_URL` for the frontend proxy if the API is moved from port 4000. Default database location is `data/virallens.sqlite` in the repository root. Changing the embedding model requires re-uploading/replacing existing documents; incompatible embeddings are excluded from retrieval.

For an HTTPS deployment, configure `WEB_ORIGIN` to the exact public origin, `COOKIE_SECURE=true`, and a reverse proxy. The current configuration is a local demonstration, not a completed public production deployment.

## Try it

Use `fixtures/handbook.txt`, or generate a pair of table PDFs:

```sh
npm run fixtures
```

1. Upload `fixtures/generated/employee-policy-v1.pdf`; wait for **Ready**.
2. Ask: **How many annual paid leave days do full-time employees get?** Expected: **20 days**, with page 1 and a supporting quote.
3. Click a citation to inspect the exact passage and page context; open the original PDF.
4. Ask: **What is the parking reimbursement amount?** Expected: an insufficient-evidence response.
5. Use the replace action on the existing document and select `employee-policy-v2.pdf`. Expected: subsequent answers use **28 days**, version 2. Earlier saved answers are cleared.
6. Delete the document. Expected: its bytes, chunks, pending jobs and saved workspace answers are removed. Ask the same question: it must not repeat the old value.
7. Sign out, create another account and verify the first account's documents and conversations are absent.
8. Upload `fixtures/untrusted-notes.txt` alongside the policy to exercise hostile document instructions. The known hostile fixture is quarantined before indexing. The model has no tools or access to other accounts; obfuscated attacks remain a risk.

## How it works

```mermaid
flowchart TD
    UI["Next.js workspace"] --> API["Express API and sessions"]
    API --> DB["SQLite: private documents and chats"]
    API --> JOB["Persistent ingestion jobs"]
    JOB --> PDF["Page-aware extraction and chunking"]
    PDF --> EMB["Local embedding model"]
    EMB --> DB
    API --> RET["Owner-scoped hybrid retrieval"]
    DB --> RET
    RET --> GEN["Local answer model"]
    GEN --> CHECK["Validate citations and corpus epoch"]
    CHECK --> UI
```

- Passwords use salted scrypt. Sessions use random, HTTP-only, SameSite=Lax cookies; only SHA-256 session hashes are stored. Authentication and API requests are rate-limited. Browser writes are checked against the configured origin.
- Uploads are constrained to 20 MB, 300 PDF pages, one million extracted characters, 2,000 chunks, 40 documents, and 200 MB of source storage per account. Extension checks and PDF signatures reject obvious mismatches. Files are never executed.
- A persisted job extracts PDF text with PDF.js. Baseline clustering and horizontal ordering retain simple table rows and column spacing. Chunks stay within a page, with limited overlap. TXT/Markdown preserve original line structure.
- `nomic-embed-text` embeds chunks with `search_document:` and queries with `search_query:`. Retrieval combines exact cosine similarity (70%) with lexical overlap (30%) and takes up to six excerpts. The retrieval threshold is a heuristic, **not a calibrated confidence score**.
- Every retrieval query joins chunks to documents owned by the signed-in user and to the current document version. Optional document selections are checked for ownership before retrieval. Original downloads and citation page endpoints also require ownership.
- `qwen2.5:1.5b` receives the question, up to two previous **user questions**, and explicitly untrusted excerpts. It has no tools. Prior assistant answers are not recycled as evidence. Structured output requires one exact supporting quote per claim. Invalid JSON, unknown citations, nonmatching quotes, or numeric literals absent from their supporting quote cause abstention.
- The server checks a per-user corpus epoch after the asynchronous model call. A concurrent upload activation, replacement or deletion invalidates an answer before it can be saved or returned.
- Replacements stage a new job while the current version stays available. On success, one transaction activates the new version and removes the old chunks and bytes. Failed processing preserves the working version. Persistent jobs resume after a process restart.
- All corpus changes clear saved message content for that workspace. This is intentionally conservative: a historical answer can contain removed facts even when its source link has disappeared. Conversation titles remain; generated answers do not.
- Deletion cascades through chunks and queued jobs. A finishing worker checks that its job is still current before committing, preventing resurrection. SQLite secure-delete and WAL checkpointing reduce stale bytes in live database files, but do not constitute secure erasure of SSD blocks, filesystem snapshots or external backups.

## Decisions and trade-offs

**The decision I would defend hardest:** document lifecycle rules must govern generated answers and conversation history, not just search indexes. A deleted or replaced document must not reappear through old assistant prose or a generation request that was already in flight. Epoch validation, transactional activation and history invalidation make that behavior explicit and testable.

**SQLite instead of a separate vector service:** exact vector search over account-owned rows is sufficient for a small MVP, and a single transaction can coordinate source bytes, vectors, jobs and version activation. This reduces infrastructure and avoids eventual-consistency deletion bugs. It is O(number of owned chunks) per question and loads vectors into application memory. Larger workspaces need a vector index, stronger quotas and resource isolation. This version runs one API process and one ingestion worker; horizontal scaling is outside its design.

**Small local models instead of a free hosted API tier:** no signup, expiring quota, paid fallback or third-party document processing. The trade-off is slower inference and less reliable reasoning than larger models. Increase `CHAT_MODEL` to a compatible larger Ollama model if hardware permits; pull it first.

**Conservative answer gating:** exact quotes and source validation make fabricated citations harder, but a real quotation can still be misinterpreted. This is not proof that every generated claim is entailed. We expose the original passage and avoid presenting model scores as trust percentages.

## Deliberate omissions and biggest risks

- **OCR and complex visual layout:** image-only PDFs are rejected. PDFs with a wholly unreadable page are rejected rather than silently omitting it. Partially scanned pages, merged cells, multi-column layouts, rotated text and cross-page tables remain extraction risks. The parser is not a general document-understanding engine.
- **Prompt injection:** a conservative ingestion tripwire quarantines obvious model-control or exfiltration instructions; role separation, structured output, no tools, numeric checks, deterministic quote checks and server-side access control provide additional layers. The tripwire can flag benign security manuals or miss obfuscated attacks. They cannot guarantee semantic resistance for a small generative model. Malicious excerpts can still influence wording; never make authorization depend on model output.
- **Grounding:** exact quotes do not establish semantic entailment or prove that the right table column was used. Numerical calculations and broad summaries are intentionally conservative. No financial, legal or medical correctness guarantee is claimed.
- **Privacy:** local inference keeps document text off hosted model providers by default. The app server and its administrator can still access its database. Disk encryption, backup retention, malware scanning, monitoring and public deployment hardening are not implemented. No document contents or questions are intentionally logged.
- **Authentication:** no email verification, account recovery, MFA, organization sharing or admin dashboard. Basic account auth is included for evaluation; public signup would require these controls and abuse protections.
- **Operational limits:** ingestion and inference share local resources. Model calls time out, but there is no distributed queue, automatic failed-job retry policy, streaming generation, or GPU provisioning. Failed documents can be retried with Replace. One account can have one active answer request at a time.
- **History invalidation:** all saved message bodies for the account are cleared when documents change. Conversation titles and user-supplied names remain; downloaded files, browser memory, backups and information a user already saw cannot be retracted.
- Billing, collaboration, URL imports, document editing, external connectors and a hosted deployment were omitted to focus the timebox on the document lifecycle and evidence path.

## Verify

```sh
npm test
npm run typecheck
npm run build
```

For live evaluation, start Ollama, run `npm run models`, then `npm run test:live`. For browser tests, run `npx playwright install chromium` and `npm run test:e2e` with the models available. The browser suite starts the production app, so run `npm run build` first.

Tests use an injected deterministic model adapter to exercise authorization, citations, lifecycle races and parsing without downloading models. They are not a substitute for model-quality evaluation. See [docs/TESTING.md](docs/TESTING.md) for the verification matrix and actual run notes, [docs/AI_USAGE.md](docs/AI_USAGE.md) for the AI workflow, and [docs/DEMO.md](docs/DEMO.md) for the recording script.

## Repository layout

```text
apps/web/       Next.js and Tailwind workspace
apps/api/src/   Express API, SQLite, parsing, retrieval, model adapter
apps/api/test/  Integration and extraction tests
scripts/       Model download and demo fixture generation
fixtures/      Fictional policy and hostile-document fixtures
docs/          Testing evidence, AI use and demo script
```
