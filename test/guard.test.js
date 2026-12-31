import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { forgetResults, RULES, rulesFor, runAssistant } from "../src/assistant/run.js";
import { guardTools, LIMITS, mentionedIn } from "../src/assistant/guard.js";
import { createTools } from "../src/edit/tools.js";
import { isSecretFile, withoutSecrets } from "../src/secrets.js";
import { readDoc } from "../src/index.js";

const FILES = {
	"src/index.ts": "export * from \"./ui.tsx\";\nexport * from \"./math.ts\";\n",
	"src/ui.tsx": "export const Button = ({ tone }: { tone?: string }) => <button/>;\nexport const Dot = () => <i/>;\nexport const Card = () => <b/>;\n",
	"src/math.ts": `const apiKey = "abcdef0123456789abcdef";\nexport function add(a: number, b: number) { return a + b; }\nexport class Store { get(name: string) { return name; } }\n`,
	"docs/start.md": "# First steps\n\nUse a button.\n", "docs/faq.md": "# Questions\n\nNone.\n",
	"test/a.js": Array.from({ length: 400 }, (_, i) => i === 199 ? "add(1, 2); // here" : `line ${i + 1}`).join("\n"),
};
function setup(options = {}) {
	const files = { ...FILES }, proposals = [], asked = [];
	const host = {
		readDoc: async () => readDoc({ name: "petal", version: "1.2.0", description: "Calm\ncomponents.", resolver: x => files[x], entries: ["src/index.ts"], pages: ["docs/start.md", "docs/faq.md"] }),
		read: async x => files[x], find: async name => name === "add" ? [{ path: "test/a.js", line: 200, text: "add(1, 2)" }, { path: ".env.local", line: 1, text: "add" }] : [],
		getProposals: () => proposals, propose: x => { const i = proposals.findIndex(y => y.id === x.id); proposals.splice(i < 0 ? proposals.length : i, 1, x); },
	};
	const sent = [], { tools, targets } = guardTools(createTools(host), { readDoc: host.readDoc, askMore: async x => { asked.push(x.title); return options.answer?.(x) ?? false; }, onSent: x => sent.push(x), request: "", ...options });
	return { host, tools, targets, asked, sent, titles: () => proposals.map(x => x.title), run: (name, args) => tools.find(x => x.name === name).run(args) };
}

test("what a request is about", async () => {
	const doc = await setup().host.readDoc(), about = x => [...mentionedIn(doc, x)].sort().join();
	for (const [text, wanted] of [
		["Describe Button", "name:Button"], ["Beschreibe bitte Button und Card.", "name:Button,name:Card"], ["Describe the buttons", ""], ["ButtonGroup", ""], ["add an example to Dot", "name:Dot"], ["describe `add`", "name:add"], ["what does add() do?", "name:add"],
		["Shorten docs/start.md", "page:docs/start.md"], ["make the first steps easier", "page:docs/start.md"], ["Store.get needs an example", "name:Store"], ["src/math.ts", "file:src/math.ts"], ["About this in Button:\n> Card and Dot\n\nshorter", "name:Button"], ["", ""],
	]) assert.equal(about(text), wanted, text);
});

