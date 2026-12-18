// Covers requireRole — the "has this role? else 403" guard used by any app
// with role-gated routes. Must fail closed: a missing session, a missing
// source, or a user without the role all result in 403, not a silent allow.

import { test } from "node:test";
import assert from "node:assert/strict";
import { requireRole, type GrantsSource } from "../src/server/index.ts";

type Call = { status: number; body: unknown };

function collector(): {
  respond: (status: number, body: unknown) => void;
  calls: Call[];
} {
  const calls: Call[] = [];
  return {
    respond: (status, body) => calls.push({ status, body }),
    calls,
  };
}

const session = { did: "did:plc:alice" };
const arrangor: GrantsSource = (did) =>
  did === session.did ? [{ subject: did, role: "arrangor" }] : [];

test("allows when the user has the required role", async () => {
  const { respond, calls } = collector();
  const result = await requireRole(session, arrangor, "arrangor", respond);
  assert.equal(result, session);
  assert.equal(calls.length, 0);
});

test("writes 403 and returns undefined when session is missing", async () => {
  const { respond, calls } = collector();
  const result = await requireRole(undefined, arrangor, "arrangor", respond);
  assert.equal(result, undefined);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.status, 403);
});

test("writes 403 and returns undefined when the user lacks the role", async () => {
  const { respond, calls } = collector();
  const result = await requireRole(session, arrangor, "superadmin", respond);
  assert.equal(result, undefined);
  assert.equal(calls[0]?.status, 403);
});

test("writes 403 when source is undefined — fail closed, not silent allow", async () => {
  // Wiring a GrantsSource is easy to forget; the toolkit must not treat
  // "missing source" as "everyone has all roles".
  const { respond, calls } = collector();
  const result = await requireRole(session, undefined, "arrangor", respond);
  assert.equal(result, undefined);
  assert.equal(calls[0]?.status, 403);
});

test("awaits async GrantsSource implementations", async () => {
  const async: GrantsSource = async (did) => [
    { subject: did, role: "arrangor" },
  ];
  const { respond, calls } = collector();
  const result = await requireRole(session, async, "arrangor", respond);
  assert.equal(result, session);
  assert.equal(calls.length, 0);
});

test("uses session.did as both the subject and the source lookup key", async () => {
  // Protects against a subtle bug where the role check uses a different
  // DID than the source query — attackers could then satisfy the role
  // check against someone else's grants.
  let queried: string | undefined;
  const source: GrantsSource = (did) => {
    queried = did;
    return [{ subject: "did:plc:other", role: "arrangor" }];
  };
  const { respond, calls } = collector();
  await requireRole(session, source, "arrangor", respond);
  assert.equal(queried, session.did);
  // The role existed in the returned grants, but the subject mismatch means
  // hasRole returns false — denied.
  assert.equal(calls[0]?.status, 403);
});
