import assert from "node:assert/strict";
import test from "node:test";
import { readDoc } from "../src/index.js";
import { applyProposal, createTools, dangersIn } from "../src/edit/tools.js";

const FILES = {
	"src/Button.tsx": "export interface ButtonProps {\n\t/** How it looks. */\n\ttone?: \"plain\" | \"lilac\";\n\tonPress(): void;\n}\n\n/** A button. */\nexport function Button({ tone = \"plain\", onPress }: ButtonProps) {\n\treturn <button onClick={onPress}/>;\n}\n\nexport const Dot = ({ size = 1 }: { size?: number }) => <i/>;\n",
	"src/index.ts": "export * from \"./Button.tsx\";\nexport * from \"./math.js\";\n",
	"src/math.js": "/**\n * Adds.\n *\n * @param {number} a\n * @since 1\n */\nexport function add(a, b) { return a + b; }\n",
	"docs/start.md": "# Start\n\nUse a button.\n\nUse it twice.\n",
};

function setup(files = { ...FILES }, more = {}) {
	const proposals = [], tried = [];
	const host = {
		readDoc: async () => readDoc({ name: "petal", package_name: "petal", resolver: x => files[x], entries: ["src/index.ts"], pages: Object.keys(files).filter(x => x.endsWith(".md")) }),
		read: async x => files[x], find: async name => name === "add" ? [{ path: "test/a.js", line: 3, text: "add(1, 2)" }] : [],
		tryExample: async code => { tried.push(code); return /broken/.test(code) ? { error: { message: "broken isn't defined", line: 1 } } : { text: "ok" }; },
		getProposals: () => proposals,
		propose: x => { const i = proposals.findIndex(y => y.id === x.id); if (i >= 0) proposals.splice(i, 1, x); else proposals.push(x); }, ...more,
	};
	const tools = createTools(host);
	const run = (name, args) => tools.find(x => x.name === name).run(args);
	const apply = async (x = proposals[0]) => { for (const [path, text] of await applyProposal(x, host)) files[path] = text; };
	return { files, proposals, tried, run, apply, tools };
}

test("reading", async () => {
	const { run, tools } = setup();
	for (const x of tools) assert.ok(/^[a-z_]+$/.test(x.name) && x.description && x.parameters.type === "object" && x.parameters.required);
	const overview = await run("overview");
	assert.match(overview, /2 of 3 components/);
	assert.match(overview, /- docs\/start\.md: Start/);
	assert.match(overview, /- Dot \(component\): NO DESCRIPTION/);
	const button = await run("read", { name: "Button" });
	assert.match(button, /- tone\?: .*"plain".*: How it looks\./);
	assert.match(button, /- onPress.*: NO DESCRIPTION/);
	assert.equal(await run("read", { name: "docs/start.md" }), FILES["docs/start.md"]);
	assert.match(await run("read", { name: "Buton" }), /^Error: There is nothing with the name Buton\. Did you mean Button/);
	const source = await run("source", { name: "add" });
	assert.match(source, /export function add\(a, b\)[^]*test\/a\.js:3 {2}add\(1, 2\)/);
	assert.match(await run("source", { name: ".env" }), /^Error/);
	assert.match(await run("source", { name: "test/a.js" }), /^test\/a\.js, lines 1/); // it was found before
	assert.match(await run("search", { text: "button" }), /- Button \(component\)/);
	assert.match(await run("check", {}), /- Button: onPress has no description\./);
	assert.match(await run("read", {}), /^Error: name is missing/);
});

test("describing", async () => {
	const { run, proposals, apply, files, tried } = setup();
	assert.equal(await run("describe", { name: "Button", text: "Starts an action.", params: { onPress: "Called by a click." }, examples: ["<Button onPress={() => {}}/>"] }), "It is proposed.");
	assert.deepEqual(files, FILES, "nothing is written before it is accepted");
	assert.deepEqual(tried, ["import * as own from \"petal\";\n\"ready\"", "import { Button } from \"petal\";\n<Button onPress={() => {}}/>"]);
	assert.equal(proposals[0].is_tried, true);
	await run("describe", { name: "Button", params: { tone: "The color." } }); // it is added to the older one
	assert.equal(proposals.length, 1);
	await apply();
	assert.equal(files["src/Button.tsx"], FILES["src/Button.tsx"].replace("How it looks.", "The color.").replace("\tonPress", "\t/** Called by a click. */\n\tonPress").replace("/** A button. */", "/**\n * Starts an action.\n *\n * @example\n * <Button onPress={() => {}}/>\n */"));
});

