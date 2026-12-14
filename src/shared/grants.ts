import { hasRole, type RoleGrant } from "./has-role.ts";

/**
 * The outcome of verifying one attestation, as `atproto-attestations`'
 * verifier reports it. Only the fields needed to build a grant are named, so
 * this package does not depend on the verifier; its `Verification` fits.
 */
export type VerifiedAttestation =
  | {
      valid: true;
      attestation: {
        subject: string;
        claimType: string;
        claim: Record<string, unknown>;
        expiresAt?: string;
      };
    }
  | { valid: false };

/** Which claim type carries roles, and which claim fields hold role and scope. */
export interface RoleClaimMapping {
  claimType: string;
  /** Claim field holding the role name. */
  role: string;
  /** Claim field holding the scope. When set, the field is required. */
  scope?: string;
}

/**
 * The RoleGrant a verified attestation proves, or undefined.
 * Only a valid attestation of the mapped claim type, with a non-empty string
 * role (and scope, when mapped), becomes a grant. Its `expiresAt` is kept so
 * `hasRole()` still checks time.
 */
export function grantFromAttestation(
  result: VerifiedAttestation,
  mapping: RoleClaimMapping,
): RoleGrant | undefined {
  if (typeof result !== "object" || result === null || !result.valid) {
    return undefined;
  }
  const { attestation } = result;
  if (attestation.claimType !== mapping.claimType) return undefined;
  const role = attestation.claim[mapping.role];
  if (typeof role !== "string" || role === "") return undefined;
  let scope: string | undefined;
  if (mapping.scope !== undefined) {
    const value = attestation.claim[mapping.scope];
    if (typeof value !== "string" || value === "") return undefined;
    scope = value;
  }
  return {
    subject: attestation.subject,
    role,
    ...(scope === undefined ? {} : { scope }),
    ...(attestation.expiresAt === undefined
      ? {}
      : { expiresAt: attestation.expiresAt }),
  };
}

/** Every grant the verified attestations prove, in order. */
export function grantsFromAttestations(
  results: readonly VerifiedAttestation[],
  mapping: RoleClaimMapping,
): RoleGrant[] {
  return results.flatMap(
    (result) => grantFromAttestation(result, mapping) ?? [],
  );
}

/**
 * The reverse of `hasRole()`: every subject that holds the role (in the
 * scope, when given) right now, each once, in first-seen order. A feed uses
 * this to decide whose records to read.
 */
export function subjectsWithRole(
  grants: readonly RoleGrant[],
  query: { role: string; scope?: string; now?: number },
): string[] {
  // Same query validation as hasRole(), even when there are no grants.
  hasRole([], { ...query, subject: "did:example:validate" });
  const subjects = [...new Set(grants.map((grant) => grant?.subject))].filter(
    (subject): subject is string =>
      typeof subject === "string" && subject.length > 0,
  );
  return subjects.filter((subject) => hasRole(grants, { ...query, subject }));
}

/**
 * Every (role, scope) pair the subject holds right now, each once, in
 * first-seen order. For "what can I do?" views.
 */
export function rolesOf(
  grants: readonly RoleGrant[],
  subject: string,
  now: number = Date.now(),
): { role: string; scope?: string }[] {
  const held = new Map<string, { role: string; scope?: string }>();
  for (const grant of grants) {
    if (typeof grant !== "object" || grant === null) continue;
    if (grant.subject !== subject) continue;
    const key = `${grant.role}\u0000${grant.scope ?? ""}`;
    if (held.has(key)) continue;
    // Match this grant's own scope exactly, including "no scope".
    if (!hasRole([grant], { subject, role: grant.role, now })) continue;
    held.set(key, {
      role: grant.role,
      ...(grant.scope === undefined ? {} : { scope: grant.scope }),
    });
  }
  return [...held.values()];
}
