/*
	What an assistant proposes, in the finished look: what is new, and what goes away. Nothing of it is in the files until it is accepted.
*/

import Lilact from "lilact";
import { joinChanges } from "../write.js";
import { makeDraw } from "./drawing.js";
import { Editor } from "./Editor.js";
import { ask } from "./files.js";
import { Icon } from "./icons.jsx";
import { $, $$ } from "./page.js";
import { applyProposal, textAt } from "./tools.js";

const { useMemo, useState } = Lilact;

// Each tag of a comment is a part of its own here
const partsOf = editor => editor.chunks.flatMap(x => {
	if (x.kind !== "tags") return x;
	const parts = [];
	for (const line of x.source.split("\n")) if (/^\s*@[a-zA-Z]/.test(line) || !parts.length) parts.push(line); else parts.push(`${parts.pop()}\n${line}`);
	return parts.map(source => ({ ...x, source: source.trimEnd() }));
});

/** Compares two lists: what is in both of them, in the same order, is "same". */
export function compare(before, after, keyOf = x => x.source) {
	const [a, b] = [before.map(keyOf), after.map(keyOf)], lengths = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
	for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) lengths[i][j] = a[i] === b[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
	const rows = [];
	for (let i = 0, j = 0; i < a.length || j < b.length; ) {
		if (i < a.length && j < b.length && a[i] === b[j]) { rows.push({ state: "same", part: after[j++] }); i++; }
		else if (i < a.length && (j >= b.length || lengths[i + 1][j] >= lengths[i][j + 1])) rows.push({ state: "removed", part: before[i++] });
		else rows.push({ state: "added", part: after[j++] });
	}
	return rows;
}

function Changes({ app, edit: { path, target, before = "", after }, href }) {
	const rows = useMemo(() => {
		const options = { math: app.options.math !== false, tags: !target.page }, shift = target.page || target.module ? 0 : 2;
		const [old, next] = [before, after].map(text => { const editor = new Editor(text, options); return { parts: partsOf(editor), draw: makeDraw(app.drawer, editor, { path, href, shift }) }; });
		return compare(old.parts, next.parts).map(({ state, part }) => ({ state, html: (state === "removed" ? old : next).draw(part, { notes: [] }) }));
	}, [before, after]);
	return rows.map(({ state, html }, i) => <div key={i} className={`change is-${state}`} aria-label={state === "added" ? "New" : state === "removed" ? "Goes away" : undefined} dangerouslySetInnerHTML={{ __html: html }}/>);
}

/** A proposal at its place in the page. */
export function ProposalBox({ app, proposal }) {
	const { edits, is_tried, is_new, note } = proposal, [is_busy, setBusy] = useState(false);
	const act = action => async () => { setBusy(true); try { await action(); } finally { setBusy(false); } };
	const main = edits.filter(x => !x.target.member), members = edits.filter(x => x.target.member);
	return <section className="proposal" aria-label={`A proposal for ${proposal.title}`} data-keep-open>
		<div className="changes">
			{main.map((x, i) => <Changes key={i} app={app} edit={x} href={app.view.href}/>)}
			{members.length > 0 && <dl>{members.map(x => <div key={x.target.member}><dt><code>{x.target.member}</code></dt><dd><Changes app={app} edit={x} href={app.view.href}/></dd></div>)}</dl>}
		</div>
		<footer>
			<span>{note ?? (is_tried ? "Its examples run" : is_new ? "A new page" : "Proposed")}</span>
			<button type="button" disabled={is_busy} onClick={act(() => app.proposals.refuse(proposal))}>Refuse</button>
			<button type="button" disabled={is_busy} onClick={act(() => app.proposals.accept([proposal], { is_edited: true }))}>Accept and edit</button>
			<button type="button" className="main" disabled={is_busy} onClick={act(() => app.proposals.accept([proposal]))}><Icon name="done"/>Accept</button>
		</footer>
	</section>;
}

/** The ones that are waiting, in the panel. */
export function ProposalList({ app }) {
	const list = [...app.proposals.values()];
	if (!list.length) return null;
	return <section className="proposal-list">
		<h3>{list.length} {list.length > 1 ? "proposals wait" : "proposal waits"} for you{list.length > 1 && <button type="button" className="plain" onClick={() => app.proposals.accept(list)}>Accept all</button>}</h3>
		<ul>{list.map(x => <li key={x.id}>
			<button type="button" className="plain" onClick={() => app.proposals.show(x)}>{x.title}</button>
			<button type="button" aria-label={`Refuse ${x.title}`} title="Refuse" onClick={() => app.proposals.refuse(x)}><Icon name="close"/></button>
			<button type="button" aria-label={`Accept ${x.title}`} title="Accept" onClick={() => app.proposals.accept([x])}><Icon name="done"/></button>
		</li>)}</ul>
	</section>;
}

/** The ones that wait, by their ids, and their boxes in the page. */
export class Proposals extends Map {
	preview; // the id of a new page that is shown before it is accepted

	constructor(app) { super(); this.app = app; }
	async add(proposal) { this.set(proposal.id, proposal); await this.keep(proposal.id); this.place(); this.app.tell(); }

