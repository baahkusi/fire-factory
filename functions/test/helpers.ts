import {upsertStaff} from "../src/stores/staff";
import type {Role, StaffGrant} from "../src/types/domain";

/**
 * Build a well-formed `x-test-user` header (`uid|email|role,role`) for unit
 * and API tests. Only honored when `NODE_ENV=test` (INV-003).
 */
export function testUserHeader(input: {
  uid: string;
  email: string;
  roles?: Role[];
}): string {
  const roles = (input.roles && input.roles.length > 0 ? input.roles : ["member"]).join(",");
  return `${input.uid}|${input.email}|${roles}`;
}

export function asMember(uid = "user-1", email = "ada@example.com"): string {
  return testUserHeader({uid, email, roles: ["member"]});
}

export function asOperator(uid = "op-1", email = "op@example.com"): string {
  return testUserHeader({uid, email, roles: ["operator"]});
}

export function asAdmin(uid = "admin-1", email = "boss@example.com"): string {
  return testUserHeader({uid, email, roles: ["admin"]});
}

/** Seed a staff directory row with sensible defaults for tests. */
export async function seedStaff(
  input: Partial<StaffGrant> & {email: string}
): Promise<StaffGrant> {
  return upsertStaff({
    email: input.email,
    roles: input.roles ?? ["admin"],
    active: input.active ?? true,
    displayName: input.displayName ?? "Staff Member",
    uid: input.uid,
    updatedAt: input.updatedAt ?? new Date().toISOString(),
  });
}
