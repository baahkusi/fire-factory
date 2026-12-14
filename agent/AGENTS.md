# AGENTS.md

Instructions for coding agents working in a Fire Factory repo. Read this file
at the start of every session.

## Bootstrap

Humans start in [GETTING_STARTED.md](../GETTING_STARTED.md).

This repo ships with a working skeleton and an approved factory SPEC. It is
not an empty pack.

1. **Product SPEC** — Until the human approves the product description, edit
   **`agent/SPEC.md` §1.4** (and architecture sections only when the product
   forces a change). Do not add product routes, collections, or plan steps.
2. **Plan the product** — When the human asks to update the rest: append
   `PLAN.md` rows and filled `implementation/NN-*.md` notes derived from the
   approved product SPEC. Do not invent steps the SPEC does not support.
   Do not mark them `✅`.
3. **Human may revise anything** — SPEC, plan, notes, and code layout are
   living. Human edits win. Re-align derived docs. Agent-proposed
   product-meaning SPEC changes and step `✅` still need explicit approval.

## Quick start

1. Read this file.
2. Run `npm run status` (or `npm run status -- --json`) to inspect project
   binding, whether `SPEC.md §1.4` is filled, `PLAN.md` phase/next step, and
   invariant status in one call.
3. Read the relevant `agent/SPEC.md` sections.
4. Check **phase** on `agent/PLAN.md`:
   - **Build:** current step in `PLAN.md` + the `implementation/` note.
   - **Maintenance:** only after the human declares it. See
     [maintenance/README.md](./maintenance/README.md).
5. If the human says **run invariants**: follow [INVARIANTS.md](./INVARIANTS.md)
   only.
6. `README.md` is use case and layout. `SETUP.md` is how to run it.

## Authority

1. `agent/SPEC.md` — product meaning and architecture.
2. `agent/INVARIANTS.md` — claims and the invariant-run process.
3. `agent/PLAN.md` + `implementation/` — build plan.
   `agent/maintenance/` — per-request plans after maintenance is declared.
4. `agent/environment.yaml` — commands and runtime.
5. `README.md` — use case and folder layout. On-disk tree wins for layout.
6. `SETUP.md` — local setup.
7. Existing code — align it with the above.

For product meaning, the SPEC wins. For layout, the tree wins.

## Core principles

- Canonical state lives in Cloud Firestore. Functions use the Admin SDK.
  Client writes stay denied unless the SPEC names a specific read or upload.
- Roles are `member`, `operator`, and `admin`. Resolution order: active staff
  directory by email, inactive staff forces `member`, profile roles, custom
  claims, then `member`.
- Firebase Admin initialization stays in `functions/src/providers/firebase.ts`
  and `scripts/utils/firebase-admin.ts`.
- Third-party HTTP belongs in `functions/src/providers/`. Vendor payloads do
  not leak into domain types or API responses.
- `USE_MEMORY_STORE=1` and the `x-test-user` header exist for tests and
  `npm run dev`. Production must refuse the memory store.
- Wrap every async Express route with `asyncHandler` from
  `functions/src/middlewares.ts` so rejected promises reach `errorHandler`.
- Run `npm run verify` (`check:arch` + `lint` + `typecheck` + `test`) as your
  default inner loop before handing back work; run `npm run verify:full` when
  touching Next.js pages, routing, or build config.
- Pass non-interactive flags to bootstrap scripts (e.g.
  `--project=... --files-only`, `--yes`) so agent runs never hang on prompts.
- Do not add a product feature that the SPEC does not describe.
- Invariant procedure lives only in `INVARIANTS.md`. Invariant runs are not
  a substitute for `npm test`.
- Re-infer the README layout when the tree changes.

## Implementation order inside a plan step

Build each vertical slice bottom-up, following the existing skeleton exemplars:

| Order | Layer | Files to update | Reference exemplar |
|-------|-------|-----------------|--------------------|
| 1 | Data & rules | `firestore.rules`, `firestore.indexes.json`, `storage.rules` | `firestore.rules` |
| 2 | Domain types | `functions/src/types/domain.ts` (pure TS, no vendor SDKs) | `functions/src/types/domain.ts` |
| 3 | Validators | `functions/src/validators/` (Zod schemas) | `functions/src/validators/index.ts` |
| 4 | Stores | `functions/src/stores/memory.ts` + `functions/src/stores/<entity>.ts` | `functions/src/stores/profiles.ts` |
| 5 | Providers | `functions/src/providers/` (external HTTP / SDK adapters) | `functions/src/providers/firebase.ts` |
| 6 | Controllers | `functions/src/controllers/<entity>.ts` | `functions/src/controllers/session.ts` |
| 7 | Routes & web | `functions/src/routes/<entity>.ts` (using `asyncHandler`), `routes/index.ts`, `frontend/lib/api.ts`, `frontend/app/` | `functions/src/routes/session.ts` |
| 8 | Tests | `functions/test/` (using `test/helpers.ts`), `frontend/test/`, `agent/TEST.md` | `functions/test/session.test.ts` |
| 9 | Verify | Run `npm run verify` (and `npm run test:emulator` if rules/Admin SDK changed) | — |
| 10 | Post-approval | After the human approves the step, reconcile `INVARIANTS.md` once for that step. Run invariants only when asked. | `agent/INVARIANTS.md` |

## When to stop and ask

- Changing SPEC domain semantics.
- Changing plan order, or marking a step approved.
- Changing Auth, Firestore, or the deploy model.
- Adding an external integration or a new role.
- Entering maintenance, or starting a new major build plan.
- The human asked for product code and §1.4 is still the empty factory slot.

## Session report

- What changed, and which SPEC sections.
- Whether claims were reconciled or an invariant report was written (path).
- Whether the README layout was updated.
- Code test results, if you ran them.
- The next plan step, if there is one.
