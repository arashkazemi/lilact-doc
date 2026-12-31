import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { findApp, serveApp } from "../src/app.js";
import { findBundler, startBundler } from "../src/bundler.js";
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

test("a token is only accepted for some time", async () => {
	const root = folder(), server = await serve(() => new Map([["index.html", "<html data-edit=\"site\"><head></head></html>"]]), 4960, openFiles(root), undefined, () => {}, { token_time: 400 });
	try {
		const own = { "x-lilact-doc": (await (await fetch(server.address)).text()).match(/data-token="([^"]+)"/)[1] };
		const ask = async (body, token) => { const x = await fetch(`${server.address}lilact-doc-api`, { method: "POST", headers: { ...own, "x-lilact-doc-token": token }, body: JSON.stringify(body) }); return { status: x.status, ...await x.json() }; };
		const first = server.token, write = { action: "write", path: "a.md", text: "One" }, { time } = await ask({ action: "unlock" }, first);
		assert.ok(time > 0 && time <= 400);
		await new Promise(resolve => setTimeout(resolve, 450));
		for (const x of [write, { action: "unlock" }]) { const { status, is_expired } = await ask(x, first); assert.deepEqual([status, is_expired], [401, true]); }
		assert.equal((await ask(write, "0")).is_expired, false);
		assert.ok(!fs.existsSync(path.join(root, "a.md")));
		await ask({ action: "renew" }, "");
		assert.equal((await ask(write, first)).status, 401);
		assert.equal((await ask(write, server.token)).status, 200);
	}
	finally { server.close(); }
});

test("the page of the project itself", async () => {
	const root = folder(), outside = folder(), put = (name, text) => { fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); fs.writeFileSync(path.join(root, name), text); };
	assert.equal(findApp(root), undefined);
	put("public/index.html", "<!doctype html><head><title>App</title></head><body>Hi<script src=\"dist/a.js\"></script></body>");
	assert.equal(findApp(root), "public/index.html");
	assert.equal(findApp(root, false), undefined);
	assert.equal(findApp(root, "http://localhost:5173"), "http://localhost:5173/");
	assert.throws(() => findApp(root, "no.html"), /There is no no\.html/);
	put("public/.env", "KEY=1");
	put("public/server.key", "1");
	put("package.json", "{}");
	put(".env", "KEY=1");
	fs.writeFileSync(path.join(outside, "a.txt"), "secret");
	fs.symlinkSync(outside, path.join(root, "public/link"));
	fs.symlinkSync(path.join(root, ".env"), path.join(root, "public/env.txt"));

	const app = await serveApp(root, "public/index.html", { port: 4970, from: 4400 }), address = `http://localhost:${app.port}`;
	try {
		// only who has the address with the key sees it
		for (const x of ["/", "/index.html", "/lilact-doc-changes", "/?lilact-doc=0"]) assert.equal((await fetch(address + x, { redirect: "manual" })).status, 403);
		const first = await fetch(address + app.start, { redirect: "manual" }), [cookie] = first.headers.get("set-cookie").split(";");
		assert.equal(first.headers.get("location"), "/");
		const ask = (x, headers) => fetch(address + x, { headers: { cookie, ...headers } }), page = await ask("/"), text = await page.text();
		assert.match(text, /EventSource[^]*<\/head>/);
		assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'self' http:\/\/localhost:4400 /);
		assert.equal(page.headers.get("cross-origin-resource-policy"), "same-origin");
		assert.equal((await ask("/any/route", { accept: "text/html" })).status, 200);
		for (const x of ["/.env", "/server.key", "/link/a.txt", "/env.txt", "/..%2fpackage.json", "/%2e%2e/package.json", "/any/route", "/dist/a.js", "/%00", "/..%5cpackage.json"]) assert.equal((await ask(x)).status, 404, x);
		const status = await new Promise(resolve => http.get({ host: "127.0.0.1", port: app.port, path: "/", headers: { host: "evil.example", cookie } }, x => { x.resume(); resolve(x.statusCode); }));
		assert.equal(status, 403);

		// it is only loaded again if something that it uses is another one
		const events = (await ask("/lilact-doc-changes")).body.getReader(), told = [];
		(async () => { for (;;) { const { value, done } = await events.read(); if (done) return; told.push(...new TextDecoder().decode(value).match(/data: \["\/dist\/a\.js"\]/g) ?? []); } })().catch(() => {});
		const wait = () => new Promise(resolve => setTimeout(resolve, 250));
		put("public/other.js", "1");
		app.check();
		await wait();
		assert.equal(told.length, 0);
		put("public/dist/a.js", "1"); // it wasn't there before
		app.check();
		await wait();
		assert.equal(told.length, 1);
	}
	finally { app.close(); }
});

