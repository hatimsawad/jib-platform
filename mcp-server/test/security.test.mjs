import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidAccessToken,
  limitMcpRequestBody,
} from "../dist/src/security.js";

const token = "a".repeat(48);

test("accepts a matching bearer token", () => {
  const request = new Request("https://example.test/api/mcp", {
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(isValidAccessToken(request, token), true);
});

test("accepts case-insensitive bearer scheme and rejects a wrong token", () => {
  const request = new Request("https://example.test/api/mcp", {
    headers: { authorization: `bearer ${"b".repeat(48)}` },
  });
  assert.equal(isValidAccessToken(request, token), false);
  assert.equal(isValidAccessToken(request, "short"), false);
});

test("rejects a declared oversized body before reading it", async () => {
  const request = new Request("https://example.test/api/mcp", {
    method: "POST",
    headers: { "content-length": "70000" },
    body: "{}",
  });
  const result = await limitMcpRequestBody(request, 1024);
  assert.ok(result instanceof Response);
  assert.equal(result.status, 413);
});

test("rejects a streamed body that exceeds the byte limit", async () => {
  const request = new Request("https://example.test/api/mcp", {
    method: "POST",
    body: "x".repeat(2048),
  });
  const result = await limitMcpRequestBody(request, 1024);
  assert.ok(result instanceof Response);
  assert.equal(result.status, 413);
});

test("rebuilds an allowed request with its original body", async () => {
  const request = new Request("https://example.test/api/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: '{"jsonrpc":"2.0"}',
  });
  const result = await limitMcpRequestBody(request, 1024);
  assert.ok(result instanceof Request);
  assert.equal(await result.text(), '{"jsonrpc":"2.0"}');
});

test("rejects compressed request bodies", async () => {
  const request = new Request("https://example.test/api/mcp", {
    method: "POST",
    headers: { "content-encoding": "gzip" },
    body: "not really gzip",
  });
  const result = await limitMcpRequestBody(request);
  assert.ok(result instanceof Response);
  assert.equal(result.status, 415);
});
