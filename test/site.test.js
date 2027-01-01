import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { ejectTemplate, findProject, makeSite, writeSite, writeWorkflow } from "../src/node.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const place = fs.mkdtempSync(path.join(os.tmpdir(), "lilact-doc-"));
after(() => fs.rmSync(place, { recursive: true }));

let count = 0;
function folder(files) {
	const root = path.join(place, `project-${++count}`);
	for (const [name, x] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
		fs.writeFileSync(path.join(root, name), typeof x === "string" ? x : JSON.stringify(x));
	}
	return root;
}
function make(root, options) {
	const warnings = [];
	const project = findProject(root, options);
	return { project, warnings, ...makeSite(project, { warn: x => warnings.push(x) }) };
}
const pagesOf = files => [...files.keys()].filter(x => x.endsWith(".html") && !x.startsWith("assets/"));

test("a project without any configuration", () => {
	const { files, warnings, doc } = make(path.join(here, "project"), { config: undefined });
	assert.deepEqual(warnings, []);
	assert.deepEqual(pagesOf(files), ["index.html", "start.html", "math.html", "library.html", "guide/index.html", "api/Button.html", "api/hooks.html", "api/Card.html", "api/internal.html", "api/index.html"]);
	assert.equal(doc.name, "petal-ui");

	const home = files.get("index.html"), start = files.get("start.html"), button = files.get("api/Button.html");
	assert.match(home, /<title>petal-ui<\/title>/);
	assert.match(home, /src="assets\/files\/img\/logo\.svg"/);
	assert.match(home, /href="start\.html"/);
	assert.match(start, /<a href="api\/Button\.html">/); // from ../src/Button.tsx
	assert.match(start, /href="api\/hooks\.html#useCounter"/); // from {@link}
	assert.match(start, /data-live/);
	assert.match(button, /There is only one size/); // from Button.md
	assert.match(button, /https:\/\/github\.com\/example\/petal-ui\/blob\/HEAD\/.*src\/Button\.tsx#L\d+/);
	assert.match(files.get("math.html"), /class="katex-display"/);
	assert.match(files.get("math.html"), /katex\.min\.css/);
	assert.doesNotMatch(home, /katex|live\.js/); // only the pages that need them
	assert.equal(files.get("assets/source/src/index.ts").split("\n")[0], "export { Button, type ButtonProps } from \"./Button.tsx\";");
});

test("every link and every file is there", () => {
	const { files } = make(path.join(here, "project"));
	for (const name of pagesOf(files)) {
		for (const [, link] of files.get(name).matchAll(/(?:href|src)="([^"]+)"/g)) {
			if (/^\w+:/.test(link)) continue;
			const [target, id] = link.split("#");
			const file = target ? path.posix.join(path.posix.dirname(name), target) : name;
			assert.ok(files.has(file), `${name}: ${link}`);
			if (id) assert.ok(files.get(file).includes(`id="${id}"`), `${name}: ${link}`);
		}
	}
});

test("a folder without a package.json", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "lilact-doc-"));
	fs.writeFileSync(path.join(root, "README.md"), "# A\n\n```jsx live\n<b>1</b>\n```\n");
	assert.ok(make(root).files.has("assets/live.html"));
	fs.rmSync(root, { recursive: true });
});

test("the names with # in a package", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "lilact-doc-"));
	const write = (name, text) => { fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); fs.writeFileSync(path.join(root, name), text); };
	write("package.json", JSON.stringify({ name: "a", imports: { "#is-dev": { types: "./x.d.ts", node: "./no.ts", browser: { development: "./src/deep/yes.ts" }, default: "./no.ts" }, "#parts/*.js": "./src/parts/*.ts", "#date": "date-fns" } }));
	write("README.md", "# A\n\n```jsx live\nimport { a } from \"a\"; a\n```\n");
	write("src/index.ts", "import is from '#is-dev';\nimport { b } from \"#parts/b.js\";\nimport d from \"#date\";\nexport const a = is + b;\n");
	write("src/deep/yes.ts", "import { b } from \"#parts/b.js\";\nexport default 1;\n");
	write("src/parts/b.ts", "export const b = 2;\n");
	const { files } = make(root);
	assert.deepEqual(files.get("assets/source/src/index.ts").split("\n").slice(0, 3), ["import is from './deep/yes.ts';", "import { b } from \"./parts/b.ts\";", "import d from \"date-fns\";"]);
	assert.equal(files.get("assets/source/src/deep/yes.ts").split("\n")[0], "import { b } from \"../parts/b.ts\";");
	fs.rmSync(root, { recursive: true });
});

