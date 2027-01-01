/* A text of the page while it is being written. */

import Lilact from "lilact";
import { textOf } from "../comments.js";
import { drawMath } from "../math.js";
import { addComment, addModuleComment, changeComment, joinChanges, joinOwn, placeOfComment, versionOf } from "../write.js";
import { makeDraw } from "./drawing.js";
import { Editor } from "./Editor.js";
import { $$, html, later, showLive } from "./page.js";
import { Surface } from "./Surface.jsx";

const { useLayoutEffect, useRef, useState, useSyncExternalStore } = Lilact;

// A text of the page that is being edited: a Markdown file, or a comment of the code
export class Region {
	is_changed = false;
	constructor(app, element, place, code, event) {
		Object.assign(this, { app, element, place, code, is_page: place.begin === undefined && place.path === html.dataset.path });
		const { begin, end } = place;
		const text = begin === undefined ? code : end === undefined ? "" : textOf(code.slice(begin, end));
		this.editor = new Editor(text, { math: app.options.math !== false, tags: begin !== undefined, onChange: () => this.save() });
		this.save = later(() => { this.saving = this.#save(); }, 700);

		this.box = document.createElement("div");
		this.box.className = "edit-box";
		element.after(this.box);
		this.finished = [...element.childNodes]; // two headings can't have the same id
		element.replaceChildren();
		element.hidden = true;
		this.title = element.previousElementSibling?.matches("h1") ? element.previousElementSibling : undefined; // the one that comes from the name of the file
		this.root = Lilact.createRoot(this.box);
		this.root.render(<RegionView region={this} app={app} event={event}/>);
	}

	async #save() {
		const { place, editor } = this, { path, begin, end } = place, { text } = editor;
		let next = text;
		if (begin !== undefined) {
			if (end === undefined && !text.trim()) return;
			next = end !== undefined ? changeComment(this.code, place, text) : begin < 0 ? addModuleComment(this.code, text) : addComment(this.code, begin, text);
			if (next !== this.code) {
				const version = versionOf(this.code), more = next.length - this.code.length, at = end !== undefined ? begin : placeOfComment(this.code, begin);
				this.place = { ...place, begin: at, end: text.trim() ? end !== undefined ? end + more : next.indexOf("*/", at) + 2 : undefined, version: versionOf(next) };
				for (const x of $$("[data-place]")) { // the other comments of this file
					const other = JSON.parse(x.dataset.place);
					if (x === this.element || other.path !== path || other.begin === undefined || other.version !== version) continue;
					if (other.begin > begin) { other.begin += more; if (other.end !== undefined) other.end += more; }
					x.dataset.place = JSON.stringify({ ...other, version: versionOf(next) });
				}
			}
		}
		const { code } = this;
		if (next === code) return;
		this.code = next;
		this.is_changed = true;
		await this.app.files.write(path, next, code);
		this.app.markDrafts();
		if (this.app.region === this) await this.app.saved();
	}

	/** The file was changed somewhere else, or at another place of this page. */
	take(path, text = "", { is_own = false, can_undo = false } = {}) {
		if (path !== this.place.path || text === this.code) return;
		const { begin, end } = this.place;
		if (begin === undefined) { // what is typed since the last saving should stay
			const base = this.code, mine = this.editor.text, joined = (is_own ? joinOwn : joinChanges)(base, mine, text);
			if (joined === undefined) return void this.app.files.oppose(path, mine, base, text, is_own);
			this.code = text;
			if (can_undo) this.editor.replace(joined); else this.editor.replace(joined, base, text);
			if (joined !== text) this.save();
			return;
		}
		const comment = end !== undefined && this.code.slice(begin, end), at = comment ? text.indexOf(comment) : -1;
		if (at >= 0 && text.indexOf(comment, at + 1) < 0) this.place = { ...this.place, begin: at, end: at + comment.length, version: versionOf(text) };
		else { this.app.region = undefined; this.app.set({ problem: `${path} was changed, and this comment with it.` }); this.remove(); this.app.view.refresh(); return; }
		this.code = text;
	}

	remove() {
		this.element.replaceChildren(...this.finished);
		this.element.hidden = false;
		if (this.title) this.title.hidden = false;
		this.box.remove();
		queueMicrotask(() => this.root.unmount());
	}
}

function RegionView({ region, app, event }) {
	useSyncExternalStore(app.subscribe, () => app.version, () => app.version);
	useSyncExternalStore(region.editor.subscribe, () => region.editor.version, () => region.editor.version);
	const { editor, place, is_page } = region, shift = place.begin === undefined || place.kind === "module" ? 0 : 2;
	const draw = makeDraw(app.drawer, editor, { path: place.path, href: app.view.href, shift, entry_href: place.kind && `${app.view.href}#${place.name}` });
	const kept = useRef(draw);
	kept.current = draw;
	const [stable] = useState(() => (...x) => kept.current(...x));

	useLayoutEffect(() => {
		if (is_page) return;
		const [first] = editor.chunks;
		if (first) editor.open(first.id, -1); else editor.insertAfter(undefined, "");
	}, []);

	const has_title = editor.chunks.some(x => x.block?.t === "heading" && x.block.level === 1 || x.kind === "html" && /<h1\b/i.test(x.source));
	useLayoutEffect(() => { if (region.title) region.title.hidden = is_page && has_title; }, [has_title]);

	const params = (place.params ?? []).filter(x => !new RegExp(`@(?:param|prop|property|arg)\\s+(?:\\{[^}]*\\}\\s*)?\\[?${x}\\b`).test(editor.source));
	return <Surface editor={editor} draw={stable} drawMath={drawMath} shift={shift} is_page={is_page} names={app.doc.names} params={params} onAddFile={x => app.addPicture(x)}
		placeholder={is_page ? "Write here, or press / for more" : `Describe ${place.name ?? "this"}`} onSave={() => region.save.now()} onLeave={() => { if (!is_page) app.leave(); else region.save.now(); }} onDrawn={x => showLive(app.root, x)} onOpenLink={x => app.openLink(x)}
		onAsk={app.options.assistant ? text => { app.asked = `About this in ${place.name ?? place.path}:\n> ${text.replace(/\n/g, "\n> ")}\n\n`; app.setPanel(true); } : undefined}/>;
}
