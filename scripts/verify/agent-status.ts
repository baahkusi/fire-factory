/**
 * One-command orientation snapshot for coding agents and humans.
 * Summarizes project binding, SPEC §1.4 status, PLAN phase & next step,
 * active invariants, latest invariant report, and local env readiness.
 *
 * Usage:
 *   npm run status
 *   npm run status -- --json
 */
import * as fs from "node:fs";
import * as path from "node:path";
import {getCurrentProjectId, getCurrentRegion} from "../bootstrap/set-project";

const REPO_ROOT = path.resolve(__dirname, "../..");

export interface PlanStepSummary {
  step: string;
  name: string;
  link?: string;
  status: string;
  spec: string;
}

export interface AgentStatusSnapshot {
  projectId: string;
  region: string;
  productSpecFilled: boolean;
  phase: "Build" | "Maintenance" | "Unknown";
  steps: PlanStepSummary[];
  nextStep: PlanStepSummary | null;
  activeInvariantsCount: number;
  latestInvariantReport: string | null;
  localEnv: {
    functionsEnv: boolean;
    frontendEnvLocal: boolean;
  };
}

export function isProductSpecFilled(specContent: string): boolean {
  const sectionMatch = /###\s+1\.4\s+Product slot([\s\S]*?)(?:\n##\s|$)/.exec(specContent);
  if (!sectionMatch) return true;
  const body = sectionMatch[1];
  return !/intentionally empty of product behavior/i.test(body);
}

export function parsePlan(planContent: string): {
  phase: "Build" | "Maintenance" | "Unknown";
  steps: PlanStepSummary[];
} {
  let phase: "Build" | "Maintenance" | "Unknown" = "Unknown";
  const phaseLine = /^\*\*Phase:\*\*(.*)$/m.exec(planContent);
  if (phaseLine) {
    if (/maintenance/i.test(phaseLine[1])) phase = "Maintenance";
    else if (/build/i.test(phaseLine[1])) phase = "Build";
  }

  const steps: PlanStepSummary[] = [];
  const rowPattern = /^\|\s*(\d+)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|$/;
  for (const line of planContent.split(/\r?\n/)) {
    const match = rowPattern.exec(line.trim());
    if (!match) continue;
    const [, step, rawName, status, spec] = match;
    const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(rawName.trim());
    steps.push({
      step,
      name: linkMatch ? linkMatch[1] : rawName.trim(),
      link: linkMatch ? linkMatch[2] : undefined,
      status: status.trim(),
      spec: spec.trim(),
    });
  }
  return {phase, steps};
}

export function countActiveInvariants(invariantsContent: string): number {
  let count = 0;
  for (const line of invariantsContent.split(/\r?\n/)) {
    if (!/^\|\s*`INV-\d+`\s*\|/.test(line)) continue;
    if (/superseded/i.test(line)) continue;
    count++;
  }
  return count;
}

export function findLatestInvariantReport(repoRoot: string): string | null {
  const reportsDir = path.join(repoRoot, "agent/verification/invariant-reports");
  if (!fs.existsSync(reportsDir)) return null;
  const files = fs
    .readdirSync(reportsDir)
    .filter((name) => name.endsWith(".md") && !name.startsWith("_"))
    .sort();
  if (files.length === 0) return null;
  return `agent/verification/invariant-reports/${files[files.length - 1]}`;
}

export function collectAgentStatus(repoRoot = REPO_ROOT): AgentStatusSnapshot {
  const projectId = getCurrentProjectId(repoRoot);
  const region = getCurrentRegion(repoRoot);

  const specPath = path.join(repoRoot, "agent/SPEC.md");
  const specContent = fs.existsSync(specPath) ? fs.readFileSync(specPath, "utf8") : "";
  const productSpecFilled = isProductSpecFilled(specContent);

  const planPath = path.join(repoRoot, "agent/PLAN.md");
  const planContent = fs.existsSync(planPath) ? fs.readFileSync(planPath, "utf8") : "";
  const {phase, steps} = parsePlan(planContent);

  const nextStep =
    steps.find((s) => s.status.includes("🔄") || s.status.includes("⬜")) ?? null;

  const invPath = path.join(repoRoot, "agent/INVARIANTS.md");
  const invContent = fs.existsSync(invPath) ? fs.readFileSync(invPath, "utf8") : "";
  const activeInvariantsCount = countActiveInvariants(invContent);

  return {
    projectId,
    region,
    productSpecFilled,
    phase,
    steps,
    nextStep,
    activeInvariantsCount,
    latestInvariantReport: findLatestInvariantReport(repoRoot),
    localEnv: {
      functionsEnv: fs.existsSync(path.join(repoRoot, "functions/.env")),
      frontendEnvLocal: fs.existsSync(path.join(repoRoot, "frontend/.env.local")),
    },
  };
}

function printHuman(status: AgentStatusSnapshot): void {
  // eslint-disable-next-line no-console
  console.log("Fire Factory — Agent Status");
  // eslint-disable-next-line no-console
  console.log("---------------------------");
  // eslint-disable-next-line no-console
  console.log(`Project:      ${status.projectId} (${status.region})`);
  // eslint-disable-next-line no-console
  console.log(`Phase:        ${status.phase}`);
  // eslint-disable-next-line no-console
  console.log(
    `Product SPEC: ${
      status.productSpecFilled ?
        "Defined (agent/SPEC.md §1.4)" :
        "Empty factory slot — define & approve agent/SPEC.md §1.4 before product code"
    }`
  );
  if (status.nextStep) {
    const notePath = status.nextStep.link ?
      ` (${status.nextStep.link.replace(/^\.\//, "agent/")})` :
      "";
    // eslint-disable-next-line no-console
    console.log(
      `Next step:    ${status.nextStep.step} — ${status.nextStep.name} [${status.nextStep.status}]${notePath}`
    );
  } else {
    // eslint-disable-next-line no-console
    console.log("Next step:    None queued in agent/PLAN.md");
  }
  // eslint-disable-next-line no-console
  console.log(
    `Invariants:   ${status.activeInvariantsCount} active (last report: ${status.latestInvariantReport ?? "none"})`
  );
  // eslint-disable-next-line no-console
  console.log(
    `Local env:    functions/.env=${status.localEnv.functionsEnv ? "yes" : "no"}, frontend/.env.local=${status.localEnv.frontendEnvLocal ? "yes" : "no"}`
  );
  // eslint-disable-next-line no-console
  console.log("\nInner loop:   npm run verify   (arch + lint + typecheck + test)");
}

function main(): void {
  const status = collectAgentStatus(REPO_ROOT);
  if (process.argv.includes("--json")) {
    // eslint-disable-next-line no-console
    console.log(JSON.stringify(status, null, 2));
    return;
  }
  printHuman(status);
}

if (require.main === module) {
  main();
}