test("where a name is used", () => {
	const root = folder(), files = openFiles(root), write = (name, text) => { fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); fs.writeFileSync(path.join(root, name), text); };
	write("src/a.js", "one\nadd(1);\nadding"); write("test/a.test.js", "add"); write(".env.js", "add"); write("node_modules/a/a.js", "add"); write("secret.js", "add"); write(".gitignore", "secret.js\n");
	const names = () => files.find({ name: "add" }).found.map(x => `${x.path}:${x.line}`);
	assert.deepEqual(names(), ["test/a.test.js:1", "secret.js:1", "src/a.js:2"].sort((a, b) => Number(b.startsWith("test")) - Number(a.startsWith("test"))));
	if (!spawnSync("git", ["init", "-q"], { cwd: root }).error) assert.deepEqual(names(), ["test/a.test.js:1", "src/a.js:2"]);
	assert.equal(status(() => files.find({ name: "a.*" })), 400);
});

test("with --files every text can be changed, but no secret, nothing of git, and nothing outside", () => {
	const root = folder(), outside = folder(), files = openFiles(root, { is_whole: true });
	execFileSync("git", ["init", "-q"], { cwd: root });
	for (const [name, text] of Object.entries({ "package.json": "{}", ".gitignore": "out\nlocal.md\n", ".github/run.yml": "a: 1", ".env": "KEY=1", ".npmrc": "token", "server.pem": "key", "config/credentials.json": "{}", "out/x.txt": "1", "Makefile": "all:", "picture.svg": "<svg/>", "node_modules/a/index.js": "1" })) {
		fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
		fs.writeFileSync(path.join(root, name), text);
	}
	fs.writeFileSync(path.join(root, "data.bin"), Buffer.from([1, 0, 2]));
	fs.writeFileSync(path.join(root, "large.txt"), "x".repeat(2e6 + 1));
	fs.writeFileSync(path.join(outside, "a.txt"), "secret");
	fs.symlinkSync(outside, path.join(root, "link"));
	for (const [name, to] of [["env.txt", ".env"], ["head.txt", ".git/HEAD"], ["git", ".git"], ["modules", "node_modules"]]) fs.symlinkSync(path.join(root, to), path.join(root, name));
	assert.deepEqual(files.list().files.filter(x => x !== "data.bin"), [".github/run.yml", ".gitignore", "Makefile", "package.json", "picture.svg"]);

	for (const name of [".env", ".env.local", ".npmrc", "server.pem", "config/credentials.json", ".git/config", ".GIT/config", ".git./config", ".git /config", ".g\u200cit/config", "GIT~1/config", "a/.git/hooks/pre-commit", "node_modules/a/index.js", "Node_Modules/a/index.js", "out/x.txt", "data.bin", "large.txt", "link/a.txt", "../a.txt", "/etc/passwd", "env.txt", "head.txt", "git/config", "modules/a/index.js", "a\\b", "a:b", "a//b"]) {
		assert.ok([400, 403].includes(status(() => files.read({ path: name }))), `reads ${name}`);
		assert.ok([400, 403].includes(status(() => files.write({ path: name, text: "x" }))), `writes ${name}`);
		assert.ok([400, 403].includes(status(() => files.remove({ path: name }))), `removes ${name}`);
		assert.ok([400, 403, 409].includes(status(() => files.rename({ path: "Makefile", to: name, version: versionOf("all:") }))), `renames to ${name}`);
	}
	files.write({ path: "src/new.css", text: "a {}" });
	files.write({ path: "package.json", text: "{ }", version: versionOf("{}") });
	assert.equal(status(() => files.write({ path: "package.json", text: "[]", version: versionOf("{}") })), 409);
	files.rename({ path: "src/new.css", to: "src/next/new.css", version: versionOf("a {}") });
	assert.equal(status(() => files.rename({ path: "Makefile", to: "package.json", version: versionOf("all:") })), 409);
	files.remove({ path: "src/next/new.css", version: versionOf("a {}") });
	assert.equal(fs.readFileSync(path.join(root, "package.json"), "utf8"), "{ }");
	assert.equal(fs.readFileSync(path.join(root, ".env"), "utf8"), "KEY=1");
	assert.equal(status(() => openFiles(root).list()), 403);
});

