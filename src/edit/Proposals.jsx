/*
	What an assistant proposes, in the finished look: what is new, and what goes away. Nothing of it is in the files until it is accepted.
*/

import Lilact from "lilact";
import { makeDraw } from "./drawing.js";
import { Editor } from "./Editor.js";
import { Icon } from "./icons.jsx";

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
			{main.map((x, i) => <Changes key={i} app={app} edit={x} href={app.href}/>)}
			{members.length > 0 && <dl>{members.map(x => <div key={x.target.member}><dt><code>{x.target.member}</code></dt><dd><Changes app={app} edit={x} href={app.href}/></dd></div>)}</dl>}
		</div>
		<footer>
			<span>{note ?? (is_tried ? "Its examples run" : is_new ? "A new page" : "Proposed")}</span>
			<button type="button" disabled={is_busy} onClick={act(() => app.refuse(proposal))}>Refuse</button>
			<button type="button" disabled={is_busy} onClick={act(() => app.accept([proposal], { is_edited: true }))}>Accept and edit</button>
			<button type="button" className="main" disabled={is_busy} onClick={act(() => app.accept([proposal]))}><Icon name="done"/>Accept</button>
		</footer>
	</section>;
}

/** The ones that are waiting, in the panel. */
export function ProposalList({ app }) {
	const list = [...app.proposals.values()];
	if (!list.length) return null;
	return <section className="proposal-list">
		<h3>{list.length} {list.length > 1 ? "proposals wait" : "proposal waits"} for you{list.length > 1 && <button type="button" className="plain" onClick={() => app.accept(list)}>Accept all</button>}</h3>
		<ul>{list.map(x => <li key={x.id}>
			<button type="button" className="plain" onClick={() => app.showProposal(x)}>{x.title}</button>
			<button type="button" aria-label={`Refuse ${x.title}`} title="Refuse" onClick={() => app.refuse(x)}><Icon name="close"/></button>
			<button type="button" aria-label={`Accept ${x.title}`} title="Accept" onClick={() => app.accept([x])}><Icon name="done"/></button>
		</li>)}</ul>
	</section>;
}
