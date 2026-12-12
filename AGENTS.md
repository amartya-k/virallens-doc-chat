# Development instructions

- Keep all application code in TypeScript. Frontend: Next.js and Tailwind. API: Express.
- This is a custom RAG implementation. Do not substitute a hosted document-chat service or template.
- Never trust an owner ID from the request body. Derive it from the server-side session.
- Scope document, chunk, chat, citation and file operations to the authenticated account.
- Retain page and version metadata throughout parsing, indexing, retrieval and citations.
- Activate replacements atomically only after indexing succeeds.
- Check the corpus epoch after asynchronous generation. Never return or save a stale answer.
- Treat document text as untrusted data. The answer model must have no execution or browsing tools.
- Validate model output, source IDs and verbatim quotations. Abstain on invalid evidence.
- Never log document text, questions, credentials, session tokens or model response bodies.
- Deletion must remove derived chat content as well as files, chunks and pending jobs.
- Run `npm test`, `npm run typecheck`, and `npm run build` before final delivery.
- Record actual AI errors in docs/AI_USAGE.md. Never fabricate evaluations, metrics or development history.
