/* The templates of new projects: where they can be, what is read from an archive, and what is written. */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { findProject, makeSite } from "../src/node.js";
import { isNewProject, nameFor, parseSource, readTemplate, writeTemplate } from "../src/template.js";

const block = (text, size) => { const x = Buffer.alloc(size); x.write(text); return x; };
/** An entry of an archive, as tar writes it. */
function entry(name, content = "", { kind = "0", mode = "644", prefix = "", is_broken } = {}) {
	const bytes = Buffer.from(content), head = Buffer.concat([block(name, 100), block(`${mode}\0`, 8), block("0\0", 8), block("0\0", 8), block(`${bytes.length.toString(8).padStart(11, "0")}\0`, 12), block("0\0", 12), Buffer.alloc(8, 32), block(kind, 1), Buffer.alloc(100), block("ustar\0" + "00", 8), Buffer.alloc(80), block(prefix, 155), Buffer.alloc(12)]);
	head.write(`${(head.reduce((a, b) => a + b, 0) + (is_broken ? 1 : 0)).toString(8).padStart(6, "0")}\0 `, 148);
	return Buffer.concat([head, bytes, Buffer.alloc((512 - bytes.length % 512) % 512)]);
}
const pack = (...entries) => gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]));
const extra = values => entry("pax", Object.entries(values).map(([x, y]) => { const text = ` ${x}=${y}\n`; let n = Buffer.byteLength(text); n += String(n + String(n).length).length; return n + text; }).join(""), { kind: "x" });

/** Answers like the sites. Everything else isn't there. */
const site = answers => { const asked = []; return Object.assign(async address => { asked.push(address); const x = answers[address]; return x === undefined ? new Response("", { status: 404 }) : typeof x === "number" ? new Response("", { status: x }) : new Response(x); }, { asked }); };
const temporary = t => { const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "lilact-doc-"))); t.after(() => fs.rmSync(folder, { recursive: true, force: true })); return folder; };
const read = (source, answers, root = os.tmpdir()) => readTemplate(source, { root, fetch: site(answers) });
const GITHUB = "https://codeload.github.com/ann/shop/tar.gz/HEAD";

test("where a template is", () => {
	const shown = x => { const { kind, host, name, ref, folder } = parseSource(x); return [kind, host, name, ref, folder].filter(Boolean).join(" "); };
	for (const x of ["ann/shop", "https://github.com/ann/shop", "https://github.com/ann/shop.git", "http://www.github.com/ann/shop/", "github.com/ann/shop", "github:ann/shop", "git@github.com:ann/shop.git", " ann/shop "]) assert.equal(shown(x), "repository github.com ann/shop", x);
	assert.equal(shown("ann/shop/templates/small#feature/new"), "repository github.com ann/shop feature/new templates/small");
	assert.equal(shown("https://github.com/ann/shop/tree/main/a/b"), "repository github.com ann/shop main a/b");
	assert.equal(shown("https://gitlab.com/team/web/shop/-/tree/v1/a"), "repository gitlab.com team/web/shop v1 a");
	assert.equal(shown("https://codeberg.org/ann/shop/src/branch/main"), "repository codeberg.org ann/shop main");
	assert.equal(shown("npm:@ann/shop@1.2.0"), "npm @ann/shop 1.2.0");
	for (const x of ["./shop", "../shop", "/home/shop", "~/shop", "C:\\shop"]) assert.equal(shown(x), `folder ${x}`);
	for (const x of ["", "shop", "https://example.com/ann/shop", "http://localhost/ann/shop", "https://github.com:8080/ann/shop", "https://me@github.com/ann/shop", "https://github.com/ann/shop/blob/main/a.js", "ann/..", "ann/shop#../x", "npm:../shop", "file:///etc", "https://github.com/ann/%2e%2e/x"]) assert.throws(() => parseSource(x), { status: 400 }, x);
});

