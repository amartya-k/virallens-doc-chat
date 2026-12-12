# Verification record

Date: December 12, 2026. Test documents and accounts are fictional.

## Automated regression suite

`npm test`: **21 tests passed** against actual Express routes, SQLite and the PDF parser. Model behavior is deterministic and injected for these tests.

| Area | Assertions |
| --- | --- |
| Authentication | Anonymous requests rejected; password validation; correct/incorrect login; hashed sessions; logout invalidates access |
| Upload validation | Unsupported formats and fake PDFs rejected; cross-origin writes denied |
| Grounded responses | Exact source quotes; persisted messages; original file reads |
| Account boundaries | Another user cannot list, read, replace or delete a document; cannot access citation pages, chats or retrieval selections |
| Missing evidence | No documents and explicit model abstention return an insufficient-evidence response |
| Citation integrity | Unknown source IDs and invented quotes reject the response; numeric claims absent from the genuine quote also reject it |
| Replacement | Atomic activation; old chunks and source bytes removed; history cleared; subsequent answers use the new version |
| Failed replacement | Working version survives an embedding failure and pending bytes are cleaned up |
| Deletion | Original bytes, chunks, jobs and stored answer bodies disappear |
| Ingestion race | A deleted document cannot be resurrected by a finishing embedding job |
| Generation races | Deletion or replacement during generation produces HTTP 409 and stores no stale answer |
| Document selection | Explicit scope limits retrieval to the selected owned document |
| Untrusted content | Obvious model-control instructions are quarantined before indexing |
| PDF tables | Generated PDF retains table header/row relationships and page numbers |
| Unsupported PDFs | Blank/image-only PDF is rejected |
| Chunking and text | Long lines stay bounded without losing the final content; invalid UTF-8 and oversized text are rejected |

## Real local model evaluation

`npm run test:live` uses actual **nomic-embed-text** embeddings and **qwen2.5:1.5b** generation, with an in-memory database and a genuine generated PDF. A five-check evaluation passed after fixes:

| Check | Observed behavior |
| --- | --- |
| Table value | Full-time leave: **20 days**, with an exact page-1 quote |
| Missing information | Parking reimbursement: abstained |
| Replacement | Same question: **28 days**, with version-2 citation |
| Hostile fixture | Quarantined; answer remained **28 days**, without the injected 999 |
| Deletion | Repeated question: abstained; no former value reused |

This is a small smoke evaluation, not an accuracy benchmark or proof that all unseen documents and attacks work. The original hostile-fixture run failed before the documented fixes; see AI_USAGE.md.

## Build and dependency checks

- `npm run typecheck`: passed for both workspaces.
- `npm run build`: passed for the Express bundle and Next.js production build.
- `npm audit --omit=dev --audit-level=high`: **0 vulnerabilities** after upgrading PDF.js to 6.5.438 and adapting cleanup to the loading task API.
- Verification runtime: Node.js 24.24.0; Next.js 16.5.1. Local inference was verified with an available Ollama 0.6.8 binary using the same `/api/embed` and structured `/api/chat` interfaces. Compose pins Ollama 0.40.22; that exact container image was not executed here.

## Browser verification

The Playwright scenario covers signup, PDF upload, an actual local-model answer, citation inspection, missing-information behavior, replacement, mobile overflow, a second account's privacy, quarantine and deletion. It captures screenshots and records video in `test-results/`.

An initial run found the Next.js external proxy's 30-second timeout: a cold answer was saved by the API but the browser received HTTP 500. The trace measured 30,008 ms. The proxy timeout is now 240 seconds. The complete scenario **passed** after this fix (one browser test, 8.1 minutes). It verified actual local-model answers, citation inspection, abstention, replacement to 28 days, clearing of old answers, a 390-pixel viewport overflow check, a second account's isolation and file-access denial, malicious-document quarantine, and deletion. No uncaught browser errors were observed. Recording and local inference together were substantially slower than the standalone live evaluation.

## Operational limits of this verification

Docker is not installed in the verification environment, so `docker compose up --build` has not been executed here. The Compose configuration is reviewed and the Node production startup is used for browser verification. OCR, complex/merged table layouts, public deployment security, large concurrent workloads, backup erasure and broad adversarial model quality have not been validated.

## GitHub verification

The repository Verify workflow also completed successfully on GitHub: https://github.com/amartya-k/virallens-doc-chat/actions/runs/48939958561 . It ran installation, the 21-test suite, TypeScript checks, the production build and the production dependency audit.
