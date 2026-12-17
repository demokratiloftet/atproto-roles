/**
 * React hook that fetches the signed-in user's grants from the app's
 * `createGrantsHandler` endpoint (defaults to `/api/me/grants`). Pair with
 * atproto-identity's `useSession()` to combine identity + authorization:
 *
 *   const session = useSession();
 *   const { grants } = useGrants();
 *   const canAdmin = hasRole(grants ?? [], { subject: session?.did ?? "", role: "arrangor" });
 *
 * Server-side authorization must still re-check — this hook only tells the
 * browser what to render.
 */
import { useEffect, useState } from "react";
import type { RoleGrant } from "../shared/has-role.ts";

export interface UseGrantsOptions {
  /** `/api/me/grants` by default. Override to match the app's mount path. */
  path?: string;
  /** Fetch impl; defaults to `globalThis.fetch`. Pass a custom one for tests
   *  or when calling across origins with credentials options. */
  fetch?: typeof fetch;
}

export interface GrantsState {
  /** Null while loading or on error. */
  grants: RoleGrant[] | null;
  loading: boolean;
  error: Error | undefined;
}

export function useGrants({
  path = "/api/me/grants",
  fetch: fetchImpl = globalThis.fetch,
}: UseGrantsOptions = {}): GrantsState {
  const [state, setState] = useState<GrantsState>({
    grants: null,
    loading: true,
    error: undefined,
  });

  useEffect(() => {
    const controller = new AbortController();
    setState({ grants: null, loading: true, error: undefined });
    fetchImpl(path, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`grants fetch failed: ${r.status}`);
        return (await r.json()) as unknown;
      })
      .then((body) => {
        if (controller.signal.aborted) return;
        setState({
          grants: parseGrants(body),
          loading: false,
          error: undefined,
        });
      })
      .catch((err: Error) => {
        if (controller.signal.aborted) return;
        setState({ grants: null, loading: false, error: err });
      });
    return () => controller.abort();
  }, [path, fetchImpl]);

  return state;
}

/** Parse a `createGrantsHandler` payload. Keeps only entries that match the
 *  `RoleGrant` shape; silently drops anything malformed. */
function parseGrants(body: unknown): RoleGrant[] {
  if (body === null || typeof body !== "object") return [];
  const raw = (body as { grants?: unknown }).grants;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((g: unknown) => {
    if (g === null || typeof g !== "object") return [];
    const subject = (g as { subject?: unknown }).subject;
    const role = (g as { role?: unknown }).role;
    if (typeof subject !== "string" || typeof role !== "string") return [];
    const scope = (g as { scope?: unknown }).scope;
    const expiresAt = (g as { expiresAt?: unknown }).expiresAt;
    return [
      {
        subject,
        role,
        ...(typeof scope === "string" ? { scope } : {}),
        ...(typeof expiresAt === "string" ? { expiresAt } : {}),
      },
    ];
  });
}
