/*
	The editor in a site of lilact-doc: it takes the place of the texts in the finished pages, saves them, and keeps the page and its index
	as they will be.
*/

import Lilact from "lilact";
import own from "virtual:theme";
import { textOf } from "../comments.js";
import { docOf, readDoc } from "../doc.js";
import { drawMath } from "../math.js";
import { createIndex, drawSite } from "../site.js";
import { addComment, addModuleComment, changeComment, joinChanges, placeOfComment, versionOf } from "../write.js";
import { slugOf } from "../markdown.js";
import { drawerOf } from "./DocEditor.jsx";
import { makeDraw } from "./drawing.js";
import { Editor } from "./Editor.js";
import { Files, FolderFiles, ServerFiles } from "./files.js";
import { Icon, Tool } from "./icons.jsx";
import { Menu } from "./Menu.jsx";
import { Surface } from "./Surface.jsx";
import { makeZip } from "./zip.js";

const { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } = Lilact;

const html = globalThis.document?.documentElement;
const $ = (selector, from = document) => from.querySelector(selector);
const $$ = (selector, from = document) => [...from.querySelectorAll(selector)];
const later = (action, wait) => { let timeout; const call = (...x) => { clearTimeout(timeout); timeout = setTimeout(() => { timeout = undefined; action(...x); }, wait); }; call.now = () => { if (timeout) { clearTimeout(timeout); timeout = undefined; action(); } }; return call; };

/** Draws a site from its sources. It is called in a worker. */
export function drawPack({ project, options, files, theme }) {
	const doc = readDoc({ ...project, resolver: x => typeof files[x] === "string" ? files[x] : undefined, math: options.math, sort: options.sort, excludeNotDocumented: options.excludeNotDocumented });
	const site = drawSite(doc, { theme: x => theme[x], base: x => own[x] }, options);
	return { files: new Map([...site.files, ["assets/edit-index.json", JSON.stringify(createIndex(doc))]]) };
}

