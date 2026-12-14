/**
 * Static architecture and factory-invariant guardrails.
 * Enforces load-bearing structural rules from agent/SPEC.md and agent/INVARIANTS.md
 * mechanically on every `npm run verify` / CI run.
 *
 * Usage:
 *   npm run check:arch
 */
import * as fs from "node:fs";
import * as path from "node:path";

export interface ArchViolation {
  rule: string;
  file: string;
  line?: number;
  message: string;
  fix: string;
}

const REPO_ROOT = path.resolve(__dirname, "../..");

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  "lib",
  "dist",
  ".firebase",
]);

function walkFiles(dir: string, exts: Set<string>): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (entry.isFile() && exts.has(path.extname(entry.name))) {
      results.push(full);
    }
  }
  return results.sort();
}

function rel(repoRoot: string, filePath: string): string {
  return path.relative(repoRoot, filePath).split(path.sep).join("/");
}

interface ParsedImport {
  specifier: string;
  line: number;
}

/** Extract static import/export-from/require specifiers with 1-based line numbers. */
export function extractImports(source: string): ParsedImport[] {
  const results: ParsedImport[] = [];
  const lines = source.split(/\r?\n/);
  const patterns = [
    /\b(?:import|export)\s+(?:type\s+)?[\s\S]*?\bfrom\s+["']([^"']+)["']/,
    /\bimport\s+["']([^"']+)["']/,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/,
  ];
  // Handle single-line and simple multi-line imports by scanning line-by-line
  // plus multi-line `from "..."` lines.
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*")) continue;
    for (const pattern of patterns) {
      const match = pattern.exec(line);
      if (match) {
        results.push({specifier: match[1], line: idx + 1});
        break;
      }
    }
    // Catch closing line of multi-line `import {\n ...\n } from "pkg";`
    if (!/\b(?:import|export)\b/.test(line)) {
      const fromMatch = /\}\s*from\s+["']([^"']+)["']/.exec(line);
      if (fromMatch) {
        results.push({specifier: fromMatch[1], line: idx + 1});
      }
    }
  }
  return results;
}

function findLineMatching(source: string, pattern: RegExp): number | undefined {
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*")) continue;
    if (pattern.test(lines[i])) return i + 1;
  }
  return undefined;
}

