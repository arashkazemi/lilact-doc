/* The packages of a project: the commands, and what is there. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { commandFor, findManager, openPackages } from "../src/packages.js";

test("the commands only have names", () => {
	const add = (name, manager = "npm", is_dev = false) => commandFor(manager, { way: "add", name, is_dev });
	assert.equal(add("react"), `npm install "react"`);
	assert.equal(add(" @ann/shop@^1.2.0-beta+1 ", "npm", true), `npm install --save-dev "@ann/shop@^1.2.0-beta+1"`);
	assert.deepEqual(["pnpm", "yarn", "bun"].map(x => add("react@19", x, true)), [`pnpm add --save-dev "react@19"`, `yarn add --dev "react@19"`, `bun add --dev "react@19"`]);
	assert.deepEqual(["npm", "pnpm", "yarn", "bun"].map(x => commandFor(x, { way: "remove", name: "react" })), [`npm uninstall "react"`, `pnpm remove "react"`, `yarn remove "react"`, `bun remove "react"`]);
	assert.equal(commandFor("pnpm", { way: "install", name: "x; rm" }), "pnpm install");
	for (const x of ["", "-g", "--global", "a b", "a;b", "a\"b", "$(a)", "`a`", "a|b", "a&b", "../a", "/a", "a/b", "@a", "https://example.com/a.tgz", "git+ssh://a", "a@file:../b", "a@https://b", "a@1 || 2", "a@>1", "a@$(b)", "a@\"b", "%PATH%", "a\nb", "a@1\n", "é", undefined, {}, ["a"].concat("b")]) {
		if (x === "a@1\n") continue; // the line break is only around it
		assert.throws(() => add(x), /isn't the name/, JSON.stringify(x));
	}
	assert.throws(() => commandFor("npm", { way: "remove", name: "react@1" }), /isn't the name/);
	assert.throws(() => commandFor("npm", { way: "exec", name: "react" }), /isn't known/);
});

test("the packages that are there", async t => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "lilact-doc-")), inner = path.join(root, "parts/shop"), ran = [];
	t.after(() => fs.rmSync(root, { recursive: true }));
	const write = (x, y) => { fs.mkdirSync(path.dirname(path.join(root, x)), { recursive: true }); fs.writeFileSync(path.join(root, x), typeof y === "string" ? y : JSON.stringify(y)); };
	write("pnpm-lock.yaml", "");
	write(".git/HEAD", "");
	write("node_modules/a/package.json", { version: "1.2.3" });
	write("parts/shop/node_modules/@ann/b/package.json", { version: "2.0.0" });
	const project = openPackages(inner, { isTrusted: () => true, onRun: x => ran.push(x), fetch: async x => { ran.push(x); return new Response(JSON.stringify({ objects: [{ package: { name: "react", version: "19.0.0", description: "d" } }, { package: { name: "<b>" } }] })); } });
	assert.deepEqual(project.packages(), { manager: "pnpm", has_file: false, is_trusted: true, list: [] });

	// the first one makes a package.json, as the one above would be taken otherwise
	assert.throws(() => project.changePackages({ way: "install" }), /no package\.json/);
	project.changePackages({ way: "add", name: "a" });
	assert.equal(JSON.parse(fs.readFileSync(path.join(inner, "package.json"), "utf8")).name, "shop");
	assert.deepEqual(ran.splice(0), [`pnpm add "a"`]);
	assert.throws(() => project.changePackages({ way: "add", name: "a; b" }), /isn't the name/);

	write("parts/shop/package.json", { dependencies: { a: "^1.0.0", missing: "*", "../evil": "1" }, devDependencies: { "@ann/b": "workspace:*" } });
	assert.deepEqual(project.packages().list.map(x => [x.name, x.installed, x.is_dev]), [["a", "1.2.3", false], ["missing", undefined, false], ["@ann/b", "2.0.0", true]]);
	// npm would replace a link by a folder that only has the new ones
	fs.renameSync(path.join(inner, "node_modules"), path.join(root, "packages"));
	fs.symlinkSync(path.join(root, "packages"), path.join(inner, "node_modules"), "junction");
	assert.throws(() => project.changePackages({ way: "remove", name: "a" }), /is a link to/);
	assert.deepEqual(ran, []);
	write("parts/shop/package.json", "{");
	assert.throws(() => project.packages(), /has a mistake/);

	assert.deepEqual(await project.searchPackages({ text: "@ann/b@1 2" }), { found: [{ name: "react", version: "19.0.0", description: "d" }] });
	assert.match(ran.pop(), /&text=%40ann%2Fb$/);
	assert.deepEqual(await project.searchPackages({ text: "a" }), { found: [] });
	fs.rmSync(path.join(root, "pnpm-lock.yaml"));
	write("yarn.lock", "");
	assert.equal(findManager(inner), "yarn");
});