class App {
	#listeners = new Set;
	version = 0;
	is_editing = false;
	dialog = null;
	subscribe = listener => { this.#listeners.add(listener); return () => this.#listeners.delete(listener); };
	tell() { this.version++; for (const x of this.#listeners) x(); }
	set(values) { Object.assign(this, values); this.tell(); }

	async open({ kind, token }) {
		this.kind = kind;
		this.root = new URL(html.dataset.root || "./", location.href).href;
		this.href = decodeURIComponent(location.pathname.slice(new URL(this.root).pathname.length)).replace(/(^|\/)$/, "$1index.html");
		this.cache = await globalThis.caches?.open(`lilact-doc-edits:${this.root}`).catch(() => undefined);
		for (const x of ["edit.css", "katex/katex.min.css"]) this.addStyle(x);

		this.files = new Files({ scope: this.root, place: kind === "server" ? new ServerFiles(this.root, token) : undefined, readKept: async path => (await this.pack()).files[path] });
		this.files.check = async files => {
			const { project } = await this.pack(), known = [project.readme, ...project.pages, ...project.entries].filter(Boolean);
			if (known.length && !(await Promise.all(known.slice(0, 5).map(x => files.read(x)))).some(x => x !== undefined)) throw new Error(`${files.folder.name} isn't the folder of this project, as ${known[0]} isn't in it.`);
		};
		this.files.subscribe(event => {
			if (event.joined) this.region?.take(event.joined, event.text);
			this.tell();
		});
		await this.files.open();
		if (kind === "server") { if (this.files.state === "saved" && this.files.shown.size) await this.forget(); }
		else if (this.files.shown.size) {
			const { files } = await this.pack();
			await this.files.forget((path, content) => files[path] === content);
			if (!this.files.shown.size) await this.forget();
		}
		this.markDrafts();
		await this.readIndex();

		if (kind === "server") {
			const listen = () => {
				const events = new EventSource(new URL("lilact-doc-changes", this.root));
				events.onmessage = async () => { this.region?.save.now(); await this.region?.saving; this.refresh(); for (const x of new Set([html.dataset.path, this.region?.place.path])) if (x) this.files.look(x); };
				events.onopen = () => { if (this.files.drafts.size) this.files.send().then(() => this.saved()); };
				events.onerror = () => { if (events.readyState === EventSource.CLOSED) setTimeout(listen, 2000); };
			};
			listen();
		}
		addEventListener("online", () => this.files.send());
		addEventListener("focus", () => { if (this.files.place?.kind === "folder" && this.region) this.files.look(this.region.place.path); });
		addEventListener("pagehide", () => this.region?.save.now());
		document.addEventListener("click", event => this.click(event));
		addEventListener("keydown", event => {
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); this.region?.save.now(); }
		});
		// Nothing but the text, while something is written
		addEventListener("keydown", event => { if (this.region && event.composedPath().some(x => x.classList?.contains("source-text")) && event.key.length === 1) html.classList.add("is-writing"); });
		for (const x of ["pointermove", "pointerdown", "scroll"]) addEventListener(x, event => { if (x !== "pointermove" || event.movementX || event.movementY) html.classList.remove("is-writing"); }, { passive: true });
	}

	addStyle(name) {
		const href = new URL(`assets/${name}`, this.root).href;
		if ($$("link[rel=stylesheet]").some(x => x.href === href)) return;
		const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href });
		$("link[href$=\"assets/style.css\"]")?.before(link) ?? document.head.append(link);
		if (name === "edit.css") document.head.append(link);
	}

	// A file of the site, with the changes that are only in this browser
	async load(name) {
		const url = new URL(name, this.root).href;
		if (this.kind === "server") try { const response = await fetch(url, { cache: "no-store" }); if (response.ok) return await response.text(); if (response.status === 404) return; } catch { /* the server is away */ }
		const kept = await this.cache?.match(url);
		if (kept) return kept.text();
		const response = await fetch(url);
		return response.ok ? response.text() : undefined;
	}
	pack() { return this.packed ??= fetch(new URL("assets/edit-files.json", this.root)).then(x => x.json()); }
	async readIndex() {
		this.index = JSON.parse(await this.load("assets/edit-index.json"));
		this.options ??= (await this.pack()).options;
		this.doc = docOf(this.index, this.options);
		const { theme } = await this.pack();
		this.drawer = drawerOf(this.doc, x => theme[x], this.options, (path, root) => this.addressOf(path, root));
		this.tell();
	}
	addresses = new Map;
	addressOf(path, root) {
		const content = this.files.shown.get(path)?.content;
		if (!(content instanceof Blob)) return `${root}assets/files/${encodeURI(path)}`;
		if (!this.addresses.has(path)) this.addresses.set(path, URL.createObjectURL(content));
		return this.addresses.get(path);
	}
	markDrafts() { try { const name = `lilact-doc-edits:${this.root}`; this.files.shown.size || this.files.drafts.size ? localStorage.setItem(name, "1") : localStorage.removeItem(name); } catch { /* it isn't allowed */ } }

	/** After something is saved, the pages are made again: by the server, or here. */
	async saved() {
		this.markDrafts();
		if (this.kind === "server" && this.files.state !== "away") { if (this.files.shown.size && !this.files.drafts.size) await this.forget(); return this.refresh(); }
		await this.draw();
		await this.refresh();
	}
	async forget() { await this.files.forget(); await globalThis.caches?.delete(`lilact-doc-edits:${this.root}`); this.cache = await globalThis.caches?.open(`lilact-doc-edits:${this.root}`).catch(() => undefined); this.markDrafts(); }

	async draw() {
		const pack = await this.pack(), files = { ...pack.files }, { project } = pack;
		let { pages, readme } = project;
		for (const [path, { content }] of this.files.shown) {
			if (content instanceof Blob) { await this.cache?.put(new URL(`assets/files/${encodeURI(path)}`, this.root).href, new Response(content)); continue; }
			files[path] = content;
			if (!/\.(?:md|markdown)$/i.test(path) || path === readme) continue;
			pages = pages.filter(x => x !== path);
			if (content !== undefined) pages.push(path);
		}
		this.worker ??= new Worker(new URL("assets/editor-worker.js", this.root), { type: "module" });
		const id = this.drawn_id = (this.drawn_id ?? 0) + 1;
		const { result, error } = await new Promise(resolve => {
			const listen = ({ data }) => { if (data.id === id) { this.worker.removeEventListener("message", listen); resolve(data); } };
			this.worker.addEventListener("message", listen);
			this.worker.postMessage({ id, pack: { ...pack, files, project: { ...project, pages } } });
		});
		if (error) { this.set({ problem: error }); return; }
		if (id !== this.drawn_id) return;
		const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json" };
		await Promise.all([...result.files].map(([name, text]) => this.cache?.put(new URL(encodeURI(name), this.root).href, new Response(text, { headers: { "Content-Type": `${TYPES[name.split(".").at(-1)]}; charset=utf-8` } }))));
	}

	/** Takes what is new from the page that is made again. The text that is being written stays. */
	refresh = () => this.refreshing = (this.refreshing ?? Promise.resolve()).then(() => this.#refresh()).catch(error => { console.error(error); });
	async #refresh() {
		const [text] = await Promise.all([this.load(this.href), this.readIndex()]);
		if (text === undefined) return;
		const page = new DOMParser().parseFromString(text, "text/html");
		document.title = page.title;
		const sidebar = $("#sidebar"), next = $("#sidebar", page);
		if (sidebar && next) {
			const open = new Map($$("details", sidebar).map(x => [$("summary a", x)?.textContent, x.open])), { scrollTop } = sidebar;
			sidebar.innerHTML = next.innerHTML;
			for (const x of $$("details", sidebar)) x.open = open.get($("summary a", x)?.textContent) ?? x.open;
			sidebar.scrollTop = scrollTop;
		}
		for (const x of [".contents", ".ends", ".brand"]) { const [old, now] = [$(x), $(x, page)]; if (old && now && old.innerHTML !== now.innerHTML) old.innerHTML = now.innerHTML; }

		const [text_now, text_next] = [this.textBox(), this.textBox(page)];
		if (!this.region) {
			if (text_now.innerHTML !== text_next.innerHTML) text_now.innerHTML = text_next.innerHTML;
			this.region_old?.root.unmount();
			this.region_old = undefined;
			globalThis.lilactDocLive?.watch(text_now);
		}
		else { // the other texts are at new places in their files
			const [old, now] = [text_now, text_next].map(x => $$("[data-place]", x));
			if (old.length === now.length) old.forEach((x, i) => { if (x !== this.region.element) x.dataset.place = now[i].dataset.place; });
		}
		globalThis.lilactDoc?.follow();
		this.tell();
	}
	textBox(page = document) { return $("article.text, main article", page) ?? $("main", page) ?? page.body; }

	setEditing(is_editing) {
		if (is_editing === this.is_editing) return;
		this.is_editing = is_editing;
		html.classList.toggle("is-editing", is_editing);
		try { sessionStorage.setItem("lilact-doc-mode", is_editing ? "edit" : "read"); } catch { /* it isn't allowed */ }
		if (is_editing && html.dataset.path) this.openRegion($$("[data-place]", this.textBox()).find(x => JSON.parse(x.dataset.place).path === html.dataset.path));
		if (!is_editing) this.leave();
		this.tell();
	}

	click(event) {
		if (!this.is_editing || event.defaultPrevented || event.button) return;
		const element = event.target.closest?.("[data-place]");
		if (!element || element === this.region?.element || this.region?.is_page || event.target.closest("a[href], button, summary, input, textarea, iframe") && !(event.target.closest("a[href]") && false)) return;
		event.preventDefault();
		this.openRegion(element, event);
	}

	async openRegion(element, event) {
		if (!element) return;
		await this.leave();
		if (!element.isConnected) return; // the page was made again
		const place = JSON.parse(element.dataset.place);
		const code = await this.files.read(place.path) ?? "";
		if (place.begin !== undefined && versionOf(code) !== place.version) { this.set({ problem: `${place.path} was changed. The page is being made again.` }); return this.saved(); }
		this.region = new Region(this, element, place, code, event);
		this.set({ problem: undefined });
	}

	/** Closes the text that is open, and saves it. */
	async leave() {
		const { region } = this;
		if (!region) return;
		this.region = undefined;
		region.editor.close();
		region.save.now();
		await region.saving;
		if (region.is_changed) { this.region_old = region; await this.saved(); }
		else region.remove();
	}

	async addPicture(file) {
		const from = this.region?.place.path ?? html.dataset.path ?? "";
		const extension = file.name.match(/\.\w+$/)?.[0].toLowerCase() ?? `.${file.type.split("/")[1].replace(/\+.*/, "").replace("jpeg", "jpg")}`;
		const name = slugOf(file.name.replace(/\.\w+$/, "")) || "picture";
		const folder = /^(?:docs?|documentation|guides?|pages)\//.test(from) ? from.split("/")[0] : this.index.pages.some(x => x.path.startsWith("docs/")) || this.index.modules.length ? "docs" : "";
		const { path } = await this.files.add(`${folder ? `${folder}/` : ""}pictures/${name}${extension}`, file);
		this.tell();
		const up = from.split("/").slice(0, -1), to = path.split("/");
		while (up.length && up[0] === to[0]) { up.shift(); to.shift(); }
		return "../".repeat(up.length) + to.join("/");
	}

	async makePage(path, title) {
		if (await this.files.read(path) !== undefined) throw new Error(`There is already a file with the name ${path}.`);
		await this.leave();
		await this.files.write(path, `# ${title}\n`);
		await this.saved();
		this.go(path);
	}
	go(path) {
		const page = this.index.pages.find(x => x.path === path) ?? this.index.modules.find(x => x.path.replace(/\.\w+$/, "") === path.replace(/\.\w+$/, ""));
		if (!page) throw new Error(`${path} is written, but it isn't a page of this site. The option "pages" tells which files are.`);
		try { sessionStorage.setItem("lilact-doc-mode", "edit"); } catch { /* it isn't allowed */ }
		location.href = new URL(encodeURI(page.href), this.root).href;
	}
	async removePage() {
		const { path } = html.dataset;
		this.region?.remove();
		this.region = undefined;
		await this.files.write(path, undefined);
		await this.saved();
		location.href = this.root;
	}
	async movePage(to) {
		const { path } = html.dataset;
		if (to === path) return;
		if (await this.files.read(to) !== undefined) throw new Error(`There is already a file with the name ${to}.`);
		await this.leave();
		const text = await this.files.read(path);
		await this.files.write(to, text);
		await this.files.write(path, undefined);
		await this.saved();
		this.go(to);
	}

	download() {
		const files = new Map;
		const add = async () => { for (const [path, { content }] of this.files.shown) if (content !== undefined) files.set(path, typeof content === "string" ? content : new Uint8Array(await content.arrayBuffer())); };
		return add().then(() => {
			const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(makeZip(files)), download: `${slugOf(this.index.name) || "documentation"}-changes.zip` });
			link.click();
			setTimeout(() => URL.revokeObjectURL(link.href), 60000);
		});
	}
}

