/* Opens the project of the tests for writing, in a copy, so nothing here is changed: npm run try [-- <options of lilact-doc>] */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const folder = path.join(os.tmpdir(), "lilact-doc-try");
const run = (...args) => spawnSync(process.execPath, args, { stdio: "inherit" }).status;

if (run(path.join(root, "scripts/build.mjs"))) process.exit(1);

// The copy stays from one time to the next. What you haven't changed in it follows the project of the tests, by the list of what was copied.
const source = path.join(root, "test/project"), mark = path.join(folder, ".copied.json");
const hashOf = file => fs.existsSync(file) ? createHash("sha256").update(fs.readFileSync(file)).digest("hex") : undefined;
if (fs.existsSync(folder) && !fs.existsSync(mark)) { // it is made before there was a list
	const older = `${folder}-${Date.now()}`;
	fs.renameSync(folder, older);
	console.log(`The project is copied anew. The one of an older version is now in ${older}.`);
}
const copied = fs.existsSync(mark) ? JSON.parse(fs.readFileSync(mark, "utf8")) : {};
const names = fs.readdirSync(source, { recursive: true }).filter(x => fs.statSync(path.join(source, x)).isFile());
for (const name of new Set([...Object.keys(copied), ...names])) {
	const file = path.join(folder, name), next = hashOf(path.join(source, name));
	if (next === copied[name] || hashOf(file) !== copied[name]) continue; // nothing is new, or you have changed it
	if (next) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.copyFileSync(path.join(source, name), file); copied[name] = next; }
	else { fs.rmSync(file, { force: true }); delete copied[name]; }
}
fs.writeFileSync(mark, JSON.stringify(copied, null, 2));

// Something for the button "App", that is bundled by the script "watch"
const APP = {
	"app/App.tsx": `import { createRoot, useState } from "lilact";
import { Button } from "../src";

function App() {
	const [count, setCount] = useState(0);
	return <main style={{ padding: 40, font: "18px system-ui" }}>
		<h1>Petal shop</h1>
		<Button tone="lilac" onPress={() => setCount(count + 1)}>{count} flowers</Button>
	</main>;
}

createRoot(document.getElementById("app")).render(<App/>);
`,
	"public/index.html": `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Petal shop</title></head>
<body><div id="app"></div><script type="module" src="dist/app.js"></script></body>
</html>
`,
};
for (const [name, text] of Object.entries(APP)) if (!fs.existsSync(path.join(folder, name))) {
	fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
	fs.writeFileSync(path.join(folder, name), text);
}
const about = path.join(folder, "package.json"), values = JSON.parse(fs.readFileSync(about, "utf8"));
values.scripts ??= { watch: "lilact-bundler --watch --react --entry app/App.tsx --name app --out public/dist" };
fs.writeFileSync(about, `${JSON.stringify(values, null, 2)}\n`);
const packages = path.join(folder, "node_modules");
if (fs.lstatSync(packages, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(packages); // it can be of an older folder
if (!fs.existsSync(packages)) fs.symlinkSync(path.join(root, "node_modules"), packages, "junction");
console.log(`\nThe project is in ${folder}. What you change there stays, until you remove the folder.\n`);
process.exitCode = run(path.join(root, "bin/lilact-doc.js"), folder, "--edit", ...process.argv.slice(2));
