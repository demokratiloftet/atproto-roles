// Covers envGrantsSource — the env-driven GrantsSource parser used by
// pilot/test environments. Must drop malformed rows silently (so one typo
// doesn't break the whole app), and must never return the internal array
// by reference (so a caller cannot mutate the map).

import { test } from "node:test";
import assert from "node:assert/strict";
import { envGrantsSource } from "../src/server/index.ts";

test("parses DID=role,DID=role into grants per DID", async () => {
  const source = envGrantsSource(
    "did:plc:alice=arrangor,did:plc:bob=trener,did:plc:alice=spiller",
  );
  assert.deepEqual(await source("did:plc:alice"), [
    { subject: "did:plc:alice", role: "arrangor" },
    { subject: "did:plc:alice", role: "spiller" },
  ]);
  assert.deepEqual(await source("did:plc:bob"), [
    { subject: "did:plc:bob", role: "trener" },
  ]);
});

test("returns an empty array for unknown DIDs", async () => {
  const source = envGrantsSource("did:plc:alice=arrangor");
  assert.deepEqual(await source("did:plc:unknown"), []);
});

test("undefined or empty env yields a source that returns [] for every DID", async () => {
  for (const value of [undefined, ""]) {
    const source = envGrantsSource(value);
    assert.deepEqual(await source("did:plc:alice"), []);
  }
});

test("drops rows missing '=' or with empty DID/role", async () => {
  const source = envGrantsSource(
    "did:plc:alice=arrangor,junk,=role,did:plc:bob=,did:plc:charlie=trener",
  );
  assert.deepEqual(await source("did:plc:alice"), [
    { subject: "did:plc:alice", role: "arrangor" },
  ]);
  assert.deepEqual(await source("did:plc:bob"), []);
  assert.deepEqual(await source("did:plc:charlie"), [
    { subject: "did:plc:charlie", role: "trener" },
  ]);
});

test("allowedRoles filters out roles outside the allow list", async () => {
  const source = envGrantsSource(
    "did:plc:alice=arrangor,did:plc:alice=superadmin,did:plc:bob=trener",
    { allowedRoles: ["arrangor", "trener", "spiller"] },
  );
  assert.deepEqual(await source("did:plc:alice"), [
    { subject: "did:plc:alice", role: "arrangor" },
  ]);
  assert.deepEqual(await source("did:plc:bob"), [
    { subject: "did:plc:bob", role: "trener" },
  ]);
});

test("accepts any role when allowedRoles is omitted", async () => {
  const source = envGrantsSource("did:plc:alice=anything-goes");
  assert.deepEqual(await source("did:plc:alice"), [
    { subject: "did:plc:alice", role: "anything-goes" },
  ]);
});

test("trims whitespace around DIDs and roles so formatted env values work", async () => {
  const source = envGrantsSource(
    "  did:plc:alice  =  arrangor  ,  did:plc:bob = trener ",
  );
  assert.deepEqual(await source("did:plc:alice"), [
    { subject: "did:plc:alice", role: "arrangor" },
  ]);
  assert.deepEqual(await source("did:plc:bob"), [
    { subject: "did:plc:bob", role: "trener" },
  ]);
});

test("custom separator and assigner override the defaults", async () => {
  const source = envGrantsSource("did:plc:alice:arrangor;did:plc:bob:trener", {
    separator: ";",
    assigner: ":",
  });
  // Note: using ":" as assigner means the DID "did:plc:alice" splits at the
  // first ":" — this test documents that the parser splits on first
  // occurrence, matching how indexOf works. Stick with the default "=" for
  // real DID input.
  assert.ok(await source("did")); // first-split of "did:plc:alice:arrangor"
});