// A text of the page that is being edited: a Markdown file, or a comment of the code
class Region {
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
				const more = next.length - this.code.length, at = end !== undefined ? begin : placeOfComment(this.code, begin);
				this.place = { ...place, begin: at, end: text.trim() ? end !== undefined ? end + more : next.indexOf("*/", at) + 2 : undefined, version: versionOf(next) };
				for (const x of $$("[data-place]")) { // the other comments of this file
					const other = JSON.parse(x.dataset.place);
					if (x === this.element || other.path !== path || other.begin === undefined) continue;
					if (other.begin > begin) { other.begin += more; if (other.end !== undefined) other.end += more; }
					x.dataset.place = JSON.stringify({ ...other, version: versionOf(next) });
				}
			}
		}
		if (next === this.code) return;
		this.code = next;
		this.is_changed = true;
		await this.app.files.write(path, next);
		this.app.markDrafts();
		if (this.app.region === this) await this.app.saved();
	}

	/** The file was changed somewhere else. */
	take(path, text = "") {
		if (path !== this.place.path || text === this.code) return;
		const { begin, end } = this.place;
		if (begin === undefined) { // what is typed since the last saving should stay
			const base = this.code, mine = this.editor.text, joined = joinChanges(base, mine, text);
			if (joined === undefined) return void this.app.files.oppose(path, mine, base, text);
			this.code = text;
			this.editor.replace(joined);
			if (joined !== text) this.save();
			return;
		}
		const comment = end !== undefined && this.code.slice(begin, end), at = comment ? text.indexOf(comment) : -1;
		if (at >= 0 && text.indexOf(comment, at + 1) < 0) this.place = { ...this.place, begin: at, end: at + comment.length, version: versionOf(text) };
		else { this.app.region = undefined; this.app.set({ problem: `${path} was changed, and this comment with it.` }); this.remove(); this.app.refresh(); return; }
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
	const draw = makeDraw(app.drawer, editor, { path: place.path, href: app.href, shift, entry_href: place.kind && `${app.href}#${place.name}` });
	const kept = useRef(draw);
	kept.current = draw;
	const [stable] = useState(() => (...x) => kept.current(...x));

	useLayoutEffect(() => {
		if (is_page) return;
		const x = event?.clientX, y = event?.clientY, [first] = editor.chunks;
		if (!first) return editor.insertAfter(undefined, "");
		editor.open(first.id, -1);
		if (x === undefined) return;
	}, []);

	const has_title = editor.chunks.some(x => x.block?.t === "heading" && x.block.level === 1 || x.kind === "html" && /<h1\b/i.test(x.source));
	useLayoutEffect(() => { if (region.title) region.title.hidden = is_page && has_title; }, [has_title]);

	const params = (place.params ?? []).filter(x => !new RegExp(`@(?:param|prop|property|arg)\\s+(?:\\{[^}]*\\}\\s*)?\\[?${x}\\b`).test(editor.source));
	return <Surface editor={editor} draw={stable} drawMath={drawMath} shift={shift} is_page={is_page} names={app.doc.names} params={params} onAddFile={x => app.addPicture(x)}
		placeholder={is_page ? "Write here, or press / for more" : `Describe ${place.name ?? "this"}`} onSave={() => region.save.now()} onLeave={() => { if (!is_page) app.leave(); else region.save.now(); }} onDrawn={showLive}/>;
}

