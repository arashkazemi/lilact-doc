import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { makeZip } from "../src/edit/zip.js";
import { openFiles } from "../src/files.js";
import { serve } from "../src/serve.js";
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

test("the server answers only its own pages", async () => {
	const root = folder();
	fs.writeFileSync(path.join(root, "a.md"), "One");
	const files = new Map([["index.html", "<html data-edit=\"server\">\n<head><script>1</script></head><body><script>2</script></body></html>"], ["assets/a.js", "1"]]);
	const printed = [], server = await serve(() => files, 4950, openFiles(root), undefined, x => printed.push(x));
	try {
		const page = await fetch(server.address), text = await page.text(), token = text.match(/data-token="([^"]+)"/)[1];
		const ask = (headers, body = { action: "read", path: "a.md" }) => fetch(`${server.address}lilact-doc-api`, { method: "POST", headers, body: JSON.stringify(body) });
		assert.equal((await ask({})).status, 403);
		assert.equal((await ask({ "x-lilact-doc": "other" })).status, 403);
		assert.deepEqual(await (await ask({ "x-lilact-doc": token })).json(), { text: "One" });
		assert.equal((await ask({ "x-lilact-doc": token }, { action: "picture", path: "a.md" })).status, 400);
		assert.equal((await ask({ "x-lilact-doc": token }, { action: "constructor" })).status, 400);
		// saving needs what only the command line shows
		const write = { action: "write", path: "a.md", text: "Two", version: versionOf("One") }, own = { "x-lilact-doc": token };
		assert.ok(server.token && !text.includes(server.token));
		for (const action of [write, { action: "remove", path: "a.md" }, { action: "add", path: "a.png", content: "" }, { action: "rename", path: "a.md", to: "b.md" }, { action: "unlock" }]) for (const x of [{}, { "x-lilact-doc-token": "0" }]) assert.equal((await ask({ ...own, ...x }, action)).status, 401);
		assert.equal(fs.readFileSync(path.join(root, "a.md"), "utf8"), "One");
		assert.equal((await ask({ "x-lilact-doc-token": server.token }, write)).status, 403);
		const old = server.token, renewed = await ask(own, { action: "renew" });
		assert.ok(renewed.ok && printed.length === 1 && printed[0] === server.token && old !== server.token && !(await renewed.text()).includes(server.token));
		assert.equal((await ask({ ...own, "x-lilact-doc-token": old }, write)).status, 401);
		assert.equal((await ask({ ...own, "x-lilact-doc-token": server.token }, write)).status, 200);
		assert.equal(fs.readFileSync(path.join(root, "a.md"), "utf8"), "Two");
		const status = host => new Promise(resolve => http.get({ host: "127.0.0.1", port: new URL(server.address).port, path: "/", headers: { host } }, x => { x.resume(); resolve(x.statusCode); }));
		assert.equal(await status("evil.example"), 403);
		const policy = page.headers.get("content-security-policy"), nonce = policy.match(/'nonce-([^']+)'/)[1];
		assert.match(policy, /frame-ancestors 'self'/);
		assert.ok(text.includes(`<script nonce="${nonce}">1`) && text.includes("<body><script>2"));
		assert.equal((await fetch(`${server.address}assets/a.js`)).headers.get("cross-origin-resource-policy"), "same-origin");
		assert.equal(page.headers.get("access-control-allow-origin"), null);
	}
	finally { server.close(); }
});

test("where a name is used", () => {
	const root = folder(), files = openFiles(root), write = (name, text) => { fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); fs.writeFileSync(path.join(root, name), text); };
	write("src/a.js", "one\nadd(1);\nadding"); write("test/a.test.js", "add"); write(".env.js", "add"); write("node_modules/a/a.js", "add"); write("secret.js", "add"); write(".gitignore", "secret.js\n");
	const names = () => files.find({ name: "add" }).found.map(x => `${x.path}:${x.line}`);
	assert.deepEqual(names(), ["test/a.test.js:1", "secret.js:1", "src/a.js:2"].sort((a, b) => Number(b.startsWith("test")) - Number(a.startsWith("test"))));
	if (!spawnSync("git", ["init", "-q"], { cwd: root }).error) assert.deepEqual(names(), ["test/a.test.js:1", "src/a.js:2"]);
	assert.equal(status(() => files.find({ name: "a.*" })), 400);
});
