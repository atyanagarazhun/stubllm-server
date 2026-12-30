# stubllm-server

A deterministic local HTTP stub for prompt tests. It reads JSONL fixtures and returns the same response for the same normalized prompt every time, so a test suite does not need a live model.

## Quick start

```sh
node --experimental-strip-types src/cli.ts --port 8787 --fixtures examples/fixtures.jsonl
```

The process prints the bound port and fixture count:

```text
stubllm listening on http://127.0.0.1:8787
loaded 4 fixtures from examples/fixtures.jsonl
```

Send a prompt:

```sh
curl -s http://127.0.0.1:8787/v1/complete -H 'content-type: application/json' -d '{"prompt":"How do I back up a SQLite database safely?"}'
```

Sample response:

```json
{"id":"b6f1c2d3e4a5b6c7","response":"Use the SQLite backup API or VACUUM INTO.","model":"stub-sqlite-v1","deterministic":true}
```

## Options

| Flag | Default | Notes |
| --- | --- | --- |
| `--port` | `8787` | Use `0` in tests to pick a free port. |
| `--fixtures` | required | Path to a JSONL fixture file. |
| `--host` | `127.0.0.1` | Set `0.0.0.0` only for containers. |
| `--help` | off | Print flags and exit. |

## Fixtures

Fixtures are JSONL, one object per line. Each object needs a prompt and response. model is optional.

```json
{"prompt":"How do I back up a SQLite database safely?","response":"Use the SQLite backup API or VACUUM INTO.","model":"stub-sqlite-v1"}
```

Blank lines are ignored. Prompts are trimmed, lowercased, and collapsed to single spaces before matching. Duplicate prompts fail at startup. The server also stores a short SHA-256 fingerprint for each prompt, which appears in error responses.

## Routes

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Return fixture count and status. |
| POST | `/v1/complete` | Match a prompt and return one fixture. |
| POST | `/complete` | Same as `/v1/complete`. |

Request body:

```json
{"prompt":"How do I verify a SQLite backup?"}
```

Unmatched prompts return `404` with `error: "no_fixture"` and `prompt_hash`. Malformed JSON returns `400`. Request bodies over 1 MiB return `413`.

## Error responses

| Status | Error | When |
| --- | --- | --- |
| 400 | `prompt_required` | Body is JSON but prompt is missing or blank. |
| 400 | parser message | Body is not valid JSON. |
| 404 | `no_fixture` | No fixture matches the normalized prompt. |
| 413 | `body_too_large` | Request body exceeds 1 MiB. |

## Project layout

- `src/cli.ts` parses flags and starts the server.
- `src/fixtures.ts` loads JSONL and builds lookup maps.
- `src/server.ts` handles HTTP routes and errors.
- `tests/stub.test.ts` covers fixture loading and live requests.
- `examples/fixtures.jsonl` has starter responses for SQLite backup prompts.

## Development

```sh
npm test
```

Tests use Node's built-in test runner and do not need network access. The server binds to 127.0.0.1 by default.

## Limits

This is a test double, not a model. It does not stream tokens, score prompts, or call external services. Response text is returned exactly as written in the fixture file.

## License

MIT. See LICENSE.
