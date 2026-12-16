// Entry point (`atproto-roles-client`): types and pure functions that run
// anywhere, on the server and in the browser.
export { hasRole, type RoleGrant, type RoleQuery } from "./shared/has-role.ts";
export {
  grantsFromAttestations,
  rolesOf,
  subjectsWithRole,
  type RoleClaimMapping,
  type VerifiedAttestation,
} from "./shared/grants.ts";
export {
  grantsFromSpaceMembers,
  grantsFromSpaceRecords,
  type SpaceRecord,
  type SpaceRoleMapping,
} from "./shared/spaces.ts";