// The live examples run in the text that is edited too
function showLive(element) {
	if (!element.querySelector("[data-live]")) return;
	if (globalThis.lilactDocLive) globalThis.lilactDocLive.watch(element);
	else import(/* @vite-ignore */ new URL("assets/live.js", app.root).href).catch(() => {});
}

/* What is in the page around the text */

const STATES = {
	saved: ["Saved"], saving: ["Saving"], kept: ["Kept in this browser"], away: ["Kept here until the server is back"], conflict: ["Changed at two places"], refused: ["Not saved"],
};

function Tools() {
	useSyncExternalStore(app.subscribe, () => app.version, () => app.version);
	const { files, is_editing, kind } = app, [menu, setMenu] = useState();
	const own_state = files.state === "saved" && files.shown.size && files.place?.kind !== "folder" ? "kept" : files.state;
	const [state] = STATES[own_state], has_problem = own_state === "conflict" || own_state === "refused";
	const is_file = Boolean(html.dataset.path);
	const items = [
		{ id: "new", title: "New page", icon: "plus", run: () => app.set({ dialog: "new" }) },
		...is_file ? [
			{ id: "page", title: "This page", icon: "page", run: () => app.set({ dialog: "page" }) },
			{ id: "remove", title: "Remove this page", icon: "remove", run: () => app.set({ dialog: "remove" }) },
		] : [],
		...kind === "site" ? [
			...globalThis.showDirectoryPicker && files.place?.kind !== "folder" ? [{ id: "folder", title: files.older_folder ? `Go on in the folder ${files.older_folder.name}` : "Write into a folder", icon: "tag", is_first: true, run: openFolder }] : [],
			...files.shown.size ? [{ id: "download", title: "Download what is changed", icon: "down", run: () => app.download() }, { id: "discard", title: "Undo all the changes", icon: "undo", run: () => app.set({ dialog: "discard" }) }] : [],
		] : [],
	];
	const [chosen, setChosen] = useState(0);
	const say = own_state === "saved" && !is_editing ? "" : state;
	return <>
		<button type="button" className={`edit-state${has_problem ? " is-problem" : ""}`} data-keep-open hidden={!say} onClick={() => app.set({ dialog: own_state === "conflict" ? "conflict" : "state" })} aria-live="polite">{say}</button>
		<button type="button" className="edit-toggle" data-keep-open aria-pressed={is_editing} onClick={() => app.setEditing(!is_editing)}><Icon name={is_editing ? "done" : "pen"}/>{is_editing ? "Done" : "Edit"}</button>
		<button type="button" className="round" data-keep-open aria-label="More" aria-haspopup="true" onClick={event => { const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect(); setChosen(0); setMenu({ left: right - 270, top, bottom }); }}><Dots/></button>
		{menu && <Menu items={items} chosen={chosen} onChoose={setChosen} onPick={x => { setMenu(); x.run(); }} onClose={() => setMenu()} at={menu} is_focused label="More"/>}
	</>;
}
const Dots = () => <svg className="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{[6, 12, 18].map(x => <circle key={x} cx={x} cy="12" r="1.7"/>)}</svg>;

