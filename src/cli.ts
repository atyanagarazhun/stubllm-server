import { parseArgs } from "node:util";

import { loadFixtures } from "./fixtures.ts";
import { startStubServer } from "./server.ts";

const HELP = `stubllm --port 8787 --fixtures fixtures.jsonl

Options:
  --port      Port to listen on (default: 8787)
  --fixtures  JSONL fixture file (required)
  --host      Bind address (default: 127.0.0.1)
  --help      Show this message`;

async function main(argv: string[]): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    options: {
      port: { type: "string", default: "8787" },
      fixtures: { type: "string" },
      host: { type: "string", default: "127.0.0.1" },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    console.log(HELP);
    return 0;
  }
  if (values.fixtures === undefined) {
    console.error("missing --fixtures");
    return 2;
  }
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error("port must be an integer from 0 to 65535");
    return 2;
  }
  try {
    const fixtures = await loadFixtures(values.fixtures);
    const { server, port: boundPort } = await startStubServer({
      fixtures,
      port,
      host: values.host,
    });
    console.log(`stubllm listening on http://${values.host}:${boundPort}`);
    console.log(`loaded ${fixtures.count} fixtures from ${values.fixtures}`);
    const shutdown = () => {
      server.close(() => process.exit(0));
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

main(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
}).catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
