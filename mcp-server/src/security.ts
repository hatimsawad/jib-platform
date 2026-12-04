import { timingSafeEqual } from "node:crypto";

export const MAX_MCP_REQUEST_BYTES = 64 * 1024;

export function isValidAccessToken(request: Request, expected: string): boolean {
  const authorization = request.headers.get("authorization") ?? "";
  const separator = authorization.indexOf(" ");
  if (separator < 1) return false;

  const scheme = authorization.slice(0, separator);
  const supplied = authorization.slice(separator + 1).trim();
  if (scheme.toLowerCase() !== "bearer" || !supplied || supplied.includes(" ")) {
    return false;
  }
  if (expected.length < 32) return false;

  const suppliedBytes = Buffer.from(supplied);
  const expectedBytes = Buffer.from(expected);
  return suppliedBytes.length === expectedBytes.length &&
    timingSafeEqual(suppliedBytes, expectedBytes);
}

/**
 * Bound the incoming body before the MCP framework parses JSON.
 * Returns a 413/400/415 response when the request is invalid or too large.
 */
export async function limitMcpRequestBody(
  request: Request,
  maxBytes = MAX_MCP_REQUEST_BYTES,
): Promise<Request | Response> {
  if (request.method !== "POST" || !request.body) return request;

  const contentEncoding = request.headers.get("content-encoding");
  if (contentEncoding && contentEncoding.toLowerCase() !== "identity") {
    return Response.json(
      { error: "Compressed MCP request bodies are not supported." },
      { status: 415 },
    );
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return Response.json({ error: "Invalid Content-Length." }, { status: 400 });
    }
    if (Number(contentLength) > maxBytes) {
      return Response.json({ error: "MCP request body is too large." }, { status: 413 });
    }
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return Response.json({ error: "MCP request body is too large." }, { status: 413 });
      }
      chunks.push(value);
    }
  } catch {
    return Response.json({ error: "Could not read MCP request body." }, { status: 400 });
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const headers = new Headers(request.headers);
  headers.delete("content-length");
  return new Request(request.url, {
    method: "POST",
    headers,
    body,
    signal: request.signal,
  });
}
