import {describe, expect, it} from "vitest";
import {resolveRoles} from "../src/middlewares";
import {sanitizeErrorMessage, statusForCode} from "../src/error";
import {assertProductionSafety} from "../src/config";
import {sanitizeText} from "../src/lib/sanitize";

describe("resolveRoles", () => {
  it("defaults to member", () => {
    expect(resolveRoles({})).toEqual(["member"]);
  });

  it("prefers an active staff grant over claims", () => {
    expect(resolveRoles({
      claimsRoles: ["member"],
      staff: {
        email: "a@example.com",
        roles: ["operator"],
        active: true,
        displayName: "A",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    })).toEqual(["operator"]);
  });

  it("drops unknown role strings", () => {
    expect(resolveRoles({claimsRoles: ["root", "admin"]})).toEqual(["admin"]);
  });
});

describe("errors and sanitizing", () => {
  it("maps codes to HTTP status", () => {
    expect(statusForCode("forbidden")).toBe(403);
    expect(statusForCode("invalid-request")).toBe(400);
  });

  it("hides stack traces and filesystem paths", () => {
    const hidden = sanitizeErrorMessage(
      "Error: boom at Module.run (/Users/me/app/node_modules/pkg/index.js:1:1)"
    );
    expect(hidden).not.toMatch(/node_modules/);
    expect(hidden).not.toMatch(/\/Users\//);
  });

  it("removes angle brackets from text", () => {
    expect(sanitizeText("Ada <script>")).toBe("Ada script");
  });
});

describe("production safety", () => {
  function withEnv(
    overrides: Record<string, string | undefined>,
    fn: () => void
  ): void {
    const previous: Record<string, string | undefined> = {};
    for (const key of Object.keys(overrides)) {
      previous[key] = process.env[key];
      const next = overrides[key];
      if (next === undefined) delete process.env[key];
      else process.env[key] = next;
    }
    try {
      fn();
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }

  it("refuses the memory store when NODE_ENV is production", () => {
    withEnv(
      {NODE_ENV: "production", USE_MEMORY_STORE: "1", FUNCTIONS_EMULATOR: undefined},
      () => {
        expect(() => assertProductionSafety()).toThrow(/USE_MEMORY_STORE/);
      }
    );
  });

  it("refuses ALLOW_TEST_AUTH when NODE_ENV is production", () => {
    withEnv(
      {NODE_ENV: "production", ALLOW_TEST_AUTH: "1", FUNCTIONS_EMULATOR: undefined},
      () => {
        expect(() => assertProductionSafety()).toThrow(/ALLOW_TEST_AUTH/);
      }
    );
  });

  it("allows emulator runtime when FUNCTIONS_EMULATOR=true", () => {
    withEnv(
      {
        NODE_ENV: "production",
        USE_MEMORY_STORE: "1",
        ALLOW_TEST_AUTH: "1",
        FUNCTIONS_EMULATOR: "true",
      },
      () => {
        expect(() => assertProductionSafety()).not.toThrow();
      }
    );
  });
});
