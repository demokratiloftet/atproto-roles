import assert from "node:assert/strict";
import { test } from "node:test";
import { hasRole, type RoleGrant } from "../src/index.ts";

const now = Date.parse("2026-06-01T00:00:00.000Z");
const subject = "did:plc:examplealice";

function grant(overrides: Partial<RoleGrant> = {}): RoleGrant {
  return {
    subject,
    role: "coach",
    scope: "fjord",
    expiresAt: "2026-07-01T00:00:00.000Z",
    ...overrides,
  };
}

test("matches subject and role exactly", () => {
  assert.equal(hasRole([grant()], { subject, role: "coach", now }), true);
  assert.equal(
    hasRole([grant()], { subject: "did:plc:examplebob", role: "coach", now }),
    false,
  );
  assert.equal(hasRole([grant()], { subject, role: "Coach", now }), false);
  assert.equal(hasRole([grant()], { subject, role: "leader", now }), false);
});

test("compares scope only when the query sets it", () => {
  const grants = [grant({ scope: "fjord" })];
  assert.equal(hasRole(grants, { subject, role: "coach", now }), true);
  assert.equal(
    hasRole(grants, { subject, role: "coach", scope: "fjord", now }),
    true,
  );
  assert.equal(
    hasRole(grants, { subject, role: "coach", scope: "marka", now }),
    false,
  );
  assert.equal(
    hasRole([grant({ scope: undefined })], {
      subject,
      role: "coach",
      scope: "fjord",
      now,
    }),
    false,
  );
});

test("treats expiry as already checked unless expiresAt is present", () => {
  assert.equal(
    hasRole([grant({ expiresAt: undefined })], { subject, role: "coach", now }),
    true,
  );
  assert.equal(
    hasRole([grant({ expiresAt: "2026-06-01T00:00:00.000Z" })], {
      subject,
      role: "coach",
      now,
    }),
    false,
  );
  assert.equal(
    hasRole([grant({ expiresAt: "2026-05-01T00:00:00.000Z" })], {
      subject,
      role: "coach",
      now,
    }),
    false,
  );
  assert.equal(
    hasRole([grant({ expiresAt: "not-a-date" })], {
      subject,
      role: "coach",
      now,
    }),
    false,
  );
  const expired = grant({ expiresAt: "2026-01-01T00:00:00.000Z" });
  assert.equal(
    hasRole([expired, grant()], { subject, role: "coach", now }),
    true,
  );
});

test("skips unusable grants and rejects an empty list", () => {
  const unusable = [null, "coach", { role: "coach" }] as unknown as RoleGrant[];
  assert.equal(hasRole(unusable, { subject, role: "coach", now }), false);
  assert.equal(
    hasRole([...unusable, grant()], { subject, role: "coach", now }),
    true,
  );
  assert.equal(hasRole([], { subject, role: "coach", now }), false);
});

test("rejects a query that cannot be checked", () => {
  const grants = [grant()];
  assert.throws(
    () => hasRole(grants, { subject: "", role: "coach" }),
    TypeError,
  );
  assert.throws(() => hasRole(grants, { subject, role: "" }), TypeError);
  assert.throws(
    () => hasRole(grants, { subject, role: "coach", scope: "" }),
    TypeError,
  );
  assert.throws(
    () => hasRole(grants, { subject, role: "coach", now: Number.NaN }),
    TypeError,
  );
  assert.throws(
    () =>
      hasRole(undefined as unknown as RoleGrant[], { subject, role: "coach" }),
    TypeError,
  );
});
