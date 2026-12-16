import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  grantsFromAttestations,
  grantsFromSpaceMembers,
  grantsFromSpaceRecords,
  hasRole,
  rolesOf,
  subjectsWithRole,
  type SpaceRecord,
  type VerifiedAttestation,
} from "../src/index.ts";

// All synthetic. The organiser's account is the space authority.
const organiser = "did:plc:exampleorganiser";
const coach = "did:plc:examplecoach";
const player = "did:plc:exampleplayer";
const parent = "did:plc:exampleparent";
const space = `at:space/${organiser}/org.example.tournament/cup-2027`;
const otherSpace = `at:space/${organiser}/org.example.tournament/cup-2028`;
const now = Date.parse("2027-06-01T00:00:00.000Z");

const mapping = {
  space,
  collection: "org.example.tournament.role",
  subject: "subject",
  role: "role",
};

/** A record as allRecords() yields it, written by `repo` (default: the authority). */
function roleRecord(
  record: unknown,
  { repo = organiser, collection = mapping.collection } = {},
): SpaceRecord {
  return { repo, collection, record };
}

describe("grantsFromSpaceMembers", () => {
  test("grants each member the member role, scoped to the space", () => {
    assert.deepEqual(grantsFromSpaceMembers([coach, player], { space }), [
      { subject: coach, role: "member", scope: space },
      { subject: player, role: "member", scope: space },
    ]);
  });

  test("skips entries that are not DIDs and lists each DID once", () => {
    assert.deepEqual(
      grantsFromSpaceMembers([coach, "coach.test", "", coach], { space }),
      [{ subject: coach, role: "member", scope: space }],
    );
  });

  test("throws for something that is not a space URI", () => {
    for (const bad of [
      "",
      "at://did:plc:x/app.bsky.feed.post/1",
      `at:space/not-a-did/org.example.tournament/cup`,
      `${space}/${coach}/org.example.tournament.role/r1`,
    ]) {
      assert.throws(
        () => grantsFromSpaceMembers([coach], { space: bad }),
        TypeError,
        bad,
      );
    }
  });
});

describe("grantsFromSpaceRecords", () => {
  test("turns an authority-written record into a grant scoped to the space", () => {
    assert.deepEqual(
      grantsFromSpaceRecords(
        [roleRecord({ subject: player, role: "player" })],
        mapping,
      ),
      [{ subject: player, role: "player", scope: space }],
    );
  });

  test("ignores records written by anyone but the authority", () => {
    // A player writing "I am coach" into their own repo in the space.
    const forged = roleRecord(
      { subject: player, role: "coach" },
      { repo: player },
    );
    assert.deepEqual(grantsFromSpaceRecords([forged], mapping), []);
  });

  test("the authority comes from the space URI, so another space's owner counts for nothing", () => {
    const otherOwner = "did:plc:exampleotherowner";
    const fromOtherOwner = roleRecord(
      { subject: player, role: "coach" },
      { repo: otherOwner },
    );
    assert.deepEqual(grantsFromSpaceRecords([fromOtherOwner], mapping), []);
    assert.deepEqual(
      grantsFromSpaceRecords([fromOtherOwner], {
        ...mapping,
        space: `at:space/${otherOwner}/org.example.tournament/cup-2028`,
      }),
      [
        {
          subject: player,
          role: "coach",
          scope: `at:space/${otherOwner}/org.example.tournament/cup-2028`,
        },
      ],
    );
  });

  test("scopes every grant to the given space, never to the record's content", () => {
    const [grant] = grantsFromSpaceRecords(
      [roleRecord({ subject: player, role: "player", scope: otherSpace })],
      mapping,
    );
    assert.equal(grant?.scope, space);
  });

  test("skips other collections and malformed records", () => {
    const records: SpaceRecord[] = [
      roleRecord(
        { subject: player, role: "player" },
        { collection: "org.example.tournament.post" },
      ),
      roleRecord({ subject: "player.test", role: "player" }),
      roleRecord({ subject: player, role: "" }),
      roleRecord({ subject: player }),
      roleRecord(["not", "an", "object"]),
      roleRecord(null),
      null as unknown as SpaceRecord,
    ];
    assert.deepEqual(grantsFromSpaceRecords(records, mapping), []);
  });

  test("ignores extra fields such as rkey and valid", () => {
    const entry = {
      ...roleRecord({ subject: player, role: "player" }),
      rkey: "3n4moxbwik225", // gitleaks:allow (synthetic record key)
      valid: true,
    };
    assert.deepEqual(grantsFromSpaceRecords([entry], mapping), [
      { subject: player, role: "player", scope: space },
    ]);
  });

  test("throws for a space that is not a space URI", () => {
    assert.throws(
      () => grantsFromSpaceRecords([], { ...mapping, space: "at://did:plc:x" }),
      TypeError,
    );
  });
});

describe("a tournament with all three sources", () => {
  // Public signed attestations: the coach's club role.
  const attested: VerifiedAttestation[] = [
    {
      valid: true,
      attestation: {
        subject: coach,
        claimType: "no.nif.clubRole",
        claim: { role: "coach", orgId: "fjord" },
        expiresAt: "2027-12-31T00:00:00Z",
      },
    },
  ];
  const grants = [
    ...grantsFromAttestations(attested, {
      claimType: "no.nif.clubRole",
      role: "role",
      scope: "orgId",
    }),
    ...grantsFromSpaceMembers([organiser, coach, player, parent], { space }),
    ...grantsFromSpaceRecords(
      [
        roleRecord({ subject: player, role: "player" }),
        roleRecord({ subject: parent, role: "parent" }),
        // Forged: written by the coach, not the authority, so ignored.
        roleRecord({ subject: organiser, role: "coach" }, { repo: coach }),
      ],
      mapping,
    ),
  ];

  test("hasRole answers across sources", () => {
    assert.equal(
      hasRole(grants, { subject: coach, role: "coach", scope: "fjord", now }),
      true,
    );
    assert.equal(
      hasRole(grants, { subject: parent, role: "member", scope: space, now }),
      true,
    );
    assert.equal(
      hasRole(grants, { subject: player, role: "player", scope: space, now }),
      true,
    );
    assert.equal(
      hasRole(grants, { subject: organiser, role: "coach", now }),
      false,
    );
  });

  test("subjectsWithRole and rolesOf see every source", () => {
    assert.deepEqual(
      subjectsWithRole(grants, { role: "member", scope: space, now }),
      // First-seen order across all grants: the coach's attestation is first.
      [coach, organiser, player, parent],
    );
    assert.deepEqual(rolesOf(grants, coach, now), [
      { role: "coach", scope: "fjord" },
      { role: "member", scope: space },
    ]);
  });
});
