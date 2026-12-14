import assert from "node:assert/strict";
import * as path from "node:path";
import test from "node:test";
import {
  collectAgentStatus,
  countActiveInvariants,
  isProductSpecFilled,
  parsePlan,
} from "./agent-status";

test("isProductSpecFilled distinguishes empty factory slot from filled spec", () => {
  const emptySpec = "### 1.4 Product slot\n\nThis subsection is intentionally empty of product behavior.\n\n## 2. Runtime\n";
  const filledSpec = "### 1.4 Product slot\n\nA booking portal for studios.\n\n## 2. Runtime\n";
  assert.equal(isProductSpecFilled(emptySpec), false);
  assert.equal(isProductSpecFilled(filledSpec), true);
});

test("parsePlan extracts phase, steps, and next actionable step", () => {
  const plan = [
    "**Phase:** 🏗️ Build — active",
    "| Step | Name | Status | Spec |",
    "|------|------|--------|------|",
    "| 01 | [Skeleton](./implementation/01-skeleton.md) | ✅ Approved | §1 |",
    "| 02 | [Bookings](./implementation/02-bookings.md) | ⬜ Not started | §1.4 |",
  ].join("\n");
  const parsed = parsePlan(plan);
  assert.equal(parsed.phase, "Build");
  assert.equal(parsed.steps.length, 2);
  assert.equal(parsed.steps[1].link, "./implementation/02-bookings.md");
  assert.equal(parsed.steps[1].name, "Bookings");
});

test("countActiveInvariants ignores superseded rows", () => {
  const inv = [
    "| `INV-001` | Active claim |",
    "| `INV-002` | Superseded by INV-003 |",
    "| `INV-003` | Replacement claim |",
  ].join("\n");
  assert.equal(countActiveInvariants(inv), 2);
});

test("collectAgentStatus succeeds against the repository", () => {
  const repoRoot = path.resolve(__dirname, "../..");
  const status = collectAgentStatus(repoRoot);
  assert.equal(status.phase, "Build");
  assert.equal(status.productSpecFilled, false);
  assert.ok(status.activeInvariantsCount >= 12);
});