test("a mistake is found at its place", async () => {
	const { check } = openFiles(folder(), { is_whole: true }), first = async (path, text) => (await check({ path, text })).problems[0];
	assert.deepEqual(await first("a.tsx", "let a = 1;\nlet b: = 2;"), { message: "Unexpected \"=\"", line: 1, column: 7 });
	assert.equal((await first("a.json", "{\n\t\"a\": 1,,\n}")).line, 1);
	assert.equal(await first("a.jsx", "export const A = () => <p>1</p>;"), undefined);
	assert.equal(await first("a.txt", "{{{"), undefined);
	assert.equal(await first("tsconfig.json", "{ // a comment\n}"), undefined);
});

test("files that aren't of the documentation are only read with the token", async () => {
	const root = folder();
	fs.writeFileSync(path.join(root, "package.json"), "{}");
	fs.writeFileSync(path.join(root, "a.md"), "A");
	const server = await serve(() => new Map([["index.html", "<html data-edit=\"site\"><head></head></html>"]]), 4900, openFiles(root, { is_whole: true }));
	try {
		const page = await (await fetch(server.address)).text(), own = page.match(/data-token="([^"]+)"/)[1];
		assert.match(page, / data-files /);
		const ask = async (body, token) => (await fetch(`${server.address}lilact-doc-api`, { method: "POST", headers: { "x-lilact-doc": own, ...token && { "x-lilact-doc-token": token } }, body: JSON.stringify(body) })).status;
		assert.equal(await ask({ action: "read", path: "a.md" }), 200);
		for (const x of [{ action: "read", path: "package.json" }, { action: "read", path: ".github/a.js" }, { action: "list" }, { action: "check", path: "a.js", text: "" }, { action: "write", path: "b.txt", text: "" }]) {
			assert.equal(await ask(x), 401, JSON.stringify(x));
			assert.equal(await ask(x, "0".repeat(32)), 401);
			assert.equal(await ask(x, server.token), 200);
		}
	}
	finally { server.close(); }
});

test("the bundler is found, is told about, and is started again if it ends", async () => {
	const root = folder(), states = [];
	assert.equal(findBundler(root), undefined);
	fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ scripts: { build: "x", "build:watch": "y" } }));
	assert.equal(findBundler(root), "npm run build:watch");
	assert.equal(findBundler(root, "make"), "make");
	assert.equal(findBundler(root, false), undefined);

	const until = async state => { for (let i = 0; i < 200; i++) { if (states.at(-1)?.state === state) return states.at(-1).output; await new Promise(resolve => setTimeout(resolve, 25)); } assert.fail(`${state}: ${JSON.stringify(states)}`); };
	fs.writeFileSync(path.join(root, "one.mjs"), "import fs from 'node:fs'; const text = fs.readFileSync('text', 'utf8'); console.log(text); process.exit(text === 'bad' ? 1 : 0);");
	fs.writeFileSync(path.join(root, "text"), "good");
	const one = startBundler("node one.mjs", root, x => states.push(x));
	assert.equal(await until("ended"), "good");
	fs.writeFileSync(path.join(root, "text"), "bad");
	one.again();
	assert.equal(await until("wrong"), "bad");
	one.stop();

	fs.writeFileSync(path.join(root, "stays.mjs"), "import fs from 'node:fs'; setInterval(() => fs.appendFileSync('alive', '1'), 20); const say = ['dist/error.js 5kb, 0 errors', '\\x1b[31m[ERROR]\\x1b[0m Expected a name', 'dist/failed-page.js']; const next = () => { console.log(say.shift()); if (say.length) setTimeout(next, 700); }; next();");
	const stays = startBundler("node stays.mjs", root, x => states.push(x));
	for (const x of ["done", "wrong", "done"]) await until(x);
	assert.ok(states.every(x => !x.output.includes("\x1b")));
	stays.stop();
	const size = () => fs.statSync(path.join(root, "alive")).size, wait = time => new Promise(resolve => setTimeout(resolve, time));
	await wait(300);
	const last = size();
	await wait(300);
	assert.equal(size(), last, "it doesn't stay behind");
});
