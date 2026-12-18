/**
 * Server-side plumbing for serving role grants over HTTP.
 *
 * `createGrantsHandler` returns a Node http handler that, given a
 * `GrantsSource` (how the app produces grants for a given DID — env map,
 * attestations, OIDC claims, whatever) and a way to resolve the subject
 * from the request, replies with `{ grants: RoleGrant[] }`.
 *
 * The handler is the opt-in way to expose grants; the pure interpretation
 * API (`hasRole`, `grantsFromAttestations`, …) lives in the root export
 * and works anywhere without pulling this in.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { RoleGrant } from "../shared/has-role.ts";

/**
 * Called with a signed-in user's DID. Apps compose this however they like —
 * read an env map, verify attestations, derive from OIDC claims, hit a cache.
 * Return an empty array for users with no grants.
 */
export type GrantsSource = (did: string) => RoleGrant[] | Promise<RoleGrant[]>;

export interface CreateGrantsHandlerOptions {
  /**
   * Resolve the subject DID from the incoming request. Return null/undefined
   * for unauthenticated requests — the handler will respond 401. Apps usually
   * bridge from their own session type (`auth.service.current(req)?.did`).
   */
  getSubject: (
    req: IncomingMessage,
  ) => string | null | undefined | Promise<string | null | undefined>;
  source: GrantsSource;
}

/**
 * Returns a Node http handler. Wire into whichever route the app wants to
 * expose grants at (`GET /api/me/grants`, `/auth/grants`, etc.). Responds:
 *   200 `{ grants }`        on success
 *   401 `{ error }`         when getSubject returns nothing
 *   500 `{ error }`         when the source throws
 */
export function createGrantsHandler(
  options: CreateGrantsHandlerOptions,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async function handle(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    const subject = await options.getSubject(req);
    if (!subject) {
      send(res, 401, { error: "Authentication required" });
      return;
    }
    try {
      const grants = await options.source(subject);
      send(res, 200, { grants });
    } catch (err) {
      console.error("grants source failed:", err);
      send(res, 500, { error: "Could not load grants" });
    }
  };
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
}

export { envGrantsSource, type EnvGrantsOptions } from "./env-grants.ts";
export { requireRole } from "./require-role.ts";