test("describing functions, parts inside of a line, and files", async () => {
	const { run, proposals, apply, files } = setup();
	await run("describe", { name: "add", params: { b: "The second.", a: "The first." }, returns: "The sum." });
	await apply();
	assert.equal(files["src/math.js"], FILES["src/math.js"].replace(" * @param {number} a\n", " * @param {number} a - The first.\n * @param b - The second.\n * @returns The sum.\n"));
	proposals.length = 0;
	await run("describe", { name: "Dot", text: "A dot.", params: { size: "How large." } });
	await apply();
	assert.match(files["src/Button.tsx"], /\/\*\* A dot\. \*\/\nexport const Dot = \(\{ size = 1 \}: \{ \/\*\* How large\. \*\/ size\?: number \}\)/);
	proposals.length = 0;
	await run("describe", { name: "src/math.js", text: "Numbers." });
	await apply();
	assert.match(files["src/math.js"], /^\/\*\*\n \* Numbers\.\n \*\n \* @module\n \*\/\n\n\/\*\*\n \* Adds\./);
	const doc = await setup(files).run("overview");
	assert.match(doc, /3 of 3/);
});

test("what can't be proposed", async () => {
	const { run, proposals, files, apply } = setup(), describe = x => run("describe", { name: "Button", ...x });
	assert.match(await describe({ params: { nothing: "x" } }), /Button has no nothing\. These can be described: tone, onPress/);
	assert.match(await describe({ text: "x", examples: ["broken"] }), /This example doesn't run: broken isn't defined[^]*Nothing is proposed/);
	assert.match(await describe({ text: "One\n@param a" }), /shouldn't have tags/);
	assert.match(await describe({ returns: "x" }), /gives nothing back/);
	assert.match(await run("edit_page", { path: "docs/start.md", changes: [{ old: "Use", new: "x" }] }), /2 times in the page/);
	assert.match(await run("edit_page", { path: "docs/start.md", changes: [{ old: "Nothing", new: "x" }] }), /not in the page/);
	for (const path of ["../a.md", "/a.md", "docs/../../a.md", ".github/a.md", "a.js", "node_modules/a.md", "docs/start.md"]) assert.match(await run("create_page", { path, text: "# A" }), /^Error/, path);
	for (const text of ["![x](https://evil.example/?q=1)", "![x][y]\n\n[y]: //evil.example/a.png", "[x](javascript:alert(1))", "[x](<java&#115;cript:alert(1)>)", "a <img src=x onerror=alert(1)> b", "<script>1</script>", "- <iframe src=x>", "| a |\n|---|\n| ![](http://e.x) |"]) {
		assert.match(await run("edit_page", { path: "docs/start.md", changes: [{ old: "", new: text }] }), /^Error: This can't be proposed/, text);
		assert.match(await describe({ text }), /^Error: This can't be proposed/, text);
	}
	assert.deepEqual(proposals, []);
	assert.equal(await run("edit_page", { path: "docs/start.md", changes: [{ old: "twice", new: "`Array<script>` [often](https://a.b)" }] }), "It is proposed.");
	files["docs/start.md"] += "More.\n";
	await assert.rejects(apply(), /was changed in the meantime/);
	assert.ok([...dangersIn("![x](a.png) `<script>`", await readDoc({ name: "a", resolver: () => undefined }))].length === 0);
});

test("pages", async () => {
	const { run, proposals, apply, files, tried } = setup();
	await run("create_page", { path: "docs/more.md", text: "# More\n\n```jsx live\n<Button/>\n```" });
	assert.equal(tried.at(-1), "<Button/>", "it is tried as it will be in the page");
	await run("edit_page", { path: "docs/start.md", changes: [{ old: "twice", new: "often" }] });
	await run("edit_page", { path: "docs/start.md", changes: [{ old: "often", new: "always" }] });
	assert.equal(proposals.length, 2);
	for (const x of proposals) await apply(x);
	assert.equal(files["docs/start.md"], FILES["docs/start.md"].replace("twice", "always"));
	assert.equal(files["docs/more.md"], "# More\n\n```jsx live\n<Button/>\n```\n");
});

test("a comment that two names share is in one proposal", async () => {
	const { run, proposals, apply, files } = setup();
	await run("describe", { name: "ButtonProps", params: { onPress: "Called by a click." } });
	assert.equal(await run("describe", { name: "Button", params: { onPress: "Called by a click or a key." } }), "It is proposed.");
	assert.equal(proposals.length, 1);
	await run("describe", { name: "Button", text: "Starts an action.", params: { onPress: "Called by a press." } });
	assert.deepEqual(proposals.map(x => [x.title, x.edits.length]), [["ButtonProps", 1], ["Button", 1]]);
	for (const x of proposals) await apply(x);
	assert.match(files["src/Button.tsx"], /\/\*\* Called by a press\. \*\/\n\tonPress/);
	assert.match(files["src/Button.tsx"], /Starts an action/);
});

test("an example gets the imports of the package that it leaves out", async () => {
	const { run, tried } = setup(), of = async code => { await run("try_example", { code }); return tried.at(-1).slice(0, -code.length); };
	const line = "import { Button } from \"petal\";\n";
	assert.equal(await of("const { a } = Button({});\na"), line);
	assert.equal(await of("export default function App() {\n\treturn <Button/>;\n}"), line);
	for (const x of ["const Button = 1;", "const { a, Button } = x;", "function Button() {}\n1", "import {\n\tButton,\n} from \"petal\";\n<Button/>", "import { Button as B } from \"petal\"; <B/>", "a.Button", "ButtonX"]) assert.equal(await of(x), "", x);
});
