import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { makeZip } from "../src/edit/zip.js";
import { openFiles } from "../src/files.js";
import { versionOf } from "../src/write.js";

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), "lilact-doc-"));
const status = action => { try { action(); } catch (error) { return error.status; } };

test("the editor can only change the files of the documentation", () => {
	const root = folder(), outside = folder(), files = openFiles(root);
	fs.writeFileSync(path.join(outside, "a.md"), "secret");
	fs.symlinkSync(outside, path.join(root, "link"));
	fs.symlinkSync(path.join(outside, "a.md"), path.join(root, "b.md"));
	fs.mkdirSync(path.join(root, ".git"));
	fs.writeFileSync(path.join(root, "a.js"), "let a;");

	for (const name of ["../x.md", "/etc/x.md", "a/../../x.md", ".git/x.md", "node_modules/x.md", ".env", "package.json", "link/a.md", "link/new.md", "b.md", "a\\..\\x.md", "C:x.md", "", undefined, "x.md\0", "a//b.md"]) {
		assert.ok([400, 403].includes(status(() => files.write({ path: name, text: "x" }))), String(name));
		assert.ok([400, 403].includes(status(() => files.read({ path: name }))), String(name));
	}
	assert.equal(status(() => files.write({ path: "new.js", text: "x" })), 403);
	assert.equal(status(() => files.remove({ path: "a.js", version: versionOf("let a;") })), 403);
	assert.equal(status(() => files.add({ path: "a.html", content: "" })), 403);
	assert.equal(fs.readFileSync(path.join(outside, "a.md"), "utf8"), "secret");
	assert.deepEqual(fs.readdirSync(outside), ["a.md"]);
});

test("a file is only written if it is as the page knows it", () => {
	const root = folder(), files = openFiles(root);
	files.write({ path: "docs/a.md", text: "One" });
	assert.equal(files.read({ path: "docs/a.md" }).text, "One");
	assert.equal(status(() => files.write({ path: "docs/a.md", text: "Two" })), 409);
	assert.equal(status(() => files.write({ path: "docs/a.md", text: "Two", version: versionOf("Zero") })), 409);
	files.write({ path: "docs/a.md", text: "Two", version: versionOf("One") });
	files.rename({ path: "docs/a.md", to: "docs/b/c.md", version: versionOf("Two") });
	assert.equal(files.read({ path: "docs/a.md" }).text, null);
	files.remove({ path: "docs/b/c.md", version: versionOf("Two") });
	assert.equal(files.read({ path: "docs/b/c.md" }).text, null);
});

test("pictures don't take the place of others", () => {
	const root = folder(), files = openFiles(root), add = x => files.add({ path: "docs/pictures/a.png", content: Buffer.from(x).toString("base64") }).path;
	assert.deepEqual([add("1"), add("2"), add("2"), add("1")], ["docs/pictures/a.png", "docs/pictures/a-2.png", "docs/pictures/a-2.png", "docs/pictures/a.png"]);
});

test("ZIP files", { skip: spawnSync("python3", ["--version"]).error && "Python isn't here" }, async () => {
	const root = folder(), file = path.join(root, "a.zip");
	fs.writeFileSync(file, Buffer.from(await makeZip(new Map([["docs/ä.md", "One ü"], ["b.png", new Uint8Array([1, 2, 3])]])).arrayBuffer()));
	const read = "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip(),[(x,z.read(x).hex()) for x in z.namelist()])";
	assert.equal(execFileSync("python3", ["-c", read, file], { encoding: "utf8" }).trim(), "None [('docs/ä.md', '4f6e6520c3bc'), ('b.png', '010203')]");
});
