import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const tscBin = require.resolve("typescript/bin/tsc");
const outDir = path.resolve(".tmp-test");

try {
  execFileSync(
    process.execPath,
    [
      tscBin,
      "tests/photobooth.test.ts",
      "--outDir",
      ".tmp-test",
      "--module",
      "commonjs",
      "--moduleResolution",
      "node",
      "--target",
      "es2022",
      "--esModuleInterop",
      "--skipLibCheck",
      "--strict",
      "--jsx",
      "react-jsx",
    ],
    { stdio: "inherit" }
  );

  execFileSync(
    process.execPath,
    ["--test", ".tmp-test/tests/photobooth.test.js"],
    { stdio: "inherit" }
  );
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
