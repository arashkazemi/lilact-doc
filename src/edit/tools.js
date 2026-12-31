/*
	What an assistant can do with a documentation: read it, try an example, and propose a text. It can't change the code, remove anything, or
	save by itself. What it proposes waits for the person.
*/

import { checkDoc, codesOf, givenTo, partsOf, textsOf } from "../check.js";
import { changeParts, textOf } from "../comments.js";
import { headingsOf, textOfBlocks } from "../doc.js";
import { parseInline } from "../markdown.js";
import { search, searchItems } from "../search.js";
import { isSecretFile, withoutSecrets } from "../secrets.js";
import { addComment, addModuleComment, changeComment } from "../write.js";

class Refused extends Error {}
const refuse = message => { throw new Refused(message); };

const SAFE = new Set("a abbr b blockquote br center code dd del details dfn div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p picture pre q s samp small source span strong sub summary sup table tbody td tfoot th thead tr ul var video wbr".split(" "));

/** What a text would load from another place, or run. An assistant can be misled by what it reads, so this never comes from it. */
export function dangersIn(markdown, doc) {
	const found = new Set, document = doc.parse(markdown);
	const all = [document, ...document.notes.values()].flatMap(x => x.blocks);
	const isFar = x => /^\s*(?:[a-z][\w+.-]*:|\/\/|\\)/i.test(x) && !/^\s*data:image\/(?:png|jpeg|gif|webp);/i.test(x), isScript = x => /^[\s\0-\x1f]*(?:javascript|data|vbscript):/i.test(x);
	const checkHTML = text => {
		if (!globalThis.DOMParser) return void found.add(`HTML: ${text.slice(0, 60)}`);
		for (const x of new DOMParser().parseFromString(text, "text/html").querySelectorAll("*:not(html, head, body)")) {
			if (!SAFE.has(x.localName)) found.add(`the element <${x.localName}>`);
			for (const { name, value } of x.attributes) {
				if (/^on/i.test(name) || ["style", "srcdoc", "srcset", "ping", "formaction", "background"].includes(name)) found.add(`the attribute ${name}`);
				else if (/^(?:src|poster)$/.test(name) && isFar(value) || /^(?:href|cite)$/.test(name) && isScript(value)) found.add(`${name}="${value.slice(0, 60)}"`);
			}
		}
	};
	const visit = blocks => { for (const x of blocks) { if (x.t === "html") checkHTML(x.text); if (x.blocks) visit(x.blocks); for (const y of x.items ?? []) visit(y.blocks); } };
	visit(all);
	for (const text of textsOf(all)) {
		const parts = [...partsOf(parseInline(text, document))], tags = parts.filter(x => x.t === "html").map(x => x.text);
		if (tags.length) checkHTML(tags.join(""));
		for (const x of parts) {
			if (x.t === "image" && isFar(x.src)) found.add(`a picture from ${x.src.slice(0, 60)}`);
			if (x.t === "link" && isScript(x.href)) found.add(`a link to ${x.href.slice(0, 40)}`);
		}
	}
	return found;
}