async function openFolder() {
	try { await app.files.openFolder(); app.saved(); }
	catch (error) { if (error.name !== "AbortError") app.set({ problem: error.message }); }
}

function Dialogs() {
	useSyncExternalStore(app.subscribe, () => app.version, () => app.version);
	const ref = useRef(null), { dialog, problem } = app;
	const [message, setMessage] = useState(), close = () => { setMessage(); app.set({ dialog: null }); };
	useEffect(() => { if (dialog) ref.current?.showModal(); }, [dialog]);
	const act = action => async event => { event.preventDefault(); setMessage(); try { if (await action(Object.fromEntries(new FormData(event.currentTarget)), event) !== false) close(); } catch (error) { setMessage(error.message); } };
	const View = { new: NewPage, page: PageFacts, remove: RemovePage, discard: Discard, conflict: Conflict, state: State }[dialog];
	return <>
		{View && <dialog ref={ref} className="edit-dialog" data-keep-open onClose={close} onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
			<View key={dialog} act={act} close={() => ref.current.close()}/>
			{message && <p className="problem" role="alert">{message}</p>}
		</dialog>}
		{problem && !View && <p className="edit-problem" role="alert">{problem}<Tool icon="close" label="Close" onClick={() => app.set({ problem: undefined })}/></p>}
	</>;
}