test("what is turned off isn't in the site", () => {
	const { files } = make(path.join(here, "project"), { math: false, search: false, pwa: false, live: false, code: false });
	assert.deepEqual([...files.keys()].filter(x => /katex|assets\/lilact|live|search|sw\.js|manifest|api\//.test(x)), []);
	assert.doesNotMatch(files.get("start.html"), /data-search|data-live|manifest/);
});

test("a folder of texts, and a file of code", () => {
	assert.deepEqual(pagesOf(make(folder({ "b.md": "# B", "a.md": "# A", "more/c.md": "# C" })).files), ["index.html", "b.html", "more/c.html"]);
	assert.deepEqual(make(folder({ "index.js": "export const a = () => 1;" })).doc.modules[0].entries.map(x => x.name), ["a"]);
});

test("the source of what is made", () => {
	const entriesOf = (pkg, ...files) => findProject(folder({ "package.json": { name: "a-package", ...pkg }, ...Object.fromEntries(files.map(x => [x, "export const a = 1;"])) })).entries;
	assert.deepEqual(entriesOf({ main: "dist/index.js" }, "dist/index.js", "src/index.ts"), ["src/index.ts"]);
	assert.deepEqual(entriesOf({ exports: { ".": { types: "./dist/index.d.ts", import: "./dist/index.js" }, "./more": "./dist/more.js", "./package.json": "./package.json" } }, "src/index.tsx", "src/more/index.js"), ["src/index.tsx", "src/more/index.js"]);
	assert.deepEqual(entriesOf({ main: "dist/a.cjs", module: "dist/a.mjs", types: "dist/a.d.ts" }, "dist/a.cjs", "dist/a.mjs", "dist/a.d.ts"), ["dist/a.d.ts"]);
	assert.deepEqual(entriesOf({}, "src/index.jsx", "src/index.test.jsx"), ["src/index.jsx"]);
	assert.deepEqual(entriesOf({}, "src/a.jsx", "src/a.test.jsx", "src/b.jsx"), ["src/a.jsx", "src/b.jsx"]);
});

test("the options of typedoc", () => {
	const root = folder({
		"typedoc.json": `{ // like tsconfig.json
			"entryPoints": ["lib/a.js", "lib/b*.js"], "name": "Another name", "out": "docs", "navigationLinks": { "Blog": "https://a.b" }, "readme": "none", "theme": "default",
		}`,
		"lib/a.js": "export const a = 1;", "lib/b1.js": "export const b = 1;", "README.md": "# No",
	});
	const { project, files } = make(root);
	assert.deepEqual([project.entries, project.name, path.basename(project.out)], [["lib/a.js", "lib/b1.js"], "Another name", "docs"]);
	assert.match(files.get("index.html"), /href="https:\/\/a\.b"[^>]*>Blog/);
	assert.throws(() => findProject(folder({ "lilact-doc.json": { entryPoint: "a" } })), /"entryPoint", that is not known/);
});

test("the imports of the examples, when the files are given by hand", () => {
	const wrongOf = more => make(folder({
		"package.json": { name: "a", main: "src/index.js" }, "src/index.js": "import * as redux from \"redux\";\nexport { redux };\nexport * from \"./one.js\";", "src/one.js": "/** One. */\nexport const one = 1;",
		"README.md": "# A\n\n```js\nimport { one, redux, two } from \"a\";\n```\n", ...more,
	})).check().problems.filter(x => x.is_wrong).map(x => x.message);
	const found = ["An example imports two, that a doesn't export."];
	assert.deepEqual(wrongOf({}), found);
	assert.deepEqual(wrongOf({ "lilact-doc.json": { entryPoints: ["src/one.js"] } }), found);
});

test("the first page is as it is written", () => {
	const mainOf = (files, name = "index.html") => make(folder(files)).files.get(name).match(/<article[^]*<\/article>/)[0];
	assert.doesNotMatch(mainOf({ "README.md": "### A\n\nb\n" }), /<h1/);
	assert.equal(mainOf({ "README.md": "# A\n\nb\n" }).match(/<h1/g).length, 1);
	assert.match(mainOf({ "README.md": "# A", "docs/other.md": "b" }, "other.html"), /<h1[^>]*>other/i);
	assert.match(mainOf({ "README.md": "# A", "package.json": { name: "a", main: "a.js" }, "a.js": "/**\n * A.\n * @param {string} b - c\n * @param d - e\n */\nexport function f(b, d) {}" }, "api/a.html"), /string[^]*?required[^]*>d<(?:(?!required)[^])*$/);
});

test("own templates and styles", () => {
	const root = folder({
		"README.md": "# Hi",
		"doc-theme/Header.jsx": "import Original from \"lilact-doc/theme/Header.jsx\";\nimport Banner from \"./Banner.jsx\";\nexport default () => <><Banner/><Original/></>;",
		"doc-theme/Banner.jsx": "import { useSite } from \"lilact-doc\";\nexport default () => <p>{useSite().doc.name} is here</p>;",
		"doc-theme/style.css": ":root { --accent: teal; }",
		"doc-theme/fonts/own.woff2": "x",
	});
	const { files, project } = make(root, { name: "Project" });
	assert.match(files.get("index.html"), /<p>Project is here<\/p><header/);
	assert.match(files.get("assets/style.css"), /--accent: light-dark[^]*--accent: teal/);
	assert.ok(files.has("assets/fonts/own.woff2"));

	ejectTemplate(project, "code");
	assert.ok(fs.existsSync(path.join(root, "doc-theme/Code.jsx")));
	assert.throws(() => ejectTemplate(project, "code"), /already there/);
	assert.throws(() => ejectTemplate(project, "nothing"), /no template with the name nothing/);

	fs.writeFileSync(path.join(root, "doc-theme/Banner.jsx"), "\nexport default () => <p>{</p>;");
	assert.throws(() => make(root), /Banner\.jsx, line 2/);
});

test("the address of the site", () => {
	const root = folder({ "README.md": "# Hi", "docs/start.md": "# Start", "docs/guide/index.md": "# Guide", "docs/old.md": "---\nhidden: true\n---\n# Old", "package.json": { name: "hi" } });
	const { files } = make(root, { url: "https://example.com/hi" }), canonical = x => files.get(x).match(/<link rel="canonical" href="([^"]*)"/)?.[1];
	assert.equal(canonical("index.html"), "https://example.com/hi/");
	assert.equal(canonical("start.html"), "https://example.com/hi/start.html");
	assert.equal(canonical("guide/index.html"), "https://example.com/hi/guide/");
	assert.deepEqual([...files.get("sitemap.xml").matchAll(/<loc>(.*?)<\/loc>/g)].map(x => x[1]).sort(), ["https://example.com/hi/", "https://example.com/hi/guide/", "https://example.com/hi/start.html"]);
	assert.ok(!files.has("robots.txt"));
	assert.match(make(root, { url: "https://hi.example.com/index.html" }).files.get("robots.txt"), /Sitemap: https:\/\/hi\.example\.com\/sitemap\.xml/);
	assert.ok(!files.get("sw.js").includes("sitemap"));

	const without = make(root).files;
	assert.ok(!without.has("sitemap.xml") && !without.get("index.html").includes("canonical"));
	assert.throws(() => make(root, { url: "example.com" }), /The option "url" should be the address/);
	assert.match(make(folder({ "README.md": "# Hi", "typedoc.json": { hostedBaseUrl: "https://a.b/c/" } })).files.get("index.html"), /canonical" href="https:\/\/a\.b\/c\/"/);

	// without a first page, index.html is a copy of another one
	const code = make(folder({ "src/index.js": "/** One. */\nexport const one = 1;" }), { url: "https://a.b/" }).files;
	assert.match(code.get("index.html"), /canonical" href="https:\/\/a\.b\/api\//);
	assert.ok(!code.get("sitemap.xml").includes("<loc>https://a.b/</loc>"));
});

test("the pages as text", () => {
	const root = folder({
		"README.md": "# Hi\n\nSee [the start](docs/01-start.md#two), ![a picture](docs/a.png), [the code](src/index.ts), [more](https://example.com/a_(b)) and {@link add}.\n\n```md\n[the start](docs/01-start.md)\n```\n\nAlso `[x](docs/01-start.md)`.\n\n[start]: docs/01-start.md\n",
		"docs/01-start.md": "---\ntitle: Start\ndescription: How to begin.\n---\nText, and [back](../README.md).", "docs/a.png": "x", "docs/hidden.md": "---\nhidden: true\n---\n# Secret", "CHANGES.md": "# Changes\n\n## 1.0",
		"package.json": { name: "hi", description: "Says hi.", main: "src/index.ts" },
		"src/index.ts": "/**\n * Adds `b` to `a`, see {@link Options}.\n *\n * # More\n *\n * @param a - The first one.\n * @returns The sum.\n * @example\n * add(1, 2)\n */\nexport function add(a: number, b = 1): number { return a + b; }\n/** What it takes. */\nexport interface Options { /** How it sounds. */ tone?: string }\n",
	});
	const { files } = make(root), home = files.get("index.html.md"), api = files.get("api/index.html.md") ?? files.get([...files.keys()].find(x => /^api\/.*\.html\.md$/.test(x)));
	assert.match(home, /\[the start\]\(start\.html\.md#two\), !\[a picture\]\(assets\/files\/docs\/a\.png\)/);
	assert.match(home, /\[more\]\(https:\/\/example\.com\/a_\(b\)\) and \[`add`\]\(api\/[\w-]+\.html\.md#add\)/);
	assert.match(home, /```md\n\[the start\]\(docs\/01-start\.md\)\n```\n\nAlso `\[x\]\(docs\/01-start\.md\)`/, "a code stays as it is");
	assert.match(home, /\[start\]: start\.html\.md/);
	assert.match(files.get("start.html.md"), /^# Start\n\nText, and \[back\]\(index\.html\.md\)\.\n$/);
	for (const x of [/## add\n\nfunction\n\n```ts\nadd\(a: number, b\?: number\): number\n```/, /Adds `b` to `a`, see \[`Options`\]\([^)]*#Options\)/, /\n### More\n/, /- `a: number` - The first one\./, /\*\*Returns\*\*\n\nThe sum\./, /\*\*Example\*\*\n\n```jsx\nadd\(1, 2\)\n```/, /- `tone\?: string` - How it sounds\./]) assert.match(api, x);
	assert.match(files.get("index.html"), /<link rel="alternate" type="text\/markdown" href="index\.html\.md">/);

	const list = files.get("llms.txt"), all = files.get("llms-full.txt");
	assert.match(list, /^# Hi|^# hi\n\n> Says hi\.\n\n## Pages\n\n- \[Overview\]\(index\.html\.md\)\n- \[Start\]\(start\.html\.md\): How to begin\.\n\n## API\n\n- \[[^\]]+\]\([^)]+\): add, Options\n\n## Optional\n\n- \[Changes\]/);
	assert.ok(!list.includes("Secret") && !all.includes("Secret") && !all.includes("# Changes") && all.includes("## add"));
	assert.match(make(root, { url: "https://a.b/c" }).files.get("llms.txt"), /\[Start\]\(https:\/\/a\.b\/c\/start\.html\.md\)/);
	const without = make(root, { llms: false }).files;
	assert.ok(![...without.keys()].some(x => /\.md$|^llms/.test(x)) && !without.get("index.html").includes("text/markdown"));
});

test("the workflow for GitHub Pages", () => {
	const root = folder({ ".git/HEAD": "ref: refs/heads/next", ".git/refs/remotes/origin/HEAD": "ref: refs/remotes/origin/main", ".git/config": "[remote \"origin\"]\n\turl = git@github.com:Ann/petals.git", "README.md": "# Hi", "package.json": { devDependencies: { lilact: "1" } }, "package-lock.json": {} });
	const given = { out: "public/docs", name: "Ann's: petals", search: false, editor: true };
	const { file, ...about } = writeWorkflow(findProject(root, given), given);
	assert.deepEqual(about, { branch: "main", settings: "https://github.com/Ann/petals/settings/pages", address: "https://ann.github.io/petals/" });
	const text = fs.readFileSync(file, "utf8");
	assert.equal(path.relative(root, file), path.normalize(".github/workflows/docs.yml"));
	for (const x of ["branches: [\"main\"]", "- run: npm ci\n", "- run: \"npx lilact-doc --out public/docs --name 'Ann'\\\\''s: petals' --no-search --editor --url \\\"${{ steps.site.outputs.base_url }}\\\"\"\n", "path: public/docs\n"]) assert.ok(text.includes(x), x);
	assert.throws(() => writeWorkflow(findProject(root), {}), /docs\.yml is already there/);

	// a package in a larger repository, and a folder that has no package
	const large = folder({ ".git/HEAD": "ref: refs/heads/trunk", "pnpm-lock.yaml": "", "packages/a/package.json": {}, "packages/a/README.md": "# A" });
	const inner = fs.readFileSync(writeWorkflow(findProject(path.join(large, "packages/a"))).file, "utf8");
	assert.match(inner, /branches: \["trunk"\][^]*- run: corepack enable && pnpm install --frozen-lockfile\n {6}- run: "npx --yes lilact-doc@\d+\.\d+ --url \\"\$\{\{ steps\.site\.outputs\.base_url \}\}\\""\n {8}working-directory: packages\/a\n[^]*path: packages\/a\/site\n/);
	const texts = folder({ ".git/HEAD": "", "README.md": "# A" });
	assert.ok(!fs.readFileSync(writeWorkflow(findProject(texts)).file, "utf8").includes("install"));
});

test("writing doesn't touch other files", () => {
	const root = folder({ "README.md": "# Hi", "docs/a.md": "# A", "other/a.txt": "x" });
	const { project, files } = make(root);
	writeSite(project, files);
	fs.writeFileSync(path.join(project.out, "CNAME"), "a.b");
	fs.rmSync(path.join(root, "docs/a.md"));
	const next = make(root);
	writeSite(next.project, next.files);
	assert.deepEqual([fs.existsSync(path.join(project.out, "a.html")), fs.existsSync(path.join(project.out, "CNAME"))], [false, true]);
	for (const out of ["other", ".", "..", "docs/.."]) assert.throws(() => writeSite(findProject(root, { out }), files), /Choose another folder|choose another folder/);
});

test("the command", () => {
	const root = folder({ "README.md": "# Hi" });
	const run = (...x) => execFileSync(process.execPath, [path.join(here, "../bin/lilact-doc.js"), ...x], { cwd: root, encoding: "utf8", stdio: "pipe" });
	assert.match(run(), /1 page, \d+ ms/);
	assert.match(run("--out", "public", "--no-search"), /public[\\/]index\.html/);
	assert.ok(!fs.existsSync(path.join(root, "public/assets/search-items.js")));
	assert.match(run("--help"), /--entryPoints/);
	assert.throws(() => run("--nothing"), /Unknown option '--nothing'/);
	assert.throws(() => run("nowhere"), /There is no folder/);
});

test("the editor is only in the sites that want it", () => {
	const root = folder({ "README.md": "# A\n\nSee [[b]].\n", "package.json": { name: "a", main: "a.js" }, "a.js": "/** One. */\nexport function b() {}\nexport const c = 1;\n" });
	const { files } = make(root);
	assert.deepEqual([...files.keys()].filter(x => /edit/.test(x)), []);
	assert.ok([...files].every(([x, text]) => !x.endsWith(".html") || !/data-edit|data-place|data-path/.test(text)));

	const edited = make(root, { editor: true }).files;
	const places = [...edited.get("api/a.html").matchAll(/data-place="([^"]*)"/g)].map(x => JSON.parse(x[1].replace(/&quot;/g, "\"")));
	assert.deepEqual(places.map(x => [x.name, x.begin, x.end]), [["a", -1, undefined], ["b", 0, 11], ["c", 48, undefined]]);
	assert.deepEqual(JSON.parse(edited.get("assets/edit-files.json")).files["README.md"], "# A\n\nSee [[b]].\n");
	assert.deepEqual(JSON.parse(edited.get("assets/edit-index.json")).pages[0].headings, [{ id: "a", text: "A", level: 1 }]);
	assert.match(edited.get("index.html"), /data-edit="site" data-path="README.md"/);
	assert.doesNotMatch(edited.get("assets/editor.js"), /from\s*"lilact"/);
	new Function(edited.get("sw.js"));
});
