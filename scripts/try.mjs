/* Opens the project of the tests for writing, in a copy, so nothing here is changed: npm run try [-- <options of lilact-doc>] */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = path.join(os.tmpdir(), "lilact-doc-try"), folder = path.join(home, "petal-ui");
const run = (...args) => spawnSync(process.execPath, args, { stdio: "inherit" }).status;

if (run(path.join(root, "scripts/build.mjs"))) process.exit(1);

// The copy stays from one time to the next. What you haven't changed in it follows the project of the tests, by the list of what was copied.
const source = path.join(root, "test/project"), mark = path.join(folder, ".copied.json");
const hashOf = file => fs.existsSync(file) ? createHash("sha256").update(fs.readFileSync(file)).digest("hex") : undefined;
if (fs.existsSync(path.join(home, "package.json"))) { // the project of an older version was there itself
	const older = `${home}-${Date.now()}`;
	fs.renameSync(home, older);
	fs.mkdirSync(home);
	if (fs.existsSync(path.join(older, ".copied.json"))) fs.renameSync(older, folder);
	else console.log(`The project is copied anew. The one of an older version is now in ${older}.`);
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
const watch = "lilact-bundler --watch --hot --react --entry app/App.tsx --name app --out public/dist";
if (!values.scripts || values.scripts.watch === watch.replace(" --hot", "")) values.scripts = { ...values.scripts, watch }; // the one of an older version
if (!values.dependencies?.lilact) { // the app uses it, and it takes the place of React there
	const { react = "^19.0.0", ...others } = values.dependencies ?? {}, { version } = JSON.parse(fs.readFileSync(path.join(root, "node_modules/lilact/package.json"), "utf8"));
	Object.assign(values, { dependencies: { lilact: `^${version}`, ...others }, peerDependencies: { react, ...values.peerDependencies } });
}
fs.writeFileSync(about, `${JSON.stringify(values, null, 2)}\n`);
// The packages of lilact-doc are used from above the project. In it, npm would take the link away with the first change.
for (const x of [home, folder]) { const link = path.join(x, "node_modules"); if (fs.lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(link); }
fs.symlinkSync(path.join(root, "node_modules"), path.join(home, "node_modules"), "junction");
console.log(`\nThe project is in ${folder}. What you change there stays, until you remove the folder.\n`);
process.exitCode = run(path.join(root, "bin/lilact-doc.js"), folder, "--edit", ...process.argv.slice(2));