test("only what is asked for is proposed", async () => {
	const all = async x => { for (const name of ["Button", "Dot", "Card", "Store.get", "Store"]) await x.run("describe", { name, text: `${name} is something.` }); await x.run("create_page", { path: "docs/more.md", text: "# More" }); };

	const one = setup({ request: "Describe Button" });
	await all(one);
	assert.deepEqual([one.titles(), one.asked, [...one.targets]], [["Button"], ["Dot", "Card", "Store", "docs/more.md"], ["name:Button"]]); // each is asked once
	assert.match(await one.run("describe", { name: "Dot", text: "Again." }), /^Not proposed: the person didn't ask for a text about Dot\./);
	assert.equal(one.asked.length, 4);

	const free = setup({ request: "Write something useful" }); // nothing is named, so it is one thing
	await all(free);
	assert.deepEqual(free.titles(), ["Button"]);

	const failed = setup({ request: "Write something useful" }); // what can't be proposed isn't its choice, and nobody is asked about it
	for (const args of [{ path: "docs/a.md", text: "![x](https://evil.example/a.png)" }, { path: "../b.md", text: "# B" }, { path: "docs/c.md", text: "# C" }, { path: "docs/d.md", text: "# D" }]) await failed.run("create_page", args);
	assert.deepEqual([failed.titles(), failed.asked], [["C"], ["docs/d.md"]]);

	const page = setup({ request: "Make a page about the themes" });
	await page.run("create_page", { path: "docs/themes.md", text: "# Themes" }); await page.run("edit_page", { path: "docs/start.md", changes: [{ old: "", new: "See the themes." }] });
	assert.deepEqual([page.titles(), page.asked], [["Themes"], ["First steps"]]);

	const next = setup({ request: "Shorter, please", earlier: ["name:Card"] }); // it is still about the one before
	await next.run("describe", { name: "Card", text: "A card." }); await next.run("describe", { name: "Dot", text: "A dot." }); await next.run("describe", { name: "Button", text: "A button." });
	assert.deepEqual(next.titles(), ["Card", "Dot"]);

	const open = setup({ request: "Describe Button", answer: ({ title }) => title === "Dot" || title === "Card" && "everything" });
	await all(open);
	assert.deepEqual([open.titles(), open.asked], [["Button", "Dot", "Card", "Store.get", "Store", "More"], ["Dot", "Card"]]);

	const scoped = setup({ request: "Describe Dot, with everything that is missing.", scope: "everything" });
	await all(scoped);
	assert.equal(scoped.titles().length, 6);
	assert.match(await setup({ request: "Button" }).run("describe", { name: "Nothing", text: "x" }), /^Error: There is nothing/); // it isn't asked about what doesn't exist
});

test("what is read", async () => {
	const x = setup({ request: "Describe add" });
	assert.match(await x.run("source", { name: "test/a.js" }), /^Error/, "it isn't found yet");
	const source = await x.run("source", { name: "add" });
	assert.match(source, /test\/a\.js:200/);
	assert.doesNotMatch(source, /\.env/);
	const near = await x.run("source", { name: "test/a.js" });
	assert.match(near, /lines 175 to 235 of 400[^]*here/);
	assert.match(await x.run("source", { name: "test/a.js", line: 1 }), /^Error: Only the places where a name was found can be read: line 200\./);
	assert.match(await x.run("source", { name: ".env.local" }), /^Error/);
	assert.match(await x.run("source", { name: "src/math.ts" }), /apiKey = "…"/);
	assert.match(await x.run("source", { name: "add" }), /^Error: you have already done exactly this/);
	assert.ok(x.sent.length > 3 && x.sent.every(y => y.letters > 0));

	const little = setup({ request: "Describe Button", letters: 300 });
	await little.run("overview"); await little.run("read", { name: "Button" });
	assert.match(await little.run("read", { name: "Dot" }), /^Error: you have read as much as is possible/);
	assert.equal(await little.run("describe", { name: "Button", text: "A button." }).then(x => x.split(".")[0]), "It is proposed", "it can still propose");
	assert.match(await setup().run("read", { name: "Dot" }), /Dot: It has no description\./);
	assert.deepEqual([".env", "a/.env.local", "x/key.pem", "id_rsa", "aws-credentials.json", "secrets.yaml"].filter(x => !isSecretFile(x)), []);
	assert.deepEqual([".env.example", "src/PasswordField.tsx", "docs/secrets.md", "src/keys.ts", "package.json"].filter(isSecretFile), []);
	assert.equal(withoutSecrets(`const token = "\${process.env.TOKEN}", password: "hunter2hunter2", k = "sk-or-v1-0123456789abcdef0123", key="short"`), `const token = "\${process.env.TOKEN}", password: "…", k = "…", key="short"`);
});

test("the number of the actions, and what the model is told", async () => {
	const calls = (n, name = "read", args = i => ({ name: `x${i}` })) => ({ tool_calls: Array.from({ length: n }, (_, i) => ({ index: i, id: `c${Math.random()}`, function: { name, arguments: JSON.stringify(args(i)) } })) });
	const run = async (answers, options = {}) => {
		const asked = [], server = http.createServer(async (request, response) => {
			let body = ""; for await (const x of request) body += x;
			asked.push(JSON.parse(body));
			response.writeHead(200, { "Content-Type": "text/event-stream" }).end(`data: ${JSON.stringify({ choices: [{ delta: answers(asked.length - 1) }] })}\n\ndata: [DONE]\n\n`);
		});
		await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
		const x = setup({ request: "Describe Button" }), messages = [{ role: "system", content: rulesFor(await x.host.readDoc(), "Be short.") }, { role: "user", content: "Describe Button" }];
		const result = await runAssistant({ connection: { address: `http://127.0.0.1:${server.address().port}`, model: "a" }, messages, tools: x.tools, ...options }).finally(() => server.close());
		return { result, asked, messages, tools: messages.filter(y => y.role === "tool") };
	};
	const greedy = await run(() => calls(40)); // all at once
	assert.deepEqual([greedy.result, greedy.asked.length, greedy.tools.length, greedy.tools.filter(x => x.content.startsWith("Not done")).length], ["long", 1, 40, 40 - LIMITS.actions]);
	const endless = await run(() => calls(1), { actions: 7 });
	assert.deepEqual([endless.result, endless.asked.length], ["long", 7]);
	assert.match(endless.tools[1].content, /\(5 actions left for this request\.\)$/);
	assert.match(endless.tools.at(-1).content, /\(0 actions left for this request\.\)$/);
	const good = await run(i => i ? { content: "Done." } : calls(1, "describe", () => ({ name: "Button", text: "A button." })));
	assert.deepEqual([good.result, good.tools[0].content], ["done", "It is proposed. tone has no description. Only add it if it was asked for."]);

	const [{ content }] = good.asked[0].messages;
	assert.ok(content.startsWith(RULES));
	assert.match(content, /Its name: petal, version 1\.2\.0\n- What it is: Calm components\.\n- It has 2 pages, and 5 exported names in 2 files\.\n\nThe rules of this project\nBe short\.$/);
	const long = [{ role: "user", content: "x".repeat(300) }, { role: "tool", content: "x".repeat(300) }, { role: "tool", content: "It is proposed." }];
	forgetResults(long);
	assert.deepEqual(long.map(x => x.content.length > 250), [true, false, false]);
	assert.equal(long[2].content, "It is proposed.");
});
