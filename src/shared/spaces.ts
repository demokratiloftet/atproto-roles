import type { RoleGrant } from "./has-role.ts";

// Spaces (https://atproto.com/guides/spaces) give yes/no membership: "an
// account is either in a Space or not". Roles are left to the app. These
// helpers turn what an app reads from a space into `RoleGrant`s, so
// `hasRole()` answers for space members and space-held roles the same way it
// does for attestations. Reading the space (for example with @atproto/lex-space)
// stays in the app: this package does no I/O and has no spaces dependency.

/** The parts of a space URI: `at:space/{authority}/{type}/{key}`. */
type SpaceId = { authority: string; type: string; key: string };

const PREFIX = "at:space/";
const DID = /^did:[a-z]+:[A-Za-z0-9._:%-]+$/;
const NSID = /^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z0-9-]+)+$/;
const SEGMENT = /^[A-Za-z0-9._:~-]{1,512}$/;

/** Splits a space URI (`at:space/{authority}/{type}/{key}`), or returns undefined. */
function parseSpaceUri(uri: unknown): SpaceId | undefined {
  if (typeof uri !== "string" || !uri.startsWith(PREFIX)) return undefined;
  const parts = uri.slice(PREFIX.length).split("/");
  if (parts.length !== 3) return undefined;
  const [authority = "", type = "", key = ""] = parts;
  if (!DID.test(authority) || !NSID.test(type) || !SEGMENT.test(key)) {
    return undefined;
  }
  return { authority, type, key };
}

function requireSpace(space: unknown): SpaceId {
  const parsed = parseSpaceUri(space);
  if (parsed === undefined) {
    throw new TypeError(
      "space must be a space URI: at:space/{authority}/{type}/{key}",
    );
  }
  return parsed;
}

const spaceUriOf = ({ authority, type, key }: SpaceId) =>
  `${PREFIX}${authority}/${type}/${key}`;

/**
 * One `member` grant per member of a space, with the space URI as scope. `members` are the DIDs the app read as the space's current
 * members; entries that are not DIDs are skipped, and each DID is granted
 * once. Throws if `space` is not a space URI (`at:space/{authority}/{type}/{key}`).
 */
export function grantsFromSpaceMembers(
  members: readonly string[],
  options: { space: string },
): RoleGrant[] {
  const space = requireSpace(options.space);
  const role = "member";
  const scope = spaceUriOf(space);
  return [...new Set(members)]
    .filter((did) => typeof did === "string" && DID.test(did))
    .map((subject) => ({ subject, role, scope }));
}

/**
 * A record read from a space, as `@atproto/lex-space` yields it (for example
 * from `allRecords()`): the repo (account) that wrote it, its collection and
 * its value. Extra fields such as `rkey` or `valid` are ignored.
 */
export type SpaceRecord = { repo: string; collection: string; record: unknown };

/** The space the records were read from, and where its role records keep what. */
export interface SpaceRoleMapping {
  /** URI of the space the records were read from: the scope of every grant. */
  space: string;
  /** Collection NSID of the app's role-assignment records. */
  collection: string;
  /** Field holding the DID the role is for. */
  subject: string;
  /** Field holding the role name. */
  role: string;
}

/**
 * The grants that role-assignment records in a space prove.
 *
 * Every member writes to their own repo in a space, so anyone could write a
 * record naming themselves coach. Only records whose `repo` is the space's
 * authority count; every other record is skipped. Every grant is scoped to
 * `mapping.space`, never to anything in the record. Records from another
 * collection, with a subject that is not a DID, or with an empty role are
 * skipped too. Throws if `mapping.space` is not a space URI.
 */
export function grantsFromSpaceRecords(
  records: readonly SpaceRecord[],
  mapping: SpaceRoleMapping,
): RoleGrant[] {
  const space = requireSpace(mapping.space);
  const scope = spaceUriOf(space);
  return records.flatMap((entry): RoleGrant[] => {
    if (typeof entry !== "object" || entry === null) return [];
    if (entry.repo !== space.authority) return [];
    if (entry.collection !== mapping.collection) return [];
    const value = entry.record;
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return [];
    }
    const fields = value as Record<string, unknown>;
    const subject = fields[mapping.subject];
    const role = fields[mapping.role];
    if (typeof subject !== "string" || !DID.test(subject)) return [];
    if (typeof role !== "string" || role === "") return [];
    return [
      {
        subject,
        role,
        scope,
      },
    ];
  });
}