/** Match a pattern in executable code only (strips string literals and line comments). */
function findCodeLineMatching(source: string, pattern: RegExp): number | undefined {
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*")) continue;
    const stripped = lines[i]
      .replace(/\/\/.*$/, "")
      .replace(/(["'`])(?:\\.|(?!\1).)*\1/g, "\"\"");
    if (pattern.test(stripped)) return i + 1;
  }
  return undefined;
}

const ALLOWED_ADMIN_INIT_FILES = new Set([
  "functions/src/providers/firebase.ts",
  "scripts/utils/firebase-admin.ts",
]);

function checkFunctionsBoundaries(
  repoRoot: string,
  violations: ArchViolation[]
): void {
  const srcDir = path.join(repoRoot, "functions/src");
  const files = walkFiles(srcDir, new Set([".ts"]));

  for (const file of files) {
    const relative = rel(repoRoot, file);
    const content = fs.readFileSync(file, "utf8");
    const imports = extractImports(content);

    // INV-008: initializeApp only in functions/src/providers/firebase.ts
    if (!ALLOWED_ADMIN_INIT_FILES.has(relative)) {
      const initLine = findCodeLineMatching(content, /\binitializeApp\s*\(/);
      if (initLine !== undefined) {
        violations.push({
          rule: "INV-008",
          file: relative,
          line: initLine,
          message: "Admin SDK initializeApp() is only allowed in providers/firebase.ts.",
          fix: "Import db(), auth(), or storageBucket() from functions/src/providers/firebase.ts instead.",
        });
      }
    }

    // INV-012: domain types must not import vendor SDKs
    if (relative.startsWith("functions/src/types/")) {
      for (const imp of imports) {
        if (!imp.specifier.startsWith(".")) {
          violations.push({
            rule: "INV-012",
            file: relative,
            line: imp.line,
            message: `Domain type file imports external package "${imp.specifier}".`,
            fix: "Keep functions/src/types/ pure TypeScript with no vendor SDK imports.",
          });
        }
      }
    }

    // SPEC §2.3: routes wire HTTP to controllers; do not touch stores or providers directly
    if (relative.startsWith("functions/src/routes/")) {
      for (const imp of imports) {
        if (
          imp.specifier.includes("/stores/") ||
          imp.specifier.includes("/providers/") ||
          imp.specifier.startsWith("firebase-admin")
        ) {
          violations.push({
            rule: "SPEC-2.3-ROUTES",
            file: relative,
            line: imp.line,
            message: `Route file imports "${imp.specifier}" directly.`,
            fix: "Keep routers thin: delegate data/provider work to functions/src/controllers/.",
          });
        }
      }
    }

    // SPEC §2.3: controllers and stores must not import firebase-admin directly
    if (
      relative.startsWith("functions/src/controllers/") ||
      relative.startsWith("functions/src/stores/")
    ) {
      for (const imp of imports) {
        if (imp.specifier === "firebase-admin" || imp.specifier.startsWith("firebase-admin/")) {
          violations.push({
            rule: "SPEC-2.3-PROVIDERS",
            file: relative,
            line: imp.line,
            message: `Layer file imports "${imp.specifier}" directly.`,
            fix: "Access Firestore/Auth/Storage through functions/src/providers/firebase.ts.",
          });
        }
      }
    }
  }
}

function checkScriptsBoundaries(
  repoRoot: string,
  violations: ArchViolation[]
): void {
  const scriptsDir = path.join(repoRoot, "scripts");
  const files = walkFiles(scriptsDir, new Set([".ts"]));

  for (const file of files) {
    const relative = rel(repoRoot, file);
    if (relative.endsWith(".test.ts")) continue;
    if (ALLOWED_ADMIN_INIT_FILES.has(relative)) continue;
    const content = fs.readFileSync(file, "utf8");
    const initLine = findCodeLineMatching(content, /\binitializeApp\s*\(/);
    if (initLine !== undefined) {
      violations.push({
        rule: "INV-008",
        file: relative,
        line: initLine,
        message: "Admin SDK initializeApp() in scripts is only allowed in scripts/utils/firebase-admin.ts.",
        fix: "Call initFirebaseAdmin() from scripts/utils/firebase-admin.ts instead.",
      });
    }
  }
}

function checkFrontendBoundaries(
  repoRoot: string,
  violations: ArchViolation[]
): void {
  const dirs = [
    path.join(repoRoot, "frontend/app"),
    path.join(repoRoot, "frontend/lib"),
  ];
  const files = dirs.flatMap((dir) => walkFiles(dir, new Set([".ts", ".tsx"])));

  for (const file of files) {
    const relative = rel(repoRoot, file);
    const content = fs.readFileSync(file, "utf8");
    const imports = extractImports(content);

    for (const imp of imports) {
      if (imp.specifier === "firebase-admin" || imp.specifier.startsWith("firebase-admin/")) {
        violations.push({
          rule: "INV-008",
          file: relative,
          line: imp.line,
          message: `Frontend imports server SDK "${imp.specifier}".`,
          fix: "Use the browser Firebase client SDK via frontend/lib/firebase.ts and call the API via frontend/lib/api.ts.",
        });
      }
      if (
        (imp.specifier === "firebase/firestore" || imp.specifier.startsWith("firebase/firestore/")) &&
        !content.includes("fire-factory-allow-client-firestore")
      ) {
        violations.push({
          rule: "SPEC-2.4-NO-CLIENT-FIRESTORE",
          file: relative,
          line: imp.line,
          message: `Frontend imports "${imp.specifier}" directly.`,
          fix: "Pages must talk to Cloud Functions via frontend/lib/api.ts (SPEC §2.4). If SPEC explicitly allows a client read, document it and add a `// fire-factory-allow-client-firestore` comment.",
        });
      }
    }
  }
}

function checkSecurityRules(
  repoRoot: string,
  violations: ArchViolation[]
): void {
  const firestoreRulesPath = path.join(repoRoot, "firestore.rules");
  if (fs.existsSync(firestoreRulesPath)) {
    const content = fs.readFileSync(firestoreRulesPath, "utf8");
    if (!/match\s+\/\{document=\*\*\}\s*\{[\s\S]*?allow\s+read,\s*write:\s*if\s+false\s*;/.test(content)) {
      violations.push({
        rule: "INV-011",
        file: "firestore.rules",
        message: "Missing catch-all deny rule (`match /{document=**} { allow read, write: if false; }`).",
        fix: "Keep a catch-all deny rule at the bottom of firestore.rules so new collections stay closed by default.",
      });
    }
    const broadAuthWrite = findLineMatching(
      content,
      /allow\s+(?:read\s*,\s*)?write\s*:\s*if\s+(?:true|request\.auth\s*!=\s*null)\s*;/
    );
    if (broadAuthWrite !== undefined) {
      violations.push({
        rule: "INV-006",
        file: "firestore.rules",
        line: broadAuthWrite,
        message: "Blanket client write rule (`allow write: if true` or `request.auth != null`) detected.",
        fix: "Client Firestore writes must stay denied; write through Cloud Functions with Admin SDK (SPEC §4.2).",
      });
    }
  } else {
    violations.push({
      rule: "INV-011",
      file: "firestore.rules",
      message: "firestore.rules is missing.",
      fix: "Restore deny-by-default firestore.rules.",
    });
  }

  const storageRulesPath = path.join(repoRoot, "storage.rules");
  if (fs.existsSync(storageRulesPath)) {
    const content = fs.readFileSync(storageRulesPath, "utf8");
    if (!/match\s+\/\{allPaths=\*\*\}\s*\{[\s\S]*?allow\s+read,\s*write:\s*if\s+false\s*;/.test(content)) {
      violations.push({
        rule: "INV-007",
        file: "storage.rules",
        message: "Missing catch-all deny rule in storage.rules.",
        fix: "Keep `match /{allPaths=**} { allow read, write: if false; }` in storage.rules.",
      });
    }
    const openWrite = findLineMatching(content, /allow\s+(?:read\s*,\s*)?write\s*:\s*if\s+true\s*;/);
    if (openWrite !== undefined) {
      violations.push({
        rule: "INV-007",
        file: "storage.rules",
        line: openWrite,
        message: "Unrestricted Storage write rule (`allow write: if true`) detected.",
        fix: "Restrict client Storage writes to owner-scoped safe uploads or signed URLs (SPEC §4.3).",
      });
    }
  }
}

function checkAgentPack(
  repoRoot: string,
  violations: ArchViolation[]
): void {
  const requiredDocs = [
    "AGENTS.md",
    "agent/AGENTS.md",
    "agent/SPEC.md",
    "agent/PLAN.md",
    "agent/INVARIANTS.md",
    "agent/TEST.md",
    "agent/environment.yaml",
  ];
  for (const doc of requiredDocs) {
    if (!fs.existsSync(path.join(repoRoot, doc))) {
      violations.push({
        rule: "AGENT-PACK",
        file: doc,
        message: `Required agent documentation file "${doc}" is missing.`,
        fix: `Restore ${doc} so coding agents have the expected contract files.`,
      });
    }
  }

  // Verify every markdown link in agent/PLAN.md targeting ./implementation/... exists
  const planPath = path.join(repoRoot, "agent/PLAN.md");
  if (fs.existsSync(planPath)) {
    const content = fs.readFileSync(planPath, "utf8");
    const lines = content.split(/\r?\n/);
    const linkPattern = /\]\((\.\/(?:implementation|maintenance)\/[^)]+)\)/g;
    for (let i = 0; i < lines.length; i++) {
      let match: RegExpExecArray | null;
      while ((match = linkPattern.exec(lines[i])) !== null) {
        const targetRel = match[1];
        const targetAbs = path.resolve(path.dirname(planPath), targetRel);
        if (!fs.existsSync(targetAbs)) {
          violations.push({
            rule: "AGENT-PLAN-LINK",
            file: "agent/PLAN.md",
            line: i + 1,
            message: `Broken plan link "${targetRel}" does not exist on disk.`,
            fix: `Create ${rel(repoRoot, targetAbs)} from _TEMPLATE.md or fix the link in agent/PLAN.md.`,
          });
        }
      }
    }
  }

  // Verify INV-NNN claim IDs in agent/INVARIANTS.md table are unique
  const invPath = path.join(repoRoot, "agent/INVARIANTS.md");
  if (fs.existsSync(invPath)) {
    const content = fs.readFileSync(invPath, "utf8");
    const lines = content.split(/\r?\n/);
    const seen = new Map<string, number>();
    for (let i = 0; i < lines.length; i++) {
      const match = /^\|\s*`(INV-\d+)`\s*\|/.exec(lines[i]);
      if (!match) continue;
      const id = match[1];
      if (seen.has(id)) {
        violations.push({
          rule: "AGENT-INV-UNIQUE",
          file: "agent/INVARIANTS.md",
          line: i + 1,
          message: `Duplicate invariant ID "${id}" (first seen on line ${seen.get(id)}).`,
          fix: "Give each claim a unique sequential INV-NNN ID (never renumber existing claims).",
        });
      } else {
        seen.set(id, i + 1);
      }
    }
  }
}

export function checkArchitecture(repoRoot = REPO_ROOT): ArchViolation[] {
  const violations: ArchViolation[] = [];
  checkFunctionsBoundaries(repoRoot, violations);
  checkScriptsBoundaries(repoRoot, violations);
  checkFrontendBoundaries(repoRoot, violations);
  checkSecurityRules(repoRoot, violations);
  checkAgentPack(repoRoot, violations);
  return violations;
}

function main(): void {
  const violations = checkArchitecture(REPO_ROOT);
  if (violations.length === 0) {
    // eslint-disable-next-line no-console
    console.log("Architecture & factory guardrails OK.");
    return;
  }

  // eslint-disable-next-line no-console
  console.error(`Architecture check failed with ${violations.length} violation(s):\n`);
  for (const v of violations) {
    const loc = v.line ? `${v.file}:${v.line}` : v.file;
    // eslint-disable-next-line no-console
    console.error(`  [${v.rule}] ${loc}`);
    // eslint-disable-next-line no-console
    console.error(`    Problem: ${v.message}`);
    // eslint-disable-next-line no-console
    console.error(`    Fix:     ${v.fix}\n`);
  }
  process.exit(1);
}

if (require.main === module) {
  main();
}