const Buttons = ({ name, close, is_removing }) => <footer><button type="button" onClick={close}>Cancel</button><button className={is_removing ? "main is-removing" : "main"}>{name}</button></footer>;

function NewPage({ act, close }) {
	const { pages, modules } = app.index;
	const folders = [...new Set(pages.map(x => x.path.split("/").slice(0, -1).join("/")).filter(Boolean))];
	const usual = folders.find(x => html.dataset.path?.startsWith(`${x}/`)) ?? (folders.includes("docs") || modules.length ? "docs" : folders[0] ?? "");
	const [title, setTitle] = useState(""), [folder, setFolder] = useState(usual), [path, setPath] = useState();
	const shown = path ?? `${folder.replace(/^\/+|\/+$/g, "")}${folder ? "/" : ""}${slugOf(title) || "new-page"}.md`;
	return <form onSubmit={act(() => { if (!title.trim()) throw new Error("The page needs a title."); return app.makePage(/\.(?:md|markdown)$/i.test(shown) ? shown : `${shown}.md`, title.trim()); })}>
		<h2>New page</h2>
		<label>Title<input name="title" value={title} onChange={event => setTitle(event.target.value)} autoComplete="off" autoFocus/></label>
		<label>Folder<input name="folder" list="edit-folders" value={folder} onChange={event => setFolder(event.target.value)} autoComplete="off" spellCheck="false"/></label>
		<datalist id="edit-folders">{folders.map(x => <option key={x} value={x}/>)}</datalist>
		<label>File<input name="path" className="is-code" value={shown} onChange={event => setPath(event.target.value)} autoComplete="off" spellCheck="false"/></label>
		<Buttons name="Make the page" close={close}/>
	</form>;
}

function PageFacts({ act, close }) {
	const { region } = app, { path } = html.dataset, editor = region?.is_page ? region.editor : undefined;
	const [facts, setFacts] = useState(editor?.properties);
	useEffect(() => { if (!facts) app.files.read(path).then(x => setFacts(new Editor(x ?? "").properties)); }, []);
	if (!facts) return null;
	const page = app.index.pages.find(x => x.path === path);
	return <form onSubmit={act(async values => {
		const own_editor = editor ?? new Editor(await app.files.read(path));
		for (const x of ["label", "description", "order"]) own_editor.setProperty(x, values[x].trim());
		own_editor.setProperty("hidden", values.hidden === "on");
		if (!editor) { await app.files.write(path, own_editor.text); await app.saved(); }
		else region.save.now();
		if (values.path.trim() !== path) await app.movePage(values.path.trim());
	})}>
		<h2>This page</h2>
		<label>Name in the index<input name="label" defaultValue={facts.label ?? ""} placeholder={page?.title} autoComplete="off"/></label>
		<label>Description, for search engines<textarea name="description" rows="2" defaultValue={facts.description ?? ""}/></label>
		<label>Order in the index, as a number<input name="order" inputMode="numeric" defaultValue={facts.order ?? ""} autoComplete="off"/></label>
		<label>File<input name="path" className="is-code" defaultValue={path} autoComplete="off" spellCheck="false"/></label>
		<label className="check"><input type="checkbox" name="hidden" defaultChecked={facts.hidden === true}/>Leave it out of the index</label>
		<Buttons name="Save" close={close}/>
	</form>;
}

