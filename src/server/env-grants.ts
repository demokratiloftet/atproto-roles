/**
 * envGrantsSource — parse a `DID=role,DID=role` env value into a
 * `GrantsSource` function. Lets pilot/test environments hardcode role
 * assignments in one env variable instead of standing up an attestation
 * backend. Every pilot-stage app writes this same parser; expose it here
 * so they stop.
 *
 * Rows that do not parse (missing `=`, empty DID, role not in the allow
 * list) are silently dropped. Returns a source that answers with a
 * copy-safe empty array for unknown DIDs.
 */
import type { GrantsSource } from "./index.ts";
import type { RoleGrant } from "../shared/has-role.ts";

export interface EnvGrantsOptions {
  /**
   * Allow list of role strings. Rows whose role is not in this set are
   * dropped. Omit to accept any non-empty role string — simplest option for
   * one-off test setups; prefer the allow list for anything that outlives
   * the current sprint.
   */
  allowedRoles?: readonly string[];
  /** Separator between rows. Default `,`. */
  separator?: string;
  /** Separator between DID and role within a row. Default `=`. */
  assigner?: string;
}

/**
 * Parse an env string like `did:plc:a=arrangor,did:plc:b=trener` and return
 * the matching `GrantsSource`. An unset or empty env value returns a source
 * that answers with an empty array for every DID.
 */
export function envGrantsSource(
  value: string | undefined,
  options: EnvGrantsOptions = {},
): GrantsSource {
  const { allowedRoles, separator = ",", assigner = "=" } = options;
  const map = new Map<string, RoleGrant[]>();
  if (value) {
    for (const row of value.split(separator)) {
      const eq = row.indexOf(assigner);
      if (eq < 0) continue;
      const subject = row.slice(0, eq).trim();
      const role = row.slice(eq + 1).trim();
      if (!subject || !role) continue;
      if (allowedRoles !== undefined && !allowedRoles.includes(role)) continue;
      const existing = map.get(subject) ?? [];
      existing.push({ subject, role });
      map.set(subject, existing);
    }
  }
  return (did) => map.get(did) ?? [];
}
