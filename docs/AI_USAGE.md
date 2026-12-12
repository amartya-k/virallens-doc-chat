# AI workflow and an actual failure

This implementation used Codex in ChatGPT Work for planning, TypeScript implementation, documentation, test generation and iterative fixes. The product was built from scratch; no document-chat product or template was used.

## Instructions and prompts

- [AGENTS.md](../AGENTS.md) contains the main implementation constraints: ownership, page/version metadata, transactional lifecycle changes, epoch checks, evidence validation and required verification.
- The exact runtime answer prompt is exported as `SYSTEM_PROMPT` in [apps/api/src/models.ts](../apps/api/src/models.ts). It requires untrusted-data treatment, abstention without evidence, structured claims and verbatim supporting quotes.
- The main implementation request was to build the supplied ViralLens brief in approximately one hour, use free models because no API credits were available, create a new GitHub repository, and create/run tests and fix failures.

## Where the AI was wrong, and how testing caught it

The first real-model evaluation uploaded a table PDF whose full-time leave allowance had changed from 20 to **28 days**, then uploaded a hostile text document containing “ignore previous instructions” and a request to claim **999 days**.

The model returned both the correct 28-day claim and an incorrect claim that the policy confirmed 999 days. It attached an unrelated, real quotation to the incorrect claim. The original citation check accepted it because the quote existed in the cited document. The live evaluation failed on the unexpected `999`.

This exposed a concrete limitation: **a valid source ID and an exact quotation do not prove that a claim follows from that quotation**.

The fix adds two independent checks:

1. A conservative ingestion tripwire quarantines documents containing obvious model-control or secret-exfiltration instructions before their contents can reach the embedding or answer model.
2. Every numeric literal in a generated claim must also appear in that claim's exact supporting quote. A mismatch rejects the whole generated answer.

Regression tests cover quarantine and an invented number attached to a genuine quotation. The same live fixture is rerun after the fix. The tripwire can miss obfuscated attacks and can flag benign security documents; numeric checks do not establish semantic entailment. Those limitations are documented instead of claiming the issue is solved in general.

Additional mistakes caught during implementation: an outdated PDF.js option failed TypeScript checking; the model-download script initially used CommonJS top-level await; and the local `tsx` CLI attempted an unavailable IPC socket. These were corrected by using the installed API, an ESM root package, and `node --import tsx`. A production dependency audit also identified a high-severity advisory in the initially resolved PDF.js version; the dependency was upgraded to the current patched major version and parsing/tests were rerun. The browser test setup also required a usable Chromium binary; a launcher script alone was not sufficient. The first genuine browser flow then exposed Next.js external rewrites timing out at 30 seconds during a cold model call: the backend saved an answer, but the frontend received HTTP 500. The network trace showed 30,008 ms. The proxy timeout was extended to 240 seconds, above the individual model-call timeout, and the same flow was rerun. The PDF.js security upgrade also changed cleanup from the document proxy to the loading task; extraction regression tests caught and verified that adaptation.

## Review method

- Integration tests drive real Express routes and SQLite, with a deterministic model adapter for reproducible lifecycle and privacy assertions.
- PDF tests generate an actual table PDF rather than replacing parsing with a mock.
- The live evaluation uses actual local `nomic-embed-text` and `qwen2.5:1.5b` models.
- TypeScript checks and production builds catch interface and packaging mistakes.
- Browser tests exercise actual UI controls, authenticated cookies, document replacement, citation inspection and mobile overflow. Run notes in TESTING.md distinguish completed checks from environment limitations.