const RemovePage = ({ act, close }) => <form onSubmit={act(() => app.removePage())}>
	<h2>Remove this page?</h2>
	<p>The file <code>{html.dataset.path}</code> is removed. Links to it from other pages stay as they are.</p>
	<Buttons name="Remove" close={close} is_removing/>
</form>;

const Discard = ({ act, close }) => <form onSubmit={act(async () => { app.region?.remove(); app.region = undefined; await app.files.discard(); await app.forget(); location.reload(); })}>
	<h2>Undo all the changes?</h2>
	<p>These files get the text of the site again:</p>
	<ul>{[...app.files.shown.keys()].map(x => <li key={x}><code>{x}</code></li>)}</ul>
	<Buttons name="Undo them" close={close} is_removing/>
</form>;

function State({ close }) {
	const { files, kind } = app, waiting = [...files.shown.keys()];
	return <div>
		<h2>{STATES[files.state === "saved" && waiting.length && files.place?.kind !== "folder" ? "kept" : files.state][0]}</h2>
		{files.state === "refused" && <p>{files.message}</p>}
		{files.state === "saved" && files.place && <p>Everything is written into the {files.place.kind === "server" ? "files of the project" : `folder ${files.place.folder.name}`}.</p>}
		{waiting.length > 0 && files.place?.kind !== "folder" && <>
			<p>{kind === "server" ? "The server can't be reached. These files are sent when it is back:" : "What you write stays in this browser. To take it into the project, write into its folder, or download the files:"}</p>
			<ul>{waiting.map(x => <li key={x}><code>{x}</code></li>)}</ul>
		</>}
		<footer>
			{files.state === "refused" && <button type="button" onClick={() => files.send()}>Try again</button>}
			{waiting.length > 0 && files.place?.kind !== "folder" && <button type="button" onClick={() => app.download()}>Download</button>}
			{kind === "site" && files.place?.kind !== "folder" && globalThis.showDirectoryPicker && <button type="button" onClick={() => { close(); openFolder(); }}>Write into a folder</button>}
			<button type="button" className="main" onClick={close}>Close</button>
		</footer>
	</div>;
}

// Both of the versions, and the person decides
function Conflict({ close }) {
	const [[path, { theirs } = {}] = []] = app.files.conflicts;
	const [text, setText] = useState(() => app.files.drafts.get(path)?.text ?? "");
	if (!path) return <div><h2>All is decided</h2><footer><button type="button" className="main" onClick={close}>Close</button></footer></div>;
	const settle = async x => { await app.files.settle(path, x); if (!app.files.conflicts.size) close(); app.saved(); };
	return <div className="conflict">
		<h2>{path} was changed at two places</h2>
		<p>Take one of the versions, or bring what you need from the other one into yours.</p>
		<div>
			<label>Yours<textarea className="is-code" value={text} onChange={event => setText(event.target.value)} spellCheck="false"/></label>
			<label>In the file{theirs === undefined && ", which is removed"}<textarea className="is-code" value={theirs ?? ""} readOnly/></label>
		</div>
		<footer><button type="button" onClick={() => settle(theirs)}>Take the one in the file</button><button type="button" className="main" onClick={() => settle(text)}>Keep mine</button></footer>
	</div>;
}

let app;

/** Starts the editor in a page of a site. The page calls it by itself. */
export async function startEditing({ kind, token, is_asked }) {
	app = new App;
	await app.open({ kind, token });
	const tools = Object.assign(document.createElement("div"), { className: "edit-tools" }), place = $(".top .tools") ?? $("header");
	(place ?? document.body).prepend(tools);
	const dialogs = document.body.appendChild(document.createElement("div"));
	Lilact.createRoot(tools).render(<Tools/>);
	Lilact.createRoot(dialogs).render(<Dialogs/>);

	let mode;
	try { mode = sessionStorage.getItem("lilact-doc-mode"); } catch { /* it isn't allowed */ }
	if (is_asked || mode === "edit" || kind === "server" && mode !== "read") app.setEditing(true);
	if (is_asked && kind === "site" && !app.files.place && globalThis.navigator.serviceWorker === undefined) app.set({ problem: "This page isn't from a safe address (https), so what you write can't be shown in the other pages." });
}
