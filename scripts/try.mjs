/* Opens the project of the tests for writing, in a copy, so nothing here is changed: npm run try [-- <options of lilact-doc>] */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const folder = path.join(os.tmpdir(), "lilact-doc-try");
const run = (...args) => spawnSync(process.execPath, args, { stdio: "inherit" }).status;

if (run(path.join(root, "scripts/build.mjs"))) process.exit(1);
if (!fs.existsSync(folder)) fs.cpSync(path.join(root, "test/project"), folder, { recursive: true });
console.log(`\nThe project is in ${folder}. What you change there stays, until you remove the folder.\n`);
process.exitCode = run(path.join(root, "bin/lilact-doc.js"), folder, "--edit", ...process.argv.slice(2));
