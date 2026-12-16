import assert from "node:assert/strict";
import { test } from "node:test";
// Not exported: grantsFromAttestations is the public way in.
import { grantFromAttestation } from "../src/shared/grants.ts";
import {
  grantsFromAttestations,
  rolesOf,
  subjectsWithRole,
  type RoleGrant,
  type VerifiedAttestation,
} from "../src/index.ts";

const now = Date.parse("2026-06-01T00:00:00.000Z");
const alice = "did:plc:examplealice";
const bob = "did:plc:examplebob";
const mapping = { claimType: "org.example.role", role: "role", scope: "org" };

function verified(
  claim: Record<string, unknown>,
  overrides: { claimType?: string; subject?: string; expiresAt?: string } = {},
): VerifiedAttestation {
  return {
    valid: true,
    attestation: {
      subject: overrides.subject ?? alice,
      claimType: overrides.claimType ?? mapping.claimType,
      claim,
      expiresAt: overrides.expiresAt ?? "2026-07-01T00:00:00.000Z",
    },
  };
}

test("grantFromAttestation maps a valid role claim to a grant", () => {
  assert.deepEqual(
    grantFromAttestation(verified({ role: "coach", org: "fjord" }), mapping),
    {
      subject: alice,
      role: "coach",
      scope: "fjord",
      expiresAt: "2026-07-01T00:00:00.000Z",
    },
  );
  assert.deepEqual(
    grantFromAttestation(verified({ role: "coach" }), {
      claimType: mapping.claimType,
      role: "role",
    }),
    {
      subject: alice,
      role: "coach",
      expiresAt: "2026-07-01T00:00:00.000Z",
    },
  );
});

test("grantFromAttestation refuses anything not proven", () => {
  const claim = { role: "coach", org: "fjord" };
  assert.equal(grantFromAttestation({ valid: false }, mapping), undefined);
  assert.equal(
    grantFromAttestation(
      verified(claim, { claimType: "org.example.other" }),
      mapping,
    ),
    undefined,
  );
  assert.equal(
    grantFromAttestation(verified({ role: "coach" }), mapping),
    undefined,
  );
  assert.equal(
    grantFromAttestation(verified({ role: "", org: "fjord" }), mapping),
    undefined,
  );
  assert.equal(
    grantFromAttestation(verified({ role: 7, org: "fjord" }), mapping),
    undefined,
  );
  assert.equal(
    grantFromAttestation(null as unknown as VerifiedAttestation, mapping),
    undefined,
  );
});

test("grantsFromAttestations keeps only proven grants", () => {
  const grants = grantsFromAttestations(
    [
      verified({ role: "coach", org: "fjord" }),
      { valid: false },
      verified({ role: "leader", org: "fjord" }, { subject: bob }),
    ],
    mapping,
  );
  assert.deepEqual(
    grants.map((g) => [g.subject, g.role]),
    [
      [alice, "coach"],
      [bob, "leader"],
    ],
  );
});

test("subjectsWithRole lists each current holder once, by scope", () => {
  const grants: RoleGrant[] = [
    { subject: alice, role: "coach", scope: "fjord" },
    { subject: alice, role: "coach", scope: "fjord" },
    { subject: bob, role: "coach", scope: "marka" },
    {
      subject: bob,
      role: "coach",
      scope: "fjord",
      expiresAt: "2026-05-01T00:00:00.000Z",
    },
  ];
  assert.deepEqual(
    subjectsWithRole(grants, { role: "coach", scope: "fjord", now }),
    [alice],
  );
  assert.deepEqual(subjectsWithRole(grants, { role: "coach", now }), [
    alice,
    bob,
  ]);
  assert.deepEqual(subjectsWithRole([], { role: "coach", now }), []);
  assert.throws(() => subjectsWithRole(grants, { role: "" }), TypeError);
});

test("rolesOf lists current (role, scope) pairs once", () => {
  const grants: RoleGrant[] = [
    { subject: bob, role: "coach", scope: "fjord" },
    { subject: bob, role: "coach", scope: "fjord" },
    { subject: bob, role: "member" },
    {
      subject: bob,
      role: "leader",
      scope: "fjord",
      expiresAt: "2026-05-01T00:00:00.000Z",
    },
    { subject: alice, role: "leader", scope: "fjord" },
  ];
  assert.deepEqual(rolesOf(grants, bob, now), [
    { role: "coach", scope: "fjord" },
    { role: "member" },
  ]);
  assert.deepEqual(rolesOf(grants, "did:plc:nobody", now), []);
});
