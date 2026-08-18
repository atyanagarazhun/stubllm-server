import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

export type Fixture = {
  prompt: string;
  response: string;
  model?: string;
};

export type FixtureIndex = {
  byPrompt: Map<string, Fixture>;
  byHash: Map<string, Fixture>;
  count: number;
};

export function normalizePrompt(input: string): string {
  return input.trim().replace(/\s+/g, " ").toLowerCase();
}

export function fingerprint(prompt: string): string {
  return createHash("sha256").update(normalizePrompt(prompt)).digest("hex").slice(0, 16);
}

function parseFixture(line: string, lineNumber: number): Fixture {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    throw new Error(`fixture line ${lineNumber} is not valid JSON`);
  }
  if (typeof value !== "object" || value === null) {
    throw new Error(`fixture line ${lineNumber} must be an object`);
  }
  const record = value as Record<string, unknown>;
  if (typeof record.prompt !== "string" || record.prompt.trim() === "") {
    throw new Error(`fixture line ${lineNumber} needs a non-empty prompt`);
  }
  if (typeof record.response !== "string" || record.response.trim() === "") {
    throw new Error(`fixture line ${lineNumber} needs a non-empty response`);
  }
  if (record.model !== undefined && typeof record.model !== "string") {
    throw new Error(`fixture line ${lineNumber} model must be a string`);
  }
  return {
    prompt: record.prompt,
    response: record.response,
    ...(record.model === undefined ? {} : { model: record.model }),
  };
}

export async function loadFixtures(filePath: string): Promise<FixtureIndex> {
  const raw = await readFile(filePath, "utf8");
  const byPrompt = new Map<string, Fixture>();
  const byHash = new Map<string, Fixture>();
  const lines = raw.split(/\r?\n/);
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed === "") {
      return;
    }
    const fixture = parseFixture(trimmed, index + 1);
    const key = normalizePrompt(fixture.prompt);
    if (byPrompt.has(key)) {
      throw new Error(`duplicate prompt on fixture line ${index + 1}`);
    }
    byPrompt.set(key, fixture);
    byHash.set(fingerprint(fixture.prompt), fixture);
  });
  if (byPrompt.size === 0) {
    throw new Error("fixture file is empty");
  }
  return { byPrompt, byHash, count: byPrompt.size };
}

export function matchFixture(index: FixtureIndex, prompt: string): Fixture | undefined {
  return index.byPrompt.get(normalizePrompt(prompt)) ?? index.byHash.get(fingerprint(prompt));
}