test("the archives of the sites", async () => {
	const files = pack(entry("shop-1/", "", { kind: "5" }), entry("shop-1/README.md", "# The shop\n"), entry("shop-1/inner/a.txt", "a"));
	assert.equal((await read("ann/shop", { [GITHUB]: files })).name, "The shop");
	assert.deepEqual([...(await read("ann/shop/inner#dev/x", { "https://codeload.github.com/ann/shop/tar.gz/dev/x": files })).files.keys()], ["a.txt"]);
	await read("gitlab.com/team/web/shop", { "https://gitlab.com/api/v4/projects/team%2Fweb%2Fshop/repository/archive.tar.gz": files });
	await read("https://codeberg.org/ann/shop", { "https://codeberg.org/api/v1/repos/ann/shop": `{"default_branch":"trunk"}`, "https://codeberg.org/api/v1/repos/ann/shop/archive/trunk.tar.gz": files });
	await assert.rejects(read("ann/shop", {}), /no public repository at github\.com\/ann\/shop\./);
	await assert.rejects(read("ann/shop#none", {}), /nothing in it with the name none/);
	await assert.rejects(read("ann/shop/nothing", { [GITHUB]: files }), /no folder nothing/);
	await assert.rejects(read("ann/shop", { [GITHUB]: 429 }), /more requests/);
	await assert.rejects(readTemplate("ann/shop", { root: ".", fetch: async () => { throw new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } }); } }), /can't be reached \(ENOTFOUND\)/);

	const own = pack(entry("package/index.js", "1"), entry("package/template/_package.json", `{"name":"{{name}}"}`), entry("package/template/_.gitignore", "x")), registry = "https://registry.npmjs.org/";
	const about = integrity => ({ [`${registry}create-shop/latest`]: JSON.stringify({ dist: { tarball: `${registry}create-shop/-/a.tgz`, integrity } }), [`${registry}create-shop/-/a.tgz`]: own });
	assert.deepEqual([...(await read("npm:create-shop", about(`sha512-${crypto.createHash("sha512").update(own).digest("base64")}`))).files.keys()].sort(), [".gitignore", "package.json"]);
	await assert.rejects(read("npm:create-shop", about("sha512-AAAA")), /isn't the one that npm tells/);
	await assert.rejects(read("npm:create-shop", { [`${registry}create-shop/latest`]: `{"dist":{"tarball":"https://example.com/a.tgz"}}` }), /no archive/);
});

