/*
	The site in real browsers: node test/browser.mjs [chromium] [firefox] [webkit]
*/

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import playwright from "playwright";
import { findProject, makeSite, serve } from "../src/node.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "project");
let failed = 0;
const make = is_watching => makeSite(findProject(root), { is_watching }).files;

// A server that can go away
let files = make(false), is_down = false;
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", webmanifest: "application/manifest+json" };
const server = http.createServer((request, response) => {
	if (is_down) return void request.socket.destroy();
	const name = new URL(request.url, "http://localhost").pathname.slice(1) || "index.html", x = files.get(name);
	if (x === undefined) return void response.writeHead(404).end();
	response.writeHead(200, { "Content-Type": TYPES[name.split(".").at(-1)] ?? "application/octet-stream" }).end(x.copy ? fs.readFileSync(x.copy) : x);
});
await new Promise(resolve => server.listen(0, resolve));
const address = `http://localhost:${server.address().port}/`;

const phone = { viewport: { width: 390, height: 780 }, hasTouch: true };
const TESTS = {
	async "a live example runs, and can be changed"(page) {
		await page.goto(`${address}start.html`);
		const button = page.frameLocator("iframe").first().locator("button"), field = page.locator(".live textarea").first(), problem = page.locator(".problem").first();
		await button.click();
		await button.click();
		assert.equal(await button.textContent(), "Pressed 2 times");
		const code = await field.inputValue();
		await field.fill(code.replace("Pressed", "Clicked"));
		await page.frameLocator("iframe").first().getByText("Clicked 2 times").waitFor(); // the state is kept
		await field.fill(code.replace("return", "retrn"));
		await problem.getByText("(line 6)").waitFor();
		await field.fill(code);
		await problem.waitFor({ state: "hidden" });
		assert.equal(await button.textContent(), "Pressed 2 times");
		const [a, b] = [await field.boundingBox(), await page.locator(".live pre code").first().boundingBox()];
		assert.ok(Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.height - b.height) < 2, "the field covers the code");
	},
	async "a library, and an example without its code"(page) {
		await page.goto(`${address}library.html`);
		await page.frameLocator("iframe").first().getByText("****").waitFor();
		await page.frameLocator("iframe").nth(1).getByText("Only the result").waitFor();
		assert.equal(await page.locator(".live .code").nth(1).isVisible(), false);
	},
	async "a router in an example"(page) {
		await page.goto(`${address}library.html`);
		const frame = page.frameLocator("iframe").last();
		await frame.getByText("first").waitFor();
		await frame.getByText("go").click();
		await frame.getByText("second").waitFor();
		assert.match(page.url(), /library\.html$/);
	},
	async "the search by the keyboard"(page) {
		await page.goto(`${address}guide/themes.html`);
		await page.keyboard.press("/");
		await page.keyboard.type("usecuonter");
		await page.locator(".results a").first().waitFor();
		await page.keyboard.press("Enter");
		await page.waitForURL(/api\/hooks\.html#useCounter$/);
		await page.keyboard.press("Control+k");
		await page.locator("dialog[open]").waitFor();
		await page.keyboard.press("Escape");
		assert.equal(await page.locator("dialog[open]").count(), 0);
	},
	async "the search on a phone"(page) {
		await page.goto(`${address}index.html`);
		await page.locator("[data-search]").click();
		await page.keyboard.type("butn");
		await page.locator(".results a").first().waitFor();
		const box = await page.locator("dialog").boundingBox();
		assert.deepEqual([box.x, box.width], [0, 390]);
		await page.goBack();
		assert.equal(await page.locator("dialog[open]").count(), 0);
		assert.match(page.url(), /index\.html$/);
		await page.locator("[data-search]").click();
		await page.keyboard.type("butn");
		await page.locator(".results a").first().click();
		await page.waitForURL(/api\/Button\.html/);
	},
	async "the menu on a phone"(page) {
		// nothing slides away if the window gets narrow, as some browsers begin with a wide one
		await page.setViewportSize({ width: 1200, height: 780 });
		await page.goto(`${address}api/Button.html`);
		assert.equal(await page.locator("#sidebar").isVisible(), true);
		await page.setViewportSize({ width: 390, height: 780 });
		assert.equal(await page.evaluate(() => document.querySelector("#sidebar").getAnimations().length), 0);

		await page.goto(`${address}api/Button.html`);
		assert.equal(await page.locator("#sidebar").isVisible(), false);
		await page.locator("[data-menu]").click();
		assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#sidebar")).transitionDuration.startsWith("0.18s")), true); // here it does
		await page.locator("#sidebar").getByText("First steps").click();
		await page.waitForURL(/start\.html$/);
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing is wider than the screen");
	},
	async "the theme is kept"(page) {
		await page.goto(address);
		const color = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
		const before = await color();
		await page.locator("[data-theme-switch]").click();
		const after = await color();
		assert.notEqual(before, after);
		await page.reload();
		assert.equal(await color(), after);
	},
	async "it follows the changes"(page) {
		const served = await serve(() => watched, 4600);
		let watched = make(true);
		try {
			await page.goto(served.address);
			await page.waitForTimeout(500); // until it listens
			watched = new Map(watched).set("index.html", watched.get("index.html").replaceAll("Small components", "Changed components"));
			served.reload();
			await page.getByText("Changed components").waitFor();
		}
		finally { await page.goto("about:blank"); served.close(); }
	},
	async "without a connection"(page, name) {
		if (name !== "chromium") return "only in Chromium";
		await page.goto(address);
		await page.evaluate(() => navigator.serviceWorker.ready);
		await page.waitForFunction(() => caches.keys().then(async x => x.length && (await (await caches.open(x[0])).keys()).length > 20));
		is_down = true;
		try {
			await page.goto(`${address}start.html`);
			await page.frameLocator("iframe").first().getByText("Pressed 0 times").waitFor();
		}
		finally { is_down = false; }
	},
};

// The service worker of the pages is only tried in Chromium. With it, the other test browsers no longer let a test answer the requests.
const WORKERS = { chromium: "allow", firefox: "block", webkit: "block" };

for (const name of process.argv.length > 2 ? process.argv.slice(2) : ["chromium", "firefox", "webkit"]) {
	const browser = await playwright[name].launch();
	for (const [title, run] of Object.entries(TESTS)) {
		const context = await browser.newContext({ ...title.includes("phone") && phone, serviceWorkers: WORKERS[name] });
		context.setDefaultTimeout(10000);
		const page = await context.newPage(), errors = [];
		page.on("pageerror", x => errors.push(x.message));
		try {
			const note = await run(page, name);
			assert.deepEqual(errors, []);
			console.log(`  ok    ${name}: ${title}${note ? ` (${note})` : ""}`);
		}
		catch (error) { failed++; console.log(`  FAIL  ${name}: ${title}\n${error.stack}`); }
		await context.close();
	}
	await browser.close();
}
server.close();
server.closeAllConnections();
console.log(failed ? `${failed} failed` : "All of them passed.");
process.exit(failed ? 1 : 0);
