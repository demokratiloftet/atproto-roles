/**
 * requireRole — role-check guard for HTTP handlers. Every app with
 * role-gated routes writes the same ~20-line helper; expose it here so
 * they stop.
 *
 * Returns the session when the user holds the required role, otherwise
 * writes a 403 and returns undefined. Shape lets the caller skip
 * optional-chaining after an allow:
 *
 *   const admin = await requireRole(session, source, "admin", respond);
 *   if (!admin) return;
 *   use(admin.did);  // narrowed to non-undefined
 */
import { hasRole, type RoleGrant } from "../shared/has-role.ts";
import type { GrantsSource } from "./index.ts";

/**
 * Enforce that the signed-in user holds `role`. Writes a 403 and returns
 * `undefined` when the user is missing or lacks the role; returns the
 * session otherwise. Session.did is used as both subject identity and the
 * grant query key.
 *
 * `source` may be undefined — treated as "no grants for anyone", so every
 * request is denied. This lets apps fail-closed when a GrantsSource is not
 * wired up.
 */
export async function requireRole<T extends { did: string }>(
  session: T | undefined,
  source: GrantsSource | undefined,
  role: string,
  respond: (status: number, body: unknown) => void,
): Promise<T | undefined> {
  if (!session) {
    respond(403, { error: "Not allowed" });
    return undefined;
  }
  const grants: RoleGrant[] = await Promise.resolve(
    source?.(session.did) ?? [],
  );
  if (!hasRole(grants, { subject: session.did, role })) {
    respond(403, { error: "Not allowed" });
    return undefined;
  }
  return session;
}