	#boxes = [];
	async keep(id) { const value = this.get(id), key = `${this.app.scope}|${id}`; await ask("proposals", "readwrite", x => value ? x.put(value, key) : x.delete(key)).catch(() => {}); }

	// The ones that are kept stay as they are, as one of them can be used at this moment
	hide(kept = []) {
		for (const { root, box, element } of this.#boxes.filter(x => !kept.includes(x))) { box.remove(); if (element && element !== this.app.region?.element) element.hidden = false; queueMicrotask(() => root.unmount()); }
		if (this.app.region) this.app.region.box.hidden = kept.some(x => x.element === this.app.region.element);
		this.#boxes = kept;
	}
	/** Shows the ones of this page at their places. */
	place() {
		const wanted = [...this.values()].map(x => [x, this.preview === x.id ? undefined : this.#elementOf(x)]).filter(([x, element]) => this.preview === x.id || element);
		const isOpen = element => Boolean(element) && element === this.app.region?.element;
		const older = ([x, element]) => this.#boxes.find(y => y.proposal === x && y.element === element && y.is_open === isOpen(element) && y.box.isConnected);
		const added = wanted.filter(x => !older(x));
		if (!added.length && wanted.length === this.#boxes.length) return;
		this.hide(wanted.map(older).filter(Boolean));
		for (const [proposal, element] of added) {
			const is_open = isOpen(element);
			if (is_open && !this.app.region.is_page) continue; // the person is writing there now
			const box = document.createElement("div");
			if (this.preview === proposal.id) this.app.view.textBox().replaceChildren(box);
			else { (is_open ? this.app.region.box : element).after(box); (is_open ? this.app.region.box : element).hidden = true; }
			const root = Lilact.createRoot(box);
			root.render(<ProposalBox app={this.app} proposal={proposal}/>);
			this.#boxes.push({ proposal, element, is_open, box, root });
		}
	}
	#elementOf({ id, href, edits: [{ path }] }) {
		if (href?.split("#")[0] !== this.app.view.href) return;
		if (id.startsWith("page:") || id.startsWith("file:")) return $$("[data-place]", this.app.view.textBox()).find(x => { const place = JSON.parse(x.dataset.place); return place.path === path && (id.startsWith("page:") ? place.begin === undefined : place.kind === "module"); });
		const section = document.getElementById(decodeURIComponent(href.split("#")[1] ?? ""));
		return section && $("[data-place]", section);
	}
	async show(proposal) {
		if (proposal.is_new) {
			await this.app.leave();
			this.preview = proposal.id;
			this.place();
			scrollTo(0, 0);
		}
		else {
			await this.app.view.visit(new URL(proposal.href, this.app.root).href);
			this.#boxes.find(x => x.proposal === proposal)?.box.scrollIntoView({ block: "center" });
		}
		if (innerWidth < 1000) this.app.setPanel(false);
	}
	async refuse({ id }) {
		this.delete(id);
		await this.keep(id);
		if (this.preview === id) { this.preview = undefined; this.hide(); return this.app.view.visit(new URL(this.app.view.href, this.app.root).href, { is_back: true }).then(() => this.app.view.refresh()); }
		this.place();
		this.app.tell();
	}
	async accept(list, { is_edited = false } = {}) {
		this.app.region?.save.now();
		await this.app.region?.saving;
		let made;
		for (const proposal of list) {
			try {
				const [{ path, target, before, after }] = proposal.edits;
				if (target.page && before !== undefined) { // the page can have changed at another place
					const now = await this.app.files.read(path), joined = now === before ? after : joinChanges(before, after, now ?? "");
					if (joined === undefined) { await this.#renew(proposal, now); continue; }
					Object.assign(proposal.edits[0], { before: now, after: joined });
				}
				const files = await applyProposal(proposal, this.app.host);
				this.delete(proposal.id);
				await this.keep(proposal.id);
				for (const [x, text] of files) { this.app.region?.take(x, text, { is_own: true, can_undo: true }); await this.app.files.write(x, text); }
				if (proposal.is_new) made = path;
			}
			catch (error) { if (!error.is_old) { this.app.set({ problem: error.message }); return; } await this.#renew(proposal); }
		}
		this.preview = undefined;
		this.place();
		await this.app.saved();
		if (made) this.app.go(made);
		else if (is_edited && list.length === 1 && !this.app.region) {
			this.app.setEditing(true);
			const element = list[0].id.startsWith("page:") ? undefined : this.#elementOf(list[0]);
			if (element) this.app.openRegion(element);
		}
	}
	// Something was changed since it was proposed. The person sees it against the text of now.
	async #renew(proposal, text) {
		const doc = await this.app.host.readDoc(), edits = [];
		for (const x of proposal.edits) {
			const before = x.target.page ? text ?? await this.app.files.read(x.path) : await textAt(doc, x.target, this.app.host);
			if (before !== undefined) edits.push({ ...x, before });
		}
		this.set(proposal.id, { ...proposal, edits, note: "The text was changed in the meantime. This is how it would be now" });
		if (!edits.length) this.delete(proposal.id);
		await this.keep(proposal.id);
		this.place();
		this.app.tell();
	}
}
