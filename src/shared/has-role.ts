/**
 * A role grant the caller has already verified.
 * Signature, issuer trust and revocation stay in `atproto-attestations`.
 */
export interface RoleGrant {
  subject: string;
  role: string;
  /** Organisation or other boundary. Compared only when the query sets `scope`. */
  scope?: string;
  /**
   * ISO-8601 expiry. When present, the grant counts only while it is strictly
   * after `now`. When absent, the caller has already checked the time window.
   */
  expiresAt?: string;
}

export interface RoleQuery {
  subject: string;
  role: string;
  scope?: string;
  /** Unix time in milliseconds. Defaults to `Date.now()`. */
  now?: number;
}

/**
 * True when any grant is for this subject and role.
 * Subject, role and scope match exactly, including case. A grant that is
 * missing, expired or for someone else does not match.
 */
export function hasRole(
  grants: readonly RoleGrant[],
  query: RoleQuery,
): boolean {
  if (!Array.isArray(grants)) {
    throw new TypeError("grants must be an array");
  }
  if (!isQuery(query)) {
    throw new TypeError(
      "query needs a non-empty subject and role, an optional non-empty scope, and a finite now",
    );
  }
  const now = query.now ?? Date.now();
  return grants.some((grant) => grantMatches(grant, query, now));
}

function isQuery(query: RoleQuery): boolean {
  if (typeof query !== "object" || query === null) return false;
  if (!nonEmpty(query.subject) || !nonEmpty(query.role)) return false;
  if (query.scope !== undefined && !nonEmpty(query.scope)) return false;
  if (query.now !== undefined && !Number.isFinite(query.now)) return false;
  return true;
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function grantMatches(
  grant: RoleGrant,
  query: RoleQuery,
  now: number,
): boolean {
  if (typeof grant !== "object" || grant === null) return false;
  if (grant.subject !== query.subject || grant.role !== query.role) {
    return false;
  }
  if (query.scope !== undefined && grant.scope !== query.scope) return false;
  if (grant.expiresAt === undefined) return true;
  if (typeof grant.expiresAt !== "string") return false;
  const expiresAt = Date.parse(grant.expiresAt);
  return Number.isFinite(expiresAt) && expiresAt > now;
}