function entryIn(doc, name) {
	const plain = String(name ?? "").replace(/\(\)$/, "").trim();
	const [owner, member] = plain.split(".");
	for (const module of doc.modules) for (const x of module.entries) {
		if (x.name === plain || x.also?.includes(plain)) return { entry: x, module };
		if (member && x.name === owner) { const y = x.members?.find(y => y.name === member); if (y?.signatures) return { entry: y, module, owner: x }; }
	}
}
const moduleIn = (doc, name) => doc.modules.find(x => x.path === name || x.name === name);
const cleanPath = name => String(name ?? "").replace(/^\.?\//, "");
const pageIn = (doc, name) => { const plain = cleanPath(name); return [...doc.pages, ...doc.modules.map(x => x.guide).filter(Boolean)].find(x => x.path === plain || x.href === plain); };

const isPath = path => typeof path === "string" && /^(?:[\w@()+ -][\w@()+. -]*\/)*[\w@()+ -][\w@()+. -]*\.(?:md|markdown)$/i.test(path) && !/(?:^|\/)node_modules\//.test(path);

/** What a call of a proposing tool is about, as `{ id, title }`. The members of something belong to it. */
export function targetOf(doc, { name, path }) {
	if (path !== undefined) { const page = pageIn(doc, path); return !page && !isPath(path) ? undefined : { id: `page:${page?.path ?? cleanPath(path)}`, title: page?.title ?? String(path) }; }
	const { entry, owner } = entryIn(doc, name) ?? {}, file = !entry && moduleIn(doc, name);
	return entry ? { id: `name:${(owner ?? entry).name}`, title: (owner ?? entry).name } : file ? { id: `file:${file.path}`, title: file.path } : undefined;
}

// Where the comment of something is, or where it would be
function placeOf(doc, target) {
	if (target.module) {
		const x = moduleIn(doc, target.module);
		return x && (x.position?.end ? { path: x.path, begin: x.position.begin, end: x.position.end } : { path: x.path, begin: -1 });
	}
	const { entry } = entryIn(doc, target.entry) ?? {};
	const x = target.member ? givenTo(entry).find(y => y.name === target.member) : entry;
	if (!x) return;
	const { path, begin, end } = x.comment ?? x.position ?? { path: x.source?.path, begin: x.source?.begin };
	return path && { path, begin, end };
}
const commentAt = (code, { begin, end }) => end === undefined ? "" : textOf(code.slice(begin, end));

const FENCE = /^( {0,3})(`{3,}|~{3,})([^\n]*)\n([^]*?)\n\1\2/gm;
const cut = (text, length) => text.length > length ? `${text.slice(0, length)}\n… (${text.length - length} more characters)` : text;

/**
 * The tools of an assistant. Each one has a `name`, a `description`, the JSON Schema of its `parameters`, and `run(args, { signal })`, that
 * gives a text.
 *
 * @param {object} host - What the tools work with.
 * @param {() => Promise<object>} host.readDoc - Gives the documentation as it is now, from `readDoc`.
 * @param {(path: string) => Promise<string | undefined>} host.read - Gives the text of a file.
 * @param {(name: string) => Promise<Array<{ path: string, line: number, text: string }>>} [host.find] - Where a name is used.
 * @param {(code: string, options: { signal?: AbortSignal }) => Promise<{ text?: string, error?: { message: string, line?: number } }>} [host.tryExample]
 * @param {(proposal: object) => Promise<void> | void} host.propose - Takes a proposal: `title`, `edits` with `path`, `target`, `before` and `after`.
 * @param {() => Array} [host.getProposals] - The ones that are waiting.
 */
export function createTools(host) {
	const waiting = () => host.getProposals?.() ?? [];
	const readable = new Map; // the lines of the other files that were found
	const found = (path, line) => readable.set(path, [...readable.get(path) ?? [], line]);

	/* Finding things */
	const missing = (doc, name) => { const near = search(itemsOf(doc), String(name), "", 5).map(x => x.n); return refuse(`There is nothing with the name ${name}.${near.length ? ` Did you mean ${near.join(", ")}?` : ""}`); };
	const itemsOf = doc => doc.search_items ??= searchItems(doc, { headingsOf, textOfBlocks });

	/* Showing them */
	const callOf = (entry, owner) => (entry.signatures ?? []).map(x => entry.kind === "component" ? `<${entry.name}>` : `${owner ? `${owner.name}.` : ""}${entry.name}(${x.params.map(y => `${y.rest ? "..." : ""}${y.name}${y.optional && !y.rest ? "?" : ""}${y.type ? `: ${y.type}` : ""}`).join(", ")})${x.returns ? `: ${x.returns}` : ""}`).join("\n");
	const lineOf = x => `- ${x.name}${x.optional ? "?" : ""}${x.type ? `: ${x.type}` : ""}${x.default !== undefined ? ` = ${x.default}` : ""}: ${x.description?.replace(/\s+/g, " ") || "NO DESCRIPTION"}`;
	const problemsOf = (doc, isWanted) => checkDoc(doc).problems.filter(isWanted);
	const tell = x => `- ${x.name ?? x.path}: ${x.message}`;

	// There is one proposal for each thing. What was proposed for its other parts stays.
	async function offer(proposal) {
		const older = waiting().find(x => x.id === proposal.id), isSame = (x, y) => x.path === y.path && JSON.stringify(x.target) === JSON.stringify(y.target);
		const kept = older?.edits.filter(x => !proposal.edits.some(y => isSame(x, y))) ?? [];
		await host.propose({ ...proposal, edits: [...kept, ...proposal.edits], is_tried: proposal.is_tried || kept.length > 0 && older.is_tried });
	}
	const proposalOf = (path, target) => waiting().find(x => x.edits.some(y => y.path === path && JSON.stringify(y.target) === JSON.stringify(target)));

	/* Trying examples */
	let can_run;
	async function tryCode(doc, code, signal, is_live) {
		if (!host.tryExample) return;
		const { package_name } = doc;
		if (package_name && doc.modules.length) {
			const own = [...new Set(doc.modules.flatMap(x => x.entries.map(y => y.name)))].filter(x => {
				if (!/^[\w$]+$/.test(x)) return;
				const word = `(?<![\\w$.])${x.replace(/\$/g, "\\$")}(?![\\w$])`; // it is used, and it isn't made or imported there
				return new RegExp(word).test(code) && !new RegExp(`\\b(?:function\\s*\\*?|class|(?:const|let|var)\\b[^=;]*?)\\s*${word}|\\bimport\\b[^;"']*?${word}[^;"']*?\\bfrom\\b`).test(code);
			});
			if (is_live) own.length = 0; // it has to run in the page as it is
			if (own.length) code = `import { ${own.join(", ")} } from ${JSON.stringify(package_name)};\n${code}`;
			if (code.includes(package_name)) {
				can_run ??= host.tryExample(`import * as own from ${JSON.stringify(package_name)};\n"ready"`, { signal });
				const { error } = await can_run;
				if (error) return { unknown: `The package can't run in the page: ${error.message}` };
			}
			const { error, text } = await host.tryExample(code, { signal });
			return error ? { error: `${error.message}${error.line !== undefined ? ` (line ${error.line + (own.length ? 0 : 1)})` : ""}` } : { text };
		}
		const { error, text } = await host.tryExample(code, { signal });
		return error ? { error: error.message } : { text };
	}
	async function checkExamples(doc, codes, signal, is_live) {
		const notes = [];
		for (const code of codes) {
			const result = await tryCode(doc, code, signal, is_live);
			if (result?.error) refuse(`This example doesn't run: ${result.error}\n\n${cut(code, 400)}\n\nNothing is proposed. Correct the example. It should have everything that it needs${is_live ? `, with its imports, like \`import { … } from ${JSON.stringify(doc.package_name)}\`` : ", and imports of the package can be left out"}.`);
			if (result?.unknown) notes.push(result.unknown);
		}
		return { is_tried: codes.length > 0 && !notes.length && Boolean(host.tryExample), notes };
	}
	function checkText(doc, before, after) {
		const old = dangersIn(before, doc), added = [...dangersIn(after, doc)].filter(x => !old.has(x));
		if (added.length) refuse(`This can't be proposed, as it has ${added.join(", ")}. Use Markdown, and only pictures of the project.`);
	}

	async function pageTextOf(path) {
		const text = await host.read(path), older = proposalOf(path, { page: true });
		return { text, now: older ? older.edits.find(x => x.path === path).after : text, older };
	}

	const text = (description, more) => ({ type: "string", description, ...more });
	const tool = (name, description, properties, required, run) => ({
		name, description, is_proposal: /^(?:describe|edit_page|create_page)$/.test(name), parameters: { type: "object", properties, required, additionalProperties: false },
		async run(args = {}, { signal } = {}) {
			for (const x of required) if (args[x] === undefined || args[x] === null) return `Error: ${x} is missing.`;
			try { return await run(args, signal); }
			catch (error) { if (error instanceof Refused) return `Error: ${error.message}`; if (signal?.aborted) throw error; return `Error: ${error.message}`; }
		},
	});

	return [
		tool("overview", "Lists the pages and what the code exports, and tells what isn't described yet.", {}, [], async () => {
			const doc = await host.readDoc(), { problems, described, count } = checkDoc(doc);
			const open = new Set(problems.filter(x => x.message.startsWith("It has")).map(x => x.name)), partly = new Set(problems.filter(x => x.params).map(x => x.name));
			const long = doc.modules.reduce((sum, x) => sum + x.entries.length, 0) > 250;
			return cut([
				`# ${doc.name}${doc.version ? ` ${doc.version}` : ""}`, doc.description, count ? `${described} of ${count} components, hooks, functions and classes have a description.` : undefined,
				`\n## Pages\n${doc.pages.map(x => `- ${x.path}: ${x.title}`).join("\n") || "There are none."}`,
				...doc.modules.map(x => `\n## ${x.path}${x.text ? "" : " (the file has no description)"}\n${x.entries.filter(y => !long || open.has(y.name)).map(y => `- ${y.name} (${y.kind})${open.has(y.name) ? ": NO DESCRIPTION" : partly.has(y.name) ? ": some of its parts have no description" : ""}`).join("\n")}`),
				waiting().length ? `\nThese are already proposed: ${waiting().map(x => x.title).join(", ")}` : undefined,
			].filter(x => x !== undefined).join("\n"), 24000);
		}),

		tool("search", "Finds names, headings and texts of the documentation.", { text: text("What to look for") }, ["text"], async ({ text }) => {
			const doc = await host.readDoc(), found = search(itemsOf(doc), String(text), "", 20);
			return found.map(x => `- ${x.n} (${x.k})${x.p ? ` in ${x.p}` : ""}${x.s ? `: ${x.s}` : ""}`).join("\n") || "Nothing is found.";
		}),

		tool("read", "Reads one thing: the path of a page, the path of a file of the code for its description, or a name like Button or Store.get. For a name, it gives its types, what is given to it, its comment, and what is missing or wrong.", { name: text("A name or a path") }, ["name"], async ({ name }) => {
			const doc = await host.readDoc(), page = pageIn(doc, name);
			if (page) { const { text, now, older } = await pageTextOf(page.path); return `${older ? "This is the text with what you have already proposed.\n\n" : ""}${cut(now ?? text ?? "", 40000)}`; }

			const { entry, owner } = entryIn(doc, name) ?? {}, module = !entry && moduleIn(doc, name);
			if (module) return `${module.path}: ${module.entries.map(x => x.name).join(", ")}\n\nIts description:\n${module.text || "NO DESCRIPTION"}`;
			if (!entry) return missing(doc, name);
			const code = await host.read(entry.source.path) ?? "", place = placeOf(doc, { entry: name });
			const older = proposalOf(place.path, { entry: owner ? `${owner.name}.${entry.name}` : entry.name });
			const list = givenTo(entry), own = problemsOf(doc, x => x.name === (owner ? `${owner.name}.${entry.name}` : entry.name));
			return cut([
				`${entry.name}, a ${entry.kind} in ${entry.source.path}, line ${entry.source.line}`, callOf(entry, owner) && `\n${callOf(entry, owner)}`, entry.type && `Type: ${entry.type}`,
				list.length && `\n${entry.kind === "component" ? "Props" : entry.kind === "type" ? "Members" : "Parameters"}:\n${list.map(lineOf).join("\n")}`,
				!list.length && entry.members?.length && `\nMembers: ${entry.members.map(x => x.name).join(", ")}`,
				`\nIts comment:\n${commentAt(code, place) || "NONE"}`,
				own.length && `\nMissing or wrong:\n${own.map(tell).join("\n")}`,
				older && `\nYou have already proposed for it:\n${older.edits.map(x => `${x.target.member ? `${x.target.member}: ` : ""}${x.after}`).join("\n")}`,
			].filter(Boolean).join("\n"), 16000);
		}),

		tool("source", "Shows the code of a name, and where else it is used, like in tests. It can also show the lines around such a place.", { name: text("A name, or the path of a file"), line: { type: "integer", description: "For a file: the line that was found" } }, ["name"], async ({ name, line }) => {
			const doc = await host.readDoc(), { entry } = entryIn(doc, name) ?? {};
			if (!entry) {
				const places = readable.get(name), is_module = doc.modules.some(x => x.path === name), wanted = Math.trunc(line) || places?.[0] || 1;
				if (!places && !is_module || isSecretFile(name)) return missing(doc, name);
				if (!is_module && !places.some(x => Math.abs(x - wanted) <= 60)) refuse(`Only the places where a name was found can be read: ${places.map(x => `line ${x}`).join(", ")}.`);
				const lines = (await host.read(name) ?? "").split("\n"), from = Math.max(1, wanted - (is_module ? 5 : 25)), to = Math.min(lines.length, from + (is_module ? 119 : 60));
				return `${name}, lines ${from} to ${to} of ${lines.length}\n\n${withoutSecrets(cut(lines.slice(from - 1, to).join("\n"), 12000))}`;
			}
			const { path, begin, end } = entry.source, code = await host.read(path) ?? "";
			const start = code.lastIndexOf("\n", begin - 1) + 1, used = (await host.find?.(entry.name) ?? []).filter(x => !isSecretFile(x.path) && (x.path !== path || Math.abs(x.line - entry.source.line) > 2)).slice(0, 25);
			found(path, entry.source.line);
			for (const x of used) found(x.path, x.line);
			return `${path}, line ${entry.source.line}\n\n${withoutSecrets(cut(code.slice(start, end ?? start + 3000), 12000))}${used.length ? `\n\nIt is used here:\n${withoutSecrets(used.map(x => `${x.path}:${x.line}  ${x.text.trim().slice(0, 160)}`).join("\n"))}` : ""}`;
		}),

		tool("check", "Tells what isn't described and what is wrong, in everything or for one name or page.", { name: text("A name or the path of a page. Leave it out for everything.") }, [], async ({ name }) => {
			const doc = await host.readDoc(), { described, count } = checkDoc(doc);
			const list = problemsOf(doc, x => !name || x.name === name || x.path === name || x.name?.startsWith(`${name}.`));
			return cut(`${name ? "" : `${described} of ${count} have a description.\n\n`}${list.sort((a, b) => Number(b.is_wrong ?? 0) - Number(a.is_wrong ?? 0)).map(tell).join("\n") || "Nothing is missing or wrong."}`, 16000);
		}),

		...host.tryExample ? [tool("try_example", "Runs an example in a closed frame, in JSX or TypeScript, and gives the text that it draws, or the error. It can import react and the package. What is shown is the default export or the last value.", { code: text("The whole code of the example") }, ["code"], async ({ code }, signal) => {
			const result = await tryCode(await host.readDoc(), String(code), signal);
			return result.unknown ? `Error: ${result.unknown}` : result.error ? `Error: ${result.error}` : `It works. It shows: ${cut(result.text.trim() || "(no text)", 1000)}`;
		})] : [],

		tool("describe", "Proposes the comment of a name, or the description of a file of the code. Give only what should change. The text is Markdown. The code itself can't be changed.", {
			name: text("The name, like Button or Store.get, or the path of a file of the code"),
			text: text("What it is and when it is used. It begins with one short sentence."),
			params: { type: "object", additionalProperties: { type: "string" }, description: "The description of each parameter, prop or member, by its name" },
			returns: text("What a function gives back"),
			examples: { type: "array", items: { type: "string" }, description: "The codes of the examples, without ```. They take the place of the older ones, and each of them has to run by itself." },
		}, ["name"], async ({ name, text, params = {}, returns, examples }, signal) => {
			const doc = await host.readDoc(), { entry, module, owner } = entryIn(doc, name) ?? {}, file = !entry && moduleIn(doc, name), edits = [];
			if (!entry && !file) return missing(doc, name);
			if (typeof params !== "object" || Array.isArray(params)) refuse("params should be an object with a description for each name.");
			if (examples !== undefined && !Array.isArray(examples)) examples = [String(examples)];
			examples = examples?.map(x => String(x).trim().replace(/^```[^\n]*\n([^]*?)\n?```$/, "$1"));
			for (const [key, x] of Object.entries({ text, returns, ...params })) if (x !== undefined && typeof x !== "string") refuse(`${key} should be a text.`);
			if (/^\s*@[a-z]/m.test(String(text ?? "").replace(FENCE, ""))) refuse("The text shouldn't have tags like @param. Give them as params, returns and examples.");

			const title = file ? file.path : owner ? `${owner.name}.${entry.name}` : entry.name, id = `${file ? "file" : "name"}:${title}`, elsewhere = new Map;
			const add = async (target, change) => {
				const place = placeOf(doc, target);
				if (!place) refuse(`${target.member ?? name} can't have a comment.`);
				// two names can share a comment, like a component and the type of its props. Then it stays in the proposal where it already is
				const isHere = x => !x.target.page && x.path === place.path && placeOf(doc, x.target)?.begin === place.begin;
				const other = waiting().map(x => elsewhere.get(x.id) ?? x).find(x => x.id !== id && x.edits.some(isHere));
				if (other) {
					const edits = other.edits.map(x => isHere(x) ? { ...x, after: change(x.after) } : x);
					return void elsewhere.set(other.id, { ...other, edits });
				}
				const older = waiting().find(x => x.id === id)?.edits.find(isHere);
				const before = older?.before ?? commentAt(await host.read(place.path) ?? "", place), after = change(older?.after ?? before);
				if (after.trim() !== before.trim()) edits.push({ path: place.path, target, before, after });
			};
			if (file) {
				if (!text) refuse("The text is missing.");
				checkText(doc, file.text ?? "", text);
				await add({ module: file.path }, old => changeParts(old, { text }));
			}
			else {
				const list = givenTo(entry), names = list.map(x => x.name), unknown = Object.keys(params).filter(x => !names.includes(x));
				if (unknown.length) refuse(`${entry.name} has no ${unknown.join(", ")}. ${names.length ? `These can be described: ${names.join(", ")}.` : "There is nothing that is given to it."}`);
				if (returns !== undefined && !entry.signatures || returns !== undefined && entry.kind === "component") refuse(`${entry.name} gives nothing back that can be described.`);
				checkText(doc, "", [text, returns, ...Object.values(params)].filter(Boolean).join("\n\n"));
				const own_name = owner ? `${owner.name}.${entry.name}` : entry.name, is_typed = entry.kind === "component" || entry.kind === "type";
				const own = {}; // the ones that are described in the comment itself. The props of a type have their own comments.
				for (const [x, value] of Object.entries(params)) {
					const member = list.find(y => y.name === x);
					if (is_typed && (member.source || member.position)) await add({ entry: own_name, member: x }, () => value.trim());
					else if (entry.kind === "type") refuse(`${x} can't be described by itself.`);
					else own[entry.kind === "component" ? `props.${x}` : x] = value;
				}
				if (text !== undefined || returns !== undefined || examples || Object.keys(own).length) await add({ entry: own_name }, old => changeParts(old, { text, params: own, returns, examples }, entry.kind === "component" ? names.map(x => `props.${x}`) : names));
			}
			if (!edits.length && !elsewhere.size) return "Nothing would change.";
			const { is_tried, notes } = await checkExamples(doc, examples ?? [], signal);
			for (const x of elsewhere.values()) await host.propose(x);
			if (edits.length) await offer({ id, title, href: entry?.href ?? (owner ? `${module.href}#${owner.id}.${entry.name}` : file.href), edits, is_tried });
			const left = entry ? givenTo(entry).filter(x => !x.description && !params[x.name]).map(x => x.name) : [];
			return `It is proposed.${left.length ? ` ${left.join(", ")} ${left.length > 1 ? "have" : "has"} no description. Only add it if it was asked for.` : ""}${notes.length ? ` The examples aren't tried. ${notes[0]}` : ""}`;
		}),

		tool("edit_page", "Proposes changes of a page. Each change has a piece of its text that is there exactly once, and what takes its place. An empty `old` adds the text at the end.", {
			path: text("The path of the page, like docs/start.md"),
			changes: { type: "array", minItems: 1, items: { type: "object", properties: { old: text("The exact text"), new: text("The new text") }, required: ["old", "new"], additionalProperties: false } },
		}, ["path", "changes"], async ({ path, changes }, signal) => {
			const doc = await host.readDoc(), page = pageIn(doc, path);
			if (!page) return missing(doc, path);
			const { text, now, older } = await pageTextOf(page.path), has_returns = /\r\n/.test(now);
			let next = now.replace(/\r\n/g, "\n");
			for (const x of [changes].flat()) {
				if (typeof x?.old !== "string" || typeof x?.new !== "string") refuse("Each change needs `old` and `new`.");
				if (!x.old) { next = `${next.trimEnd()}\n\n${x.new.trim()}\n`; continue; }
				const count = next.split(x.old).length - 1;
				if (count !== 1) refuse(`This text is ${count ? `${count} times` : "not"} in the page, so nothing is proposed:\n${cut(x.old, 300)}`);
				next = next.replace(x.old, () => x.new);
			}
			if (has_returns) next = next.replace(/\n/g, "\r\n");
			if (next === text) return "Nothing would change.";
			return proposePage(doc, { path: page.path, title: page.title, href: page.href, before: text, after: next, was: now, older }, signal);
		}),

		tool("create_page", "Proposes a new page. It begins with a heading like `# The first steps`. The pages of a package are usually in docs/.", { path: text("The path, like docs/start.md"), text: text("The whole page, in Markdown") }, ["path", "text"], async ({ path, text }, signal) => {
			const doc = await host.readDoc();
			if (!isPath(path)) refuse("The path should be like docs/start.md.");
			if (await host.read(path) !== undefined) refuse("There is already a page with this path. Use edit_page.");
			if (!/^\s*(?:---\n[^]*?\n---\s*)?#\s/.test(text)) refuse("The page should begin with a heading, like `# The first steps`.");
			return proposePage(doc, { path, title: text.match(/^#\s+(.*)$/m)[1].trim(), before: undefined, after: `${text.trim()}\n`, was: "" }, signal);
		}),
	];

	async function proposePage(doc, { path, title, href, before, after, was }, signal) {
		checkText(doc, before ?? "", after);
		const codes = text => [...codesOf(doc.parse(text).blocks)].filter(x => /\blive\b/.test(x.info)).map(x => x.text.trimEnd());
		const old = codes(was);
		const { is_tried, notes } = await checkExamples(doc, codes(after).filter(x => !old.includes(x)), signal, true);
		await offer({ id: `page:${path}`, title, href, edits: [{ path, target: { page: true }, before, after }], is_tried, is_new: before === undefined });
		return `It is proposed.${notes.length ? ` The examples aren't tried. ${notes[0]}` : ""}`;
	}
}

/** The text that a proposal is about, as it is now. */
export async function textAt(doc, target, host) { const place = placeOf(doc, target); return place && commentAt(await host.read(place.path) ?? "", place); }

/**
 * Makes the new texts of the files from a proposal.
 *
 * @param {object} proposal
 * @param {object} host - The same one as for {@link createTools}.
 * @returns {Promise<Map<string, string>>} The paths with their new texts. It fails if something was changed since the proposal was made.
 */
export async function applyProposal({ edits }, host) {
	const doc = await host.readDoc(), files = new Map, found = [];
	for (const x of edits) {
		if (x.target.page) {
			if ((await host.read(x.path)) !== x.before) throw Object.assign(new Error(`${x.path} was changed in the meantime.`), { is_old: true });
			files.set(x.path, x.after);
			continue;
		}
		const place = placeOf(doc, x.target);
		if (!place) throw Object.assign(new Error(`${x.target.entry ?? x.target.module} isn't there any more.`), { is_old: true });
		const code = files.get(place.path) ?? await host.read(place.path);
		if (commentAt(code, place).trim() === x.after.trim()) continue; // it already is
		if (commentAt(code, place).trim() !== x.before.trim()) throw Object.assign(new Error(`The comment of ${x.target.entry ?? x.target.module} was changed in the meantime.`), { is_old: true });
		files.set(place.path, code);
		found.push([place, x.after]);
	}
	for (const [place, after] of found.sort(([a], [b]) => b.begin - a.begin)) { // the last one first, so the places of the others stay
		const code = files.get(place.path);
		files.set(place.path, place.end !== undefined ? changeComment(code, place, after) : place.begin < 0 ? addModuleComment(code, after) : addComment(code, place.begin, after));
	}
	return files;
}
