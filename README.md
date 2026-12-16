# atproto-roles-client

Role checks for AT Protocol apps: `hasRole()`, on the server or in the browser. It turns what an app has already verified (signed attestations from
`atproto-attestations`, and members and role records read from a
[space](https://atproto.com/guides/spaces)) into one list of role grants. It does no I/O.

## Development

After `git clone`, run `pnpm setup` once. It turns on the Git hooks and installs dependencies.

## Installing in an app

The package is not published to a registry. Apps install it from Git, pinned to a commit:

```json
"atproto-roles-client": "github:demokratiloftet/atproto-roles-client#<commit sha>"
```

`dist/` is not in Git. When pnpm installs the package, it runs `prepare`, which builds `dist/`.
pnpm only runs it for packages the app allows, so add the package to `allowBuilds` in the app's
`pnpm-workspace.yaml`:

```yaml
allowBuilds:
  atproto-roles-client@https://codeload.github.com/demokratiloftet/atproto-roles-client/tar.gz/<commit sha>: true
```

To upgrade, change the sha in both places and run `pnpm install`.

## What it contains

One entry point, `atproto-roles-client`, with types and pure functions that run anywhere. It has
no runtime dependencies. The source is in `src/shared/`, following the layout of the other
toolkit libraries, so a browser or server entry point can be added next to it when an app needs
one.

## Checking a role

`hasRole()` answers whether an account holds a role among grants the app has already verified. Signature checks stay in `atproto-attestations`.

```ts
import { hasRole } from "atproto-roles-client";

const allowed = hasRole(grants, {
  subject: "did:plc:example",
  role: "coach",
  scope: "fjord",
});
```

Subject and role must match exactly. `scope` is compared only when the query includes it. `expiresAt`, when present on a grant, must be strictly after `now` (default `Date.now()`). A grant without `expiresAt` is treated as already checked for time. Anything else returns false.

**This is not access control in the browser.** A check there decides what the page shows.
Anything a server must protect has to be checked on the server.

## From attestations to grants

`hasRole()` takes grants the app has already verified. To build them from
`atproto-attestations`, verify each record there, then map the results:

```ts
import { grantsFromAttestations, hasRole } from "atproto-roles-client";

// results: the verifier's output, one per attestation record
const grants = grantsFromAttestations(results, {
  claimType: "no.nif.clubRole",
  role: "role", // claim field holding the role
  scope: "orgId", // claim field holding the scope (optional)
});
```

Only `valid` results of the mapped claim type with a non-empty string role
(and scope, when mapped) become grants; the attestation's `expiresAt` is kept.
The input type is structural, so this package does not depend on the verifier.

## Spaces

[Spaces](https://atproto.com/guides/spaces) hold private data that only members can read.
A space only says whether an account is in it; roles such as coach, player or parent are up to
the app. These two functions turn what the app reads from a space into grants, so `hasRole()`
works the same for space members, roles kept privately in a space, and signed attestations:

```ts
import {
  grantsFromAttestations,
  grantsFromSpaceMembers,
  grantsFromSpaceRecords,
} from "atproto-roles-client";

const space = "at:space/did:plc:organiser/org.example.tournament/cup-2027";

const grants = [
  // Public, signed: club roles such as coach.
  ...grantsFromAttestations(results, {
    claimType: "no.nif.clubRole",
    role: "role",
    scope: "orgId",
  }),
  // Everyone in the space gets `member`, scoped to the space.
  ...grantsFromSpaceMembers(memberDids, { space }),
  // Private role assignments the organiser wrote into the space.
  // `records`: what `space.allRecords()` from @atproto/lex-space yields.
  ...grantsFromSpaceRecords(records, {
    space,
    collection: "org.example.tournament.role",
    subject: "subject", // field holding the DID
    role: "role", // field holding the role
  }),
];

hasRole(grants, { subject: did, role: "player", scope: space });
```

- **Only the space's authority can assign roles.** Every member writes to their own repo in the
  space, so anyone could write a record naming themselves coach. `grantsFromSpaceRecords` keeps
  only records whose `repo` is the authority (the DID in `space`) and skips the rest.
- **A role in a space only counts in that space.** Every grant is scoped to `space`, never to
  anything inside the record.
- **Reading the space is the app's job**, for example with `@atproto/lex-space` on the server.
  Pass the members' DIDs, and the records as `allRecords()` yields them (`{ repo, collection,
record }`; other fields are ignored). This package does no I/O and does not depend on the
  spaces SDK.
- **Spaces are access control, not encryption**, and signed attestations stay public. Keep a
  role in a space when the role itself is private, for example that a minor plays in a team.

## Reverse lookups

```ts
import { rolesOf, subjectsWithRole } from "atproto-roles-client";

// Who may post in fjord right now? E.g. whose records a feed should read.
subjectsWithRole(grants, { role: "coach", scope: "fjord" });

// What does this account hold right now? E.g. for a "what can I do" view.
rolesOf(grants, "did:plc:example"); // [{ role: "coach", scope: "fjord" }]
```

Both use `hasRole()` for every decision, so matching and expiry rules are the
same. Each subject or (role, scope) pair is listed once, in first-seen order.
