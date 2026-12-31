/*
	Keeps a model to what was asked. The rules tell it the same, but a model can overlook them, or be misled by what it reads.
*/

import { targetOf } from "../edit/tools.js";

/** For one request: how many tools can be used, and how many letters of the project can be read. */
export const LIMITS = { actions: 30, letters: 150000 };

const escape = x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The names and pages that a request is about, as `name:Button`, `file:src/index.ts` and `page:docs/start.md`. What it quotes doesn't count. */
export function mentionedIn(doc, request) {
	const text = request.replace(/^>.*$/gm, ""), found = new Set;
	const has = (x, flags = "") => new RegExp(`(?<![\\w$/-])${escape(x)}(?![\\w$-])`, flags).test(text);
	for (const x of [...doc.pages, ...doc.modules.map(x => x.guide).filter(Boolean)]) if (has(x.path) || x.title?.length > 3 && has(x.title, "i")) found.add(`page:${x.path}`);
	for (const module of doc.modules) {
		if (has(module.path)) found.add(`file:${module.path}`);
		for (const { name } of module.entries) {
			const is_word = /^[a-z]+$/.test(name); // "add an example" isn't about the function add
			if (is_word ? new RegExp(`\`${name}\`|(?<![\\w$.])${name}\\(`).test(text) : has(name)) found.add(`name:${name}`);
		}
	}
	return found;
}

/**
 * Puts a guard before the tools, for one request.
 *
 * - If the request names what it is about, only this can be proposed. Otherwise it is one thing, that the model finds. For anything more, `askMore`
 *   asks the person.
 * - Only a limited amount can be read, and nothing twice.
 *
 * @param {Array} tools - From `createTools`.
 * @param {object} options
 * @param {() => Promise<object>} options.readDoc
 * @param {string} options.request - What the person has written.
 * @param {"everything" | Iterable<string>} [options.scope] - What it is about, if it is known. See {@link mentionedIn}.
 * @param {Iterable<string>} [options.earlier] - What the requests before it were about. It counts if this one names nothing.
 * @param {(target: { id: string, title: string }) => Promise<boolean | "everything">} [options.askMore] - Without it, the answer is no.
 * @param {number} [options.letters]
 * @param {(event: { name: string, args: object, letters: number }) => void} [options.onSent] - Is told what the model receives.
 * @returns {{ tools: Array, targets: Set<string> }} `targets` has what was proposed.
 */
export function guardTools(tools, { readDoc, request, scope, earlier = [], askMore = async () => false, letters = LIMITS.letters, onSent }) {
	const targets = new Set, seen = new Set, refused = new Set;
	let allowed, can_choose, chosen, is_open = scope === "everything", sent = 0;

	async function mayPropose(target) {
		if (is_open || !target) return true; // the tool tells what is wrong with the name
		if (!allowed) {
			const mentioned = scope ? new Set(scope) : mentionedIn(await readDoc(), request);
			can_choose = !mentioned.size;
			allowed = mentioned.size ? mentioned : new Set(earlier);
		}
		if (allowed.has(target.id)) return true;
		if (refused.has(target.id)) return false;
		if (!can_choose) {
			const answer = await askMore(target);
			if (!answer) { refused.add(target.id); return false; }
			if (answer === "everything") is_open = true;
		}
		chosen = can_choose ? target.id : undefined;
		can_choose = false;
		allowed.add(target.id);
		return true;
	}

	const guarded = tools.map(tool => ({ ...tool, async run(args = {}, options) {
		const key = `${tool.name} ${JSON.stringify(args)}`;
		if (tool.is_proposal) {
			const target = targetOf(await readDoc(), args);
			if (!await mayPropose(target)) return `Not proposed: the person didn't ask for a text about ${target.title}. Do only what was asked. If it is important, name it in one sentence at the end.`;
			seen.clear(); // what is read now can be another text
			const result = await tool.run(args, options);
			const is_made = !result.startsWith("Error");
			if (target && is_made) targets.add(target.id);
			if (target && chosen === target.id) { // what couldn't be proposed wasn't its choice
				chosen = undefined;
				if (!is_made) { can_choose = true; allowed.delete(target.id); }
			}
			return result;
		}
		if (seen.has(key)) return "Error: you have already done exactly this, and its result is above.";
		if (sent >= letters) return "Error: you have read as much as is possible for one request. Propose what you know enough about, or tell the person what is missing.";
		const result = await tool.run(args, options);
		if (!result.startsWith("Error")) seen.add(key); // it can be right later
		sent += result.length;
		onSent?.({ name: tool.name, args, letters: result.length });
		return result;
	} }));
	return { tools: guarded, targets };
}
