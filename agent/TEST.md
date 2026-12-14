# TEST.md

Code tests. Invariant runs are [INVARIANTS.md](./INVARIANTS.md), not this file.

## Commands

```bash
npm run verify           # check:arch + lint + typecheck + unit tests (default inner loop)
npm run verify:full      # verify + production builds (frontend + functions)
npm run check:arch       # static architecture, layer, rules, and agent-pack guardrails
npm test                 # frontend + functions + scripts, no emulators required
npm run lint
npm run typecheck
npm run build
npm run emulators:up
npm run test:emulator    # includes Firestore and Storage security rules
npm run emulators:down
```

Functions unit tests set `USE_MEMORY_STORE=1` and `NODE_ENV=test`
(`functions/vitest.config.ts`). Emulator tests in
`functions/test/emulators.firestore.test.ts` and
`functions/test/emulators.storage.test.ts` skip unless
`FIRESTORE_EMULATOR_HOST` / `STORAGE_EMULATOR_HOST` are set.
`npm run test:emulator` sets both.

## Map

| Behavior | Test |
|----------|------|
| Health shape, request ID, CORS 403, proxy header, 404 | `functions/test/app.test.ts` |
| Session, display name, role smuggling, staff override, inactive staff, admin directory, test-header guard | `functions/test/session.test.ts` |
| `resolveRoles`, error redaction, sanitizing, production guard (`USE_MEMORY_STORE` & `ALLOW_TEST_AUTH`) | `functions/test/roles.test.ts` |
| Admin SDK round-trip, Firestore rules matrix (`INV-006`, `INV-011`) | `functions/test/emulators.firestore.test.ts` |
| Storage rules upload & content-type matrix (`INV-007`) | `functions/test/emulators.storage.test.ts` |
| API base URL and Firebase web config presence | `frontend/test/config.test.ts` |
| `apiFetch` auth header, JSON errors, non-JSON gateway resilience | `frontend/test/api.test.ts` |
| Theme choice parsing and system preference resolution | `frontend/test/theme.test.ts` |
| Firebase project provisioning helpers | `scripts/bootstrap/provision-firebase.test.ts` |
| Static architecture & agent-pack guardrails (`INV-008`, `INV-012`, layers, rules) | `scripts/verify/architecture-check.test.ts` |
| Agent status snapshot parser | `scripts/verify/agent-status.test.ts` |

## Not covered by unit tests

- The Next.js pages. They are a thin client over Auth and `/api/session`.
- `create-admin` against a live project. Run it by hand per `SETUP.md`.

## Adding a test

- Pure logic and HTTP: memory store and helpers from `functions/test/helpers.ts` (`asMember`, `asOperator`, `asAdmin`, `seedStaff`).
- Rules or real Firestore/Storage: `describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)` or `STORAGE_EMULATOR_HOST`.
- Do not point unit tests at production.
