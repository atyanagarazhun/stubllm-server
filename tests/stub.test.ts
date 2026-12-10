import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

import { fingerprint, loadFixtures, matchFixture, normalizePrompt } from "../src/fixtures.ts";
import { startStubServer } from "../src/server.ts";

describe("fixture matching", () => {
  it("normalizes prompt spacing and case", () => {
    assert.equal(normalizePrompt("  How   DO i  "), "how do i");
  });
  it("creates stable fingerprints", () => {
    assert.equal(fingerprint("SQLite backup"), fingerprint("  sqlite   backup "));
    assert.notEqual(fingerprint("a"), fingerprint("b"));
  });
});

describe("fixture loading", () => {
  let dir = "";
  before(async () => { dir = await mkdtemp(join(tmpdir(), "stubllm-")); });
  after(async () => { await rm(dir, { recursive: true, force: true }); });
  it("loads JSONL and ignores blank lines", async () => {
    const file = join(dir, "fixtures.jsonl");
    await writeFile(file, '{"prompt":"backup","response":"use vacuum into"}\n\n{"prompt":"verify","response":"run integrity_check","model":"stub-2"}\n', "utf8");
    const index = await loadFixtures(file);
    assert.equal(index.count, 2);
    assert.equal(matchFixture(index, " BACKUP ")?.response, "use vacuum into");
  });
  it("rejects duplicate prompts", async () => {
    const file = join(dir, "dupes.jsonl");
    await writeFile(file, '{"prompt":"same","response":"one"}\n{"prompt":" SAME ","response":"two"}\n', "utf8");
    await assert.rejects(() => loadFixtures(file), /duplicate prompt/);
  });
  it("rejects a file with no fixture lines", async () => {
    const file = join(dir, "empty.jsonl");
    await writeFile(file, "\n\n", "utf8");
    await assert.rejects(() => loadFixtures(file), /fixture file is empty/);
  });
});

describe("http stub", () => {
  it("serves health and completion routes", async () => {
    const dir = await mkdtemp(join(tmpdir(), "stubllm-http-"));
    const file = join(dir, "fixtures.jsonl");
    await writeFile(file, '{"prompt":"How do I back up SQLite?","response":"Use VACUUM INTO.","model":"stub-sqlite"}\n', "utf8");
    const fixtures = await loadFixtures(file);
    const { server, port } = await startStubServer({ fixtures, port: 0 });
    try {
      const health = await fetch(`http://127.0.0.1:${port}/health`);
      assert.equal(health.status, 200);
      assert.deepEqual(await health.json(), { ok: true, fixtures: 1 });
      const completion = await fetch(`http://127.0.0.1:${port}/v1/complete`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: "how do i BACK UP sqlite?" }),
      });
      assert.equal(completion.status, 200);
      const payload = await completion.json() as { response: string; deterministic: boolean };
      assert.equal(payload.response, "Use VACUUM INTO.");
      assert.equal(payload.deterministic, true);
      const missing = await fetch(`http://127.0.0.1:${port}/complete`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: "unknown" }),
      });
      assert.equal(missing.status, 404);
      assert.equal((await missing.json() as { error: string }).error, "no_fixture");
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      await rm(dir, { recursive: true, force: true });
    }
  });
});
