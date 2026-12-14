import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";
import {checkArchitecture, extractImports} from "./architecture-check";

function makeTempRepo(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ff-arch-"));
  const defaults: Record<string, string> = {
    "AGENTS.md": "# AGENTS\n",
    "agent/AGENTS.md": "# agent\n",
    "agent/SPEC.md": "# spec\n",
    "agent/PLAN.md": "| 01 | [Init](./implementation/01-init.md) | ✅ Approved | §1 |\n",
    "agent/implementation/01-init.md": "# Step 01\n",
    "agent/INVARIANTS.md": "| `INV-001` | Health |\n",
    "agent/TEST.md": "# test\n",
    "agent/environment.yaml": "project:\n  name: demo\n",
    "firestore.rules": "match /{document=**} { allow read, write: if false; }\n",
    "storage.rules": "match /{allPaths=**} { allow read, write: if false; }\n",
  };
  for (const [relPath, content] of Object.entries({...defaults, ...files})) {
    const full = path.join(dir, relPath);
    fs.mkdirSync(path.dirname(full), {recursive: true});
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("extractImports handles single-line, multi-line, and dynamic imports", () => {
  const src = [
    "import {db} from \"../providers/firebase\";",
    "import {",
    "  getApps,",
    "} from \"firebase-admin/app\";",
    "const x = require(\"fs\");",
    "// import \"commented-out\";",
  ].join("\n");
  const imports = extractImports(src).map((i) => i.specifier);
  assert.deepEqual(imports, ["../providers/firebase", "firebase-admin/app", "fs"]);
});

test("checkArchitecture passes on the live repository", () => {
  const repoRoot = path.resolve(__dirname, "../..");
  assert.deepEqual(checkArchitecture(repoRoot), []);
});

test("checkArchitecture catches INV-008, INV-012, layer, rules, and plan violations", () => {
  const repo = makeTempRepo({
    "functions/src/types/bad.ts": "import {Firestore} from \"firebase-admin/firestore\";\nexport type X = Firestore;\n",
    "functions/src/routes/bad.ts": "import {getProfile} from \"../stores/profiles\";\nexport const x = getProfile;\n",
    "functions/src/controllers/bad.ts": "import {initializeApp} from \"firebase-admin/app\";\ninitializeApp();\n",
    "frontend/lib/bad.ts": "import {getFirestore} from \"firebase/firestore\";\nexport const d = getFirestore;\n",
    "firestore.rules": "match /items/{id} { allow read, write: if request.auth != null; }\n",
    "agent/PLAN.md": "| 02 | [Missing](./implementation/02-missing.md) | ⬜ Not started | §2 |\n",
    "agent/INVARIANTS.md": "| `INV-001` | A |\n| `INV-001` | B |\n",
  });

  try {
    const violations = checkArchitecture(repo);
    const rules = new Set(violations.map((v) => v.rule));
    assert.ok(rules.has("INV-012"), "should flag vendor import in types/");
    assert.ok(rules.has("SPEC-2.3-ROUTES"), "should flag route importing store");
    assert.ok(rules.has("SPEC-2.3-PROVIDERS"), "should flag controller importing firebase-admin");
    assert.ok(rules.has("INV-008"), "should flag initializeApp outside providers/firebase.ts");
    assert.ok(rules.has("SPEC-2.4-NO-CLIENT-FIRESTORE"), "should flag direct client Firestore in frontend");
    assert.ok(rules.has("INV-011"), "should flag missing catch-all deny rule");
    assert.ok(rules.has("INV-006"), "should flag blanket authenticated write rule");
    assert.ok(rules.has("AGENT-PLAN-LINK"), "should flag broken plan step link");
    assert.ok(rules.has("AGENT-INV-UNIQUE"), "should flag duplicate invariant ID");
  } finally {
    fs.rmSync(repo, {recursive: true, force: true});
  }
});

test("checkArchitecture allows explicit SPEC exception comment for client Firestore", () => {
  const repo = makeTempRepo({
    "frontend/lib/live.ts": "// fire-factory-allow-client-firestore\nimport {getFirestore} from \"firebase/firestore\";\nexport const d = getFirestore;\n",
  });

  try {
    assert.deepEqual(checkArchitecture(repo), []);
  } finally {
    fs.rmSync(repo, {recursive: true, force: true});
  }
});