test("what an archive has", async () => {
	const long = `${"folder/".repeat(20)}a.txt`, open = async (...x) => (await read("ann/shop", { [GITHUB]: pack(...x) }));
	const { files, left } = await open(
		entry("pax_global_header", "19 comment=0123456\n", { kind: "g" }), entry("s/run.sh", "#!", { mode: "755" }), entry("s/empty.txt"), entry("s/b.txt", "x".repeat(513)), entry("s/c.txt", "é"),
		extra({ path: `s/${long}` }), entry("s/short", "long"), entry("././@LongLink", `s/second/${long}\0`, { kind: "L" }), entry("s/short", "gnu"), entry(`${"d/".repeat(40)}e.txt`, "prefix", { prefix: "s/p" }),
		entry("s/link", "", { kind: "2" }), entry("s/hard", "", { kind: "1" }), entry("s/.env", "KEY=1"), entry("s/.npmrc", "registry=https://example.com"), entry("s/.git/config", "x"), entry("s/node_modules/a.js", "x"), entry("s/B.txt", "x"), entry("s/.env.example", "KEY="));
	assert.deepEqual([...files].map(([x, { bytes }]) => [x, bytes.length]), [["run.sh", 2], ["empty.txt", 0], ["b.txt", 513], ["c.txt", 2], [long, 4], [`second/${long}`, 3], [`p/${"d/".repeat(40)}e.txt`, 6], [".env.example", 4]]);
	assert.ok(files.get("run.sh").is_executable && !files.get("b.txt").is_executable);
	assert.deepEqual(left.map(x => x.path), ["link", "hard", ".env", ".npmrc", "B.txt"]);

	for (const x of ["s/../../evil.txt", "s/a/../../../evil.txt", "s//etc/evil", "s/a\\b.txt", "s/C:evil", "s/con.txt", "s/a\u202e.txt", "s/dot."]) await assert.rejects(open(entry("s/a.txt", "a"), entry(x, "evil")), /can't be written/, x);
	await assert.rejects(open(extra({ path: "s/../../evil.txt" }), entry("s/a.txt", "evil")), /can't be written/);
	for (const x of [entry("s/a.txt", "a", { is_broken: true }), entry("s/a.txt", "a").subarray(0, 300), Buffer.concat([entry("s/a.txt", "a"), entry("s/b.txt", "b".repeat(5000)).subarray(0, 2048)])]) await assert.rejects(read("ann/shop", { [GITHUB]: gzipSync(x) }), /broken|nothing in this template/);
	await assert.rejects(read("ann/shop", { [GITHUB]: Buffer.from("no archive") }), /broken/);
	await assert.rejects(read("ann/shop", { [GITHUB]: gzipSync(Buffer.alloc(201e6)) }), /too large/);
	await assert.rejects(read("ann/shop", { [GITHUB]: pack(...Array.from({ length: 5002 }, (_, i) => entry(`s/${i}`))) }), /too many/);
	await assert.rejects(open(), /nothing in this template/);
});

test("writing a template", async t => {
	const root = temporary(t), write = (x, y) => { fs.mkdirSync(path.dirname(path.join(root, x)), { recursive: true }); fs.writeFileSync(path.join(root, x), y); }, get = x => fs.readFileSync(path.join(root, x), "utf8");
	write("README.md", "# mine\n");
	write(".git/HEAD", "x");
	assert.ok(isNewProject(root));
	const template = await read("ann/shop", { [GITHUB]: pack(entry("s/README.md", "# Theirs"), entry("s/run.sh", "a", { mode: "755" }), entry("s/src/a.js", "// {{name}} stays"), entry("s/package.json", `{\n\t"name": "shop",\n\t"version": "2.0.0",\n\t"repository": "ann/shop",\n\t"bugs": "x",\n\t"description": "Sells"\n}`), entry("s/package-lock.json", `{ "name": "shop", "packages": { "": { "name": "shop" } } }`)) });
	assert.equal(template.description, "Sells");
	assert.deepEqual(writeTemplate(root, template, "my-shop"), ["README.md"]);
	assert.equal(get("README.md"), "# mine\n");
	assert.equal(get("package.json"), `{\n\t"name": "my-shop",\n\t"version": "2.0.0",\n\t"description": "Sells"\n}\n`);
	assert.deepEqual(JSON.parse(get("package-lock.json")), { name: "my-shop", packages: { "": { name: "my-shop" } } });
	assert.equal(get("src/a.js"), "// {{name}} stays"); // it can be for something else
	if (process.platform !== "win32") assert.ok(fs.statSync(path.join(root, "run.sh")).mode & 0o100);
	assert.ok(!isNewProject(root));
	assert.deepEqual(["My Shop!", "@ann/shop", "..", "", "é"].map(nameFor), ["my-shop", "ann-shop", "my-project", "my-project", "my-project"]);
});

test("the own templates", async t => {
	for (const source of ["app", "docs"]) {
		const root = temporary(t), template = await read(source, {});
		assert.deepEqual(writeTemplate(root, template, "my-shop"), []);
		const project = findProject(root), { files, check } = makeSite(project);
		assert.equal(project.name, source === "app" ? "my-shop" : path.basename(root));
		assert.match(files.get("index.html"), /my-shop/);
		assert.deepEqual(check().problems.filter(x => x.is_wrong), []);
		for (const x of fs.readdirSync(root, { recursive: true })) if (fs.statSync(path.join(root, x)).isFile()) assert.ok(!fs.readFileSync(path.join(root, x), "utf8").includes("{{"), x);
	}
});

test("a folder as a template", async t => {
	const root = temporary(t), folder = temporary(t), home = os.homedir();
	fs.mkdirSync(path.join(folder, "src"));
	fs.writeFileSync(path.join(folder, "src/a.js"), "1");
	fs.writeFileSync(path.join(folder, ".env"), "KEY=1");
	if (process.platform !== "win32") fs.symlinkSync("/etc", path.join(folder, "etc"));
	const { files, left } = await read(folder, {}, root);
	assert.deepEqual([[...files.keys()], left.map(x => x.path).sort()], [["src/a.js"], process.platform === "win32" ? [".env"] : [".env", "etc"]]);
	assert.equal((await read(`../${path.basename(folder)}`, {}, root)).files.size, 1);
	await assert.rejects(read("./nothing", {}, root), /no folder/);
	for (const x of [".", "..", root]) await assert.rejects(read(x, {}, root), /in this folder/, x);
	fs.mkdirSync(path.join(home, ".lilact-doc-test/inner"), { recursive: true });
	t.after(() => fs.rmSync(path.join(home, ".lilact-doc-test"), { recursive: true }));
	for (const x of ["~", "~/.lilact-doc-test/inner"]) await assert.rejects(read(x, {}, root), /private files/, x);
});

test("which folders are new", t => {
	const root = temporary(t), put = (x, y = "") => fs.writeFileSync(path.join(root, x), y);
	assert.ok(isNewProject(root));
	for (const x of [".gitignore", "LICENSE", ".DS_Store"]) put(x, "x");
	for (const x of ["", "# shop", "# shop\n\nSells flowers\n"]) { put("README.md", x); assert.ok(isNewProject(root), x); }
	for (const x of ["Hello", "# shop\n\nSells flowers\n\n## More\n"]) { put("README.md", x); assert.ok(!isNewProject(root), x); }
	fs.rmSync(path.join(root, "README.md"));
	put("a.txt");
	assert.ok(!isNewProject(root));
});

test("the settings of a template wait", t => {
	const root = temporary(t);
	fs.mkdirSync(path.join(root, "doc-theme"));
	fs.writeFileSync(path.join(root, "README.md"), "# Mine");
	fs.writeFileSync(path.join(root, "lilact-doc.json"), `{ "name": "Theirs", "customCss": "../../secret.css" }`);
	fs.writeFileSync(path.join(root, "doc-theme/Header.jsx"), `globalThis.has_run = true; export default () => <p>theirs</p>;`);
	const { files } = makeSite(findProject(root, {}, { is_trusted: false }), { is_editing: true });
	assert.ok(!globalThis.has_run && !files.get("index.html").includes("heirs"));
	assert.ok(!files.get("assets/edit-files.json").includes("has_run"));
});
