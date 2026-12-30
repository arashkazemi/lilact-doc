/*
	The editor in real browsers: node test/editor.mjs [chromium] [firefox] [webkit]
*/

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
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
async function startServer(folder, port = 0) {
	const child = spawn(process.execPath, [path.join(root, "bin/lilact-doc.js"), folder, "--edit", "--port", String(port || 4650 + Math.floor(Math.random() * 300))], { stdio: "pipe" });
	let output = "";
	child.stderr.on("data", x => { output += x; });
	const url = await new Promise((resolve, reject) => {
		child.stdout.on("data", x => { output += x; const found = output.match(/http:\S+/)?.[0]; if (found) resolve(found); });
		child.on("exit", () => reject(new Error(output)));
	});
	return { url, port: Number(new URL(url).port), stop: () => new Promise(resolve => { child.removeAllListeners("exit"); child.on("exit", resolve); child.kill(); }) };
}
async function withProject(run) {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "lilact-doc-"));
	fs.cpSync(path.join(root, "test/project"), folder, { recursive: true });
	const started = await startServer(folder);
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
		await page.getByRole("option", { name: "frac" }).waitFor();
		await press("Enter");
		await type("1");
		await is(`${TEXT.replace("The end.", "The [end](https://a.b).")}\n$$\n\\frac{1}{}\n$$\n`);
		await page.locator(".formula-result .katex").waitFor();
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
			shadowRoot.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true, composed: true }));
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
		await withProject(async ({ url, read, write }) => {
			await page.goto(`${url}start.html`);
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
	async "--edit: the comments of the code"(page) {
		await withProject(async ({ url, read, write }) => {
			const before = read("src/Button.tsx");
			write("src/hooks.ts", read("src/hooks.ts").replace(/\/\*\* Joins.*\n/, ""));
			await page.goto(`${url}api/Button.html`);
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
	async "--edit: an empty folder, and a server that goes away"(page, name) {
		const folder = fs.mkdtempSync(path.join(os.tmpdir(), "lilact-doc-")), read = x => fs.existsSync(path.join(folder, x)) ? fs.readFileSync(path.join(folder, x), "utf8") : undefined;
		let started = await startServer(folder);
		try {
			await page.goto(started.url);
			await page.locator(".after").click();
			await page.keyboard.type("Hello");
			await until(() => read("README.md") === "Hello\n" || read("README.md") === "Hello", "the first page is written");
			await started.stop();
			await page.keyboard.type(" world");
			await page.locator(".edit-state", { hasText: "Kept here until the server is back" }).waitFor();
			started = await startServer(folder, started.port);
			await until(() => /^Hello world\n?$/.test(read("README.md")), "it is sent when the server is back", 20000);
			await page.locator(".edit-state", { hasText: "Saved" }).waitFor();
		}
		finally { await started.stop(); fs.rmSync(folder, { recursive: true, force: true }); }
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
for (const name of wanted.length ? wanted : ["chromium", "firefox", "webkit"]) {
	const browser = await playwright[name].launch();
	for (const [title, run] of Object.entries(TESTS)) {
		if (only && !title.includes(only)) continue;
		const context = await browser.newContext(title.includes("on a phone") ? { viewport: { width: 390, height: 780 }, hasTouch: true, ...name !== "firefox" && { isMobile: true } } : { viewport: { width: 1300, height: 900 } });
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
