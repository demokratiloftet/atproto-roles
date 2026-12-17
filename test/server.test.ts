import { test } from "node:test";
import assert from "node:assert/strict";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createGrantsHandler } from "../src/server/index.ts";

/** Minimal stand-in for Node's IncomingMessage — the handler only reads nothing
 *  from it directly; the subject comes from `getSubject`. */
function mockReq(): IncomingMessage {
  return {} as IncomingMessage;
}

/** Captures what the handler writes so tests can assert on the response. */
function mockRes(): {
  res: ServerResponse;
  status?: number;
  headers?: Record<string, unknown>;
  body?: string;
} {
  const capture: {
    res: ServerResponse;
    status?: number;
    headers?: Record<string, unknown>;
    body?: string;
  } = {} as never;
  const res = {
    writeHead(status: number, headers: Record<string, unknown>) {
      capture.status = status;
      capture.headers = headers;
      return this;
    },
    end(body?: string) {
      capture.body = body;
      return this;
    },
  } as unknown as ServerResponse;
  capture.res = res;
  return capture;
}

test("createGrantsHandler responds 200 with the grants the source returns", async () => {
  const handler = createGrantsHandler({
    getSubject: () => "did:plc:abc",
    source: (did) => [{ subject: did, role: "arrangor" }],
  });

  const out = mockRes();
  await handler(mockReq(), out.res);

  assert.equal(out.status, 200);
  assert.deepEqual(JSON.parse(out.body ?? ""), {
    grants: [{ subject: "did:plc:abc", role: "arrangor" }],
  });
});

test("createGrantsHandler responds 401 when getSubject returns nothing", async () => {
  const handler = createGrantsHandler({
    getSubject: () => null,
    source: () => [],
  });

  const out = mockRes();
  await handler(mockReq(), out.res);

  assert.equal(out.status, 401);
  assert.match(out.body ?? "", /Authentication required/);
});

test("createGrantsHandler accepts an async getSubject", async () => {
  const handler = createGrantsHandler({
    getSubject: async () => "did:plc:abc",
    source: () => [],
  });

  const out = mockRes();
  await handler(mockReq(), out.res);

  assert.equal(out.status, 200);
  assert.deepEqual(JSON.parse(out.body ?? ""), { grants: [] });
});

test("createGrantsHandler responds 500 when source throws", async () => {
  const handler = createGrantsHandler({
    getSubject: () => "did:plc:abc",
    source: () => {
      throw new Error("source went boom");
    },
  });

  const out = mockRes();
  await handler(mockReq(), out.res);

  assert.equal(out.status, 500);
  assert.match(out.body ?? "", /Could not load grants/);
});
