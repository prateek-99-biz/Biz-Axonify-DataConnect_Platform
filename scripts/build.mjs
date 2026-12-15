import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import lockfile from "proper-lockfile";

const require = createRequire(import.meta.url);

function runCli(modulePath, args) {
  return new Promise((resolveExitCode, reject) => {
    const child = spawn(process.execPath, [require.resolve(modulePath), ...args], { stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code) => resolveExitCode(code ?? 1));
  });
}

// Both Prisma generation and Next.js output are shared by builds in this checkout.
const release = await lockfile.lock(process.cwd(), {
  lockfilePath: resolve("node_modules", ".platform-build.lock"),
  retries: { retries: 300, minTimeout: 1000, maxTimeout: 1000 },
});

try {
  const prismaExitCode = await runCli("prisma/build/index.js", ["generate"]);
  process.exitCode = prismaExitCode || await runCli("next/dist/bin/next", ["build", ...process.argv.slice(2)]);
} finally {
  await release();
}
