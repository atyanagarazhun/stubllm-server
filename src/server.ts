import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { URL } from "node:url";

import { fingerprint, matchFixture, type FixtureIndex } from "./fixtures.ts";

export type StubServerOptions = {
  fixtures: FixtureIndex;
  port: number;
  host?: string;
};

const MAX_BODY_BYTES = 1024 * 1024;

function sendJson(response: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
  });
  response.end(body);
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("body_too_large"));
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

function parsePrompt(body: string): string {
  const value = JSON.parse(body) as { prompt?: unknown };
  if (typeof value.prompt !== "string" || value.prompt.trim() === "") {
    throw new Error("prompt_required");
  }
  return value.prompt;
}

export function createStubServer(options: StubServerOptions): Server {
  return createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (request.method === "GET" && url.pathname === "/health") {
      sendJson(response, 200, { ok: true, fixtures: options.fixtures.count });
      return;
    }
    if (request.method === "POST" && (url.pathname === "/v1/complete" || url.pathname === "/complete")) {
      let prompt: string;
      try {
        prompt = parsePrompt(await readBody(request));
      } catch (error) {
        const message = error instanceof Error ? error.message : "bad_request";
        const status = message === "body_too_large" ? 413 : 400;
        sendJson(response, status, { error: message });
        return;
      }
      const fixture = matchFixture(options.fixtures, prompt);
      if (fixture === undefined) {
        sendJson(response, 404, {
          error: "no_fixture",
          prompt_hash: fingerprint(prompt),
        });
        return;
      }
      sendJson(response, 200, {
        id: fingerprint(fixture.prompt),
        response: fixture.response,
        model: fixture.model ?? "stub",
        deterministic: true,
      });
      return;
    }
    sendJson(response, 404, { error: "not_found" });
  });
}

export function startStubServer(options: StubServerOptions): Promise<{ server: Server; port: number }> {
  const server = createStubServer(options);
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, options.host ?? "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        reject(new Error("server_address_unavailable"));
        return;
      }
      resolve({ server, port: address.port });
    });
  });
}
