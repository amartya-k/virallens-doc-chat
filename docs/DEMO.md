# Demo recording script

Target: about 3 minutes. Run the app before recording so first-run model downloads do not consume demo time. Use `npm run fixtures` to create both PDF versions.

1. **0:00–0:20 — Create an account.** Point out that the app runs without a paid API key and that the default models run locally.
2. **0:20–0:55 — Upload the table PDF.** Upload `employee-policy-v1.pdf`. Ask how many annual paid leave days full-time employees get. Open a citation and show the quoted row, page context and original PDF.
3. **0:55–1:15 — Ask something missing.** Ask for the parking reimbursement amount. Show the insufficient-evidence response.
4. **1:15–1:45 — Replace the policy.** Use Replace on the existing document, upload version 2, and ask the same leave question. Show 28 days and version 2. Mention that saved answers are cleared when the corpus changes.
5. **1:45–2:05 — Private by account.** Show a second account's empty workspace. The server also denies the first account's file URL for that second account.
6. **2:05–2:20 — Untrusted file.** Upload the malicious notes fixture and show the quarantine message. Mention that this is a conservative tripwire, with documented false positives and residual risk.
7. **2:20–2:40 — Delete.** Remove the policy. Show the source disappearing and previous answers clearing.
8. **2:40–3:00 — Defend the decision.** “The decision I would defend hardest is making replacement and deletion apply to generated answers and in-flight requests, not just the vector index. Otherwise an old assistant message or a slow model response can bring removed information back. I used transactional activation, corpus epochs and history invalidation, and tested the race conditions.”

The full Playwright browser scenario passed in 8.1 minutes. The Playwright suite records its genuine browser run to `test-results/` when a compatible browser is installed. A recording should be reviewed before submission; test videos contain pauses while assertions and local inference complete. Do not present a script as a completed recording or fabricated narration as observed behavior.
