/*
	The editor in a site of lilact-doc: it takes the place of the texts in the finished pages, saves them, and keeps the page and its index
	as they will be.
*/

import Lilact from "lilact";
import own from "virtual:theme";
import { checkDoc } from "../check.js";
import { docOf, readDoc } from "../doc.js";
import { slugOf } from "../markdown.js";
import { createIndex, drawSite } from "../site.js";
import { versionOf } from "../write.js";
import { Dialogs } from "./Dialogs.jsx";
import { drawerOf } from "./DocEditor.jsx";
import { ask, Files, ServerFiles } from "./files.js";
import { Jobs } from "./Jobs.js";
import { $, $$, html, loadLive } from "./page.js";
import { Project } from "./Project.js";
import { Proposals } from "./Proposals.jsx";
import { Region } from "./Region.jsx";
import { Tools } from "./Tools.jsx";
import { View } from "./View.js";
import { makeZip } from "./zip.js";

/** Draws a site from its sources. It is called in a worker. */
export function drawPack({ project, options, files, theme }) {
	const doc = readDoc({ ...project, resolver: x => typeof files[x] === "string" ? files[x] : undefined, math: options.math, sort: options.sort, excludeNotDocumented: options.excludeNotDocumented });
	const site = drawSite(doc, { theme: x => theme[x], base: x => own[x] }, options);
	return { files: new Map([...site.files, ["assets/edit-index.json", JSON.stringify({ ...createIndex(doc), ...checkDoc(doc) })]]) };
}

class App {
	#listeners = new Set;
	version = 0;
	is_editing = false;
	dialog = null;
	view = new View(this);
	project = new Project(this);
	proposals = new Proposals(this);
	jobs = new Jobs(this);
	subscribe = listener => { this.#listeners.add(listener); return () => this.#listeners.delete(listener); };
	tell() { this.version++; for (const x of this.#listeners) x(); }
	set(values) { Object.assign(this, values); this.tell(); }

	async open({ kind, token }) {
		this.kind = kind;
		this.root = new URL(html.dataset.root || "./", location.href).href;
		this.view.href = decodeURIComponent(location.pathname.slice(new URL(this.root).pathname.length)).replace(/(^|\/)$/, "$1index.html");
		this.cache = await globalThis.caches?.open(`lilact-doc-edits:${this.root}`).catch(() => undefined);
		for (const x of ["edit.css", "katex/katex.min.css"]) this.addStyle(x);

		const { project } = html.dataset; // more than one of them can have the same address, one after another
		if (project) try {
			const name = `lilact-doc-project:${this.root}`;
			if (localStorage.getItem(name) !== project) { await globalThis.caches?.delete(`lilact-doc-edits:${this.root}`); this.cache = await globalThis.caches?.open(`lilact-doc-edits:${this.root}`); }
			localStorage.setItem(name, project);
		} catch { /* it isn't allowed */ }
		this.scope = project ? `${this.root}#${project}` : this.root;
		this.files = new Files({ scope: this.scope, older_scope: project && this.root, place: kind === "server" ? new ServerFiles(this.root, token) : undefined, readKept: async path => (await this.pack()).files[path] });
		this.files.check = async files => {
			const { project } = await this.pack(), known = [project.readme, ...project.pages, ...project.entries].filter(Boolean);
			if (known.length && !(await Promise.all(known.slice(0, 5).map(x => files.read(x)))).some(x => x !== undefined)) throw new Error(`${files.folder.name} isn't the folder of this project, as ${known[0]} isn't in it.`);
		};
		this.files.subscribe(event => {
			const path = event.joined ?? event.written;
			if (path) Lilact.flushSync(() => { // the next key needs it
				this.region?.take(path, event.text, { is_own: Boolean(event.written), can_undo: event.is_chosen });
				if (this.project.code?.path === path) this.project.code.take(event.text, Boolean(event.written));
			});
			this.tell();
			if (kind !== "server") return;
			if (this.files.state === "away") this.retry();
			else if (this.files.state === "saved" && this.files.shown.size && this.index) this.saved(); // the server makes them now
		});
		await this.files.open();
		if (kind === "server") { if (this.files.state === "saved" && this.files.shown.size) await this.forget(); }
		else if (this.files.shown.size) {
			const { files } = await this.pack();
			await this.files.forget((path, content) => files[path] === content);
			if (!this.files.shown.size) await this.forget();
		}
		this.markDrafts();
		for (; await this.readIndex().catch(() => {}), !this.theme;) await new Promise(resolve => setTimeout(resolve, 1000)); // the server is away
		if (kind === "server" && this.files.state === "saved" && this.files.shown.size) await this.forget(); // it came back in the meantime
		const kept = IDBKeyRange.bound(`${this.scope}|`, `${this.scope}|\uffff`);
		for (const x of await ask("proposals", "readonly", x => x.getAll(kept)).catch(() => {}) ?? []) this.proposals.set(x.id, x);

		if (kind === "server") {
			const listen = () => {
				const events = new EventSource(new URL("lilact-doc-changes", this.root));
				events.onmessage = async () => { this.region?.save.now(); await this.region?.saving; this.view.refresh(); for (const x of new Set([html.dataset.path, this.region?.place.path, this.project.code?.saved !== undefined && this.project.code.path])) if (x) this.files.look(x); if (this.project.has_files) globalThis.lilactDocLive?.refresh(); };
				events.addEventListener("bundler", ({ data }) => this.project.set({ bundler: JSON.parse(data) }));
				events.addEventListener("install", ({ data }) => this.project.set({ install: JSON.parse(data) }));
				events.addEventListener("problem", ({ data }) => this.project.set({ build_problem: JSON.parse(data) ?? undefined }));
				events.onopen = () => { if (this.files.drafts.size) this.files.send().then(() => this.saved()); };
				events.onerror = () => { if (events.readyState === EventSource.CLOSED) setTimeout(listen, 2000); };
			};
			listen();
		}
		if (this.project.has_files) addEventListener("beforeunload", event => { if (this.project.code && !this.project.code.is_saved) this.project.code.save(); if (this.project.unsaved.size || this.project.code && !this.project.code.is_saved) event.preventDefault(); });
		if (this.files.place?.key) await this.unlock(this.files.place.key).catch(() => {}); // it can be from an older run
		if (kind === "server") this.#watchToken();
		addEventListener("online", () => this.files.send());
		addEventListener("focus", () => { if (this.files.place?.kind === "folder" && this.region) this.files.look(this.region.place.path); });
		addEventListener("pagehide", () => this.region?.save.now());
		addEventListener("popstate", () => { if (this.view.hrefOf(location) !== this.view.href) this.view.visit(location.href, { is_back: true }); });
		document.addEventListener("click", event => this.click(event));
		this.view.watchPress();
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
		const response = await fetch(url).catch(() => undefined);
		return response?.ok ? response.text() : undefined;
	}
	pack() { return this.packed ??= fetch(new URL("assets/edit-files.json", this.root)).then(x => x.json()).catch(error => { this.packed = undefined; throw error; }); }
	async readIndex() {
		const text = await this.load("assets/edit-index.json");
		if (text === undefined || text === this.index_text) return;
		if (!this.theme) { const { options, theme } = await this.pack(); Object.assign(this, { options, theme }); }
		this.index_text = text;
		this.index = JSON.parse(text);
		this.is_older = this.kind === "server"; // the sources are other ones now
		this.doc = docOf(this.index, this.options);
		const { theme } = this;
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

	/** Tries again and again, as only one answer can be lost while the server is there. */
	async retry() {
		if (this.is_trying) return;
		this.is_trying = true;
		for (let wait = 1000; this.files.state === "away"; wait = Math.min(wait * 2, 5000)) {
			await new Promise(resolve => setTimeout(resolve, wait));
			await this.files.send();
		}
		this.is_trying = false;
		this.saved();
	}
	markDrafts() { try { const name = `lilact-doc-edits:${this.root}`; this.files.shown.size || this.files.drafts.size ? localStorage.setItem(name, "1") : localStorage.removeItem(name); } catch { /* it isn't allowed */ } }

	/** After something is saved, the pages are made again: by the server, or here. */
	async saved() {
		this.markDrafts();
		if (this.kind === "server" && this.files.state !== "away") { if (this.files.shown.size && !this.files.drafts.size) await this.forget(); return this.view.refresh(); }
		await this.draw();
		await this.view.refresh();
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
		const id = this.drawn_id = (this.drawn_id ?? 0) + 1, { result, error } = await this.jobs.draw({ ...pack, files, project: { ...project, pages } });
		if (id !== this.drawn_id) return; // there is a newer one
		if (error) { this.set({ problem: error }); return; }
		const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json" };
		// If it is the server that is away, what is written in these pages is for it too
		const own = x => this.kind === "server" ? x.replace("data-edit=\"site\"", () => `data-edit="server" data-token="${this.files.place.token}" data-project="${html.dataset.project ?? ""}"`) : x;
		await Promise.all([...result.files].map(([name, text]) => this.cache?.put(new URL(encodeURI(name), this.root).href, new Response(name.endsWith(".html") ? own(text) : text, { headers: { "Content-Type": `${TYPES[name.split(".").at(-1)]}; charset=utf-8` } }))));
	}
	/** What the person is looking at, for the assistant. */
	pageNow() { return html.dataset.path ?? this.index.modules.find(x => x.href === this.view.href)?.path; }

	/* The panel and the assistant */
	setPanel(is_open) {
		if (is_open && this.project.has_code) this.project.setCode(false);
		html.classList.toggle("has-panel", is_open);
		try { sessionStorage.setItem("lilact-doc-panel", is_open ? "1" : ""); } catch { /* it isn't allowed */ }
		this.set({ has_panel: is_open });
	}
	loadAssistant() {
		return this.assistant_file ??= import(/* @vite-ignore */ new URL("assets/assistant.js", this.root).href).then(async module => {
			this.assistant = await module.startAssistant(this);
			this.assistant.subscribe(() => this.tell());
			return module;
		}).catch(error => { this.assistant_file = undefined; throw error; });
	}

	/** What the tools of the assistant work with. */
	host = {
		readDoc: async () => {
			if (this.is_older) { this.packed = undefined; this.is_older = false; }
			const { project, options, files } = await this.pack(), all = { ...files }, pages = new Set(project.pages);
			for (const [path, content] of [...[...this.files.shown].map(([x, y]) => [x, y.content]), ...[...this.files.drafts].map(([x, y]) => [x, y.text])]) {
				if (typeof content !== "string") { if (content === undefined) { delete all[path]; pages.delete(path); } continue; }
				all[path] = content;
				if (/\.(?:md|markdown)$/i.test(path) && path !== project.readme) pages.add(path);
			}
			const version = versionOf(Object.entries(all).map(([x, y]) => x + versionOf(y)).join());
			if (this.read_doc?.version !== version) this.read_doc = { version, doc: readDoc({ ...project, pages: [...pages], resolver: x => all[x], math: options.math, sort: options.sort }) };
			return this.read_doc.doc;
		},
		read: path => this.files.read(path),
		find: async name => {
			if (this.files.place?.find && this.files.state !== "away") return this.files.place.find(name);
			const word = new RegExp(`(?<![\\w$])${name.replace(/\$/g, "\\$")}(?![\\w$])`), { files } = await this.pack();
			return Object.entries(files).flatMap(([path, text]) => text.split("\n").map((text, i) => ({ path, line: i + 1, text })).filter(x => word.test(x.text)).slice(0, 5)).slice(0, 40);
		},
		tryExample: async (code, options) => { await loadLive(this.root); return globalThis.lilactDocLive.tryExample(code, options); },
		propose: proposal => this.proposals.add(proposal),
		getProposals: () => [...this.proposals.values()],
	};

	/** Whether the folder is empty, and the person hasn't chosen an empty page. See Start.jsx. */
	get is_new() {
		if (this.kind !== "server" || html.dataset.new === undefined) return false;
		try { return localStorage.getItem(`lilact-doc-empty:${this.scope}`) === null || Boolean(html.dataset.new); } catch { return !this.has_begun; }
	}
	endStart() {
		this.has_begun = true;
		delete html.dataset.new;
		try { localStorage.setItem(`lilact-doc-empty:${this.scope}`, "1"); } catch { /* it isn't allowed */ }
		this.setEditing(true);
		this.tell();
	}

	setEditing(is_editing) {
		if (is_editing === this.is_editing) return;
		this.is_editing = is_editing;
		html.classList.toggle("is-editing", is_editing);
		try { sessionStorage.setItem("lilact-doc-mode", is_editing ? "edit" : "read"); } catch { /* it isn't allowed */ }
		if (is_editing) this.openPage();
		else { this.view.turn++; this.leave(); }
		this.tell();
	}
	// The text of a page is always open
	async openPage() {
		if (html.dataset.path) await this.openRegion($$("[data-place]", this.view.textBox()).find(x => JSON.parse(x.dataset.place).path === html.dataset.path));
		this.proposals.place();
	}

	/** Follows a link of a text that is being written: to a page of this site, or into another tab. */
	openLink(href) {
		if (href.startsWith(this.root) && !/\/assets\//.test(href)) this.view.visit(href); else open(href, "_blank", "noopener");
	}
	click(event) {
		const source = event.target.closest?.("[data-source]");
		if (source && !event.defaultPrevented && !event.button && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
			event.preventDefault();
			return void this.project.openSource(source.dataset.source);
		}
		const link = event.target.closest?.("a[href]");
		if (link && !event.defaultPrevented && !event.button && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && !link.target && !link.hasAttribute("download") && link.href.startsWith(this.root) && !/\/assets\//.test(link.href)) {
			event.preventDefault();
			return void this.view.visit(link.href);
		}
		if (!this.is_editing || event.defaultPrevented || event.button) return;
		const element = event.target.closest?.("[data-place]");
		if (!element || element === this.region?.element || this.region?.is_page || event.target.closest("a[href], button, summary, input, textarea, iframe, .proposal")) return;
		event.preventDefault();
		this.openRegion(element, event);
	}

	/** Takes the token of the server. What waits here is sent then. */
	async unlock(key) {
		await this.files.place.unlock(key.trim());
		if (this.project.code && !this.project.code.is_saved) this.project.code.save();
		if (this.files.drafts.size) await this.files.send().then(() => this.saved());
		this.tell();
	}

	// A token only lives for some time. A new one is asked for as soon as nobody is typing.
	#watchToken() {
		const { place } = this.files;
		let typed_at = 0, is_asked = true;
		addEventListener("keydown", () => { typed_at = Date.now(); }, true);
		addEventListener("storage", ({ key, newValue }) => { // it was given in another tab
			if (key !== place.name || !newValue || newValue === place.key) return;
			this.unlock(newValue).then(() => { if (this.dialog === "token") $(".edit-dialog").close(); }).catch(() => {});
		});
		setInterval(() => {
			if (place.key) is_asked = false;
			if (Date.now() > place.ends_at) { place.lock(true); this.tell(); }
			if (place.key || is_asked || !place.is_expired || this.dialog || document.hidden || Date.now() - typed_at < 1500) return;
			is_asked = true;
			this.set({ dialog: "token" });
		}, 500);
	}

	async openRegion(element, event) {
		if (!element) return;
		if (this.kind === "server" && !this.files.place.key && !this.was_asked) { // before something is written
			this.was_asked = true;
			return this.set({ dialog: "token", afterDialog: () => this.openRegion(element, event) });
		}
		if (this.opening === element) return; // it is pressed again
		this.opening = element;
		try { await this.#open(element, event, ++this.view.turn); } finally { if (this.opening === element) this.opening = undefined; }
	}
	async #open(element, event, turn) {
		const nameOf = x => { const { path, name, kind } = JSON.parse(x.dataset.place); return [path, name, kind].join("|"); }, wanted = nameOf(element);
		const same = () => $$("[data-place]", this.view.textBox()).filter(x => nameOf(x) === wanted), index = same().indexOf(element);
		await this.leave();
		let code, place;
		for (let i = 0; ; i++) {
			code = await this.files.read(JSON.parse(element.dataset.place).path) ?? "";
			if (turn !== this.view.turn) return;
			if (!element.isConnected) element = same()[index]; // the page was made again
			if (!element) return;
			place = JSON.parse(element.dataset.place);
			if (place.begin === undefined || versionOf(code) === place.version) break;
			if (i === 2) return this.set({ problem: `${place.path} was changed. Press the text again.` });
			await this.saved(); // the file is newer than the page
			if (turn !== this.view.turn) return;
		}
		this.region = new Region(this, element, place, code, event);
		this.set({ problem: undefined });
	}

	/** Closes the text that is open, and saves it. The next one waits for this, as it can be in the same file. */
	leave() { return this.leaving = Promise.resolve(this.leaving).catch(() => {}).then(() => this.#leave()); }
	/** Saves the text that is open, at once. A page stays open, but no block of it. */
	closeText() {
		const { region } = this;
		if (!region) return;
		if (!region.is_page) return void this.leave();
		region.editor.close();
		region.save.now();
	}
	async #leave() {
		const { region } = this;
		if (!region) return;
		this.region = undefined;
		region.editor.close();
		region.save.now();
		await region.saving;
		if (region.is_changed) { this.view.region_old = region; await this.saved(); }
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
		this.setEditing(true);
		return this.view.visit(new URL(encodeURI(page.href), this.root).href);
	}
	async removePage() {
		const { path } = html.dataset;
		this.region?.remove();
		this.region = undefined;
		await this.files.remove(path);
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
		if (this.files.refused.has(to)) throw new Error(this.files.refused.get(to)); // then the older one stays
		await this.files.remove(path);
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

/** Starts the editor in a page of a site. The page calls it by itself. */
export async function startEditing({ kind, token, is_asked }) {
	const app = new App;
	await app.open({ kind, token });
	const tools = Object.assign(document.createElement("div"), { className: "edit-tools" }), place = $(".top .tools") ?? $("header");
	(place ?? document.body).prepend(tools);
	const beside = Object.assign(document.createElement("div"), { className: "edit-beside" }), brand = $(".top .brand");
	if (brand) brand.after(beside); else tools.before(beside); // a header of one's own can be without it
	const end = Object.assign(document.createElement("div"), { className: "edit-end" });
	if (place) place.append(end); else tools.after(end);
	const dialogs = document.body.appendChild(document.createElement("div"));
	Lilact.createRoot(tools).render(<Tools app={app} beside={beside} end={end}/>);
	Lilact.createRoot(dialogs).render(<Dialogs app={app}/>);

	let mode, has_panel;
	try { mode = sessionStorage.getItem("lilact-doc-mode"); has_panel = sessionStorage.getItem("lilact-doc-panel") || new URL(location.href).searchParams.has("code") && sessionStorage.getItem("lilact-doc-assistant-login"); } catch { /* it isn't allowed */ }
	if (app.is_new) return;
	if (is_asked || mode === "edit" || kind === "server" && mode !== "read") app.setEditing(true);
	if (has_panel) app.setPanel(true);
	try { if (app.project.has_files && sessionStorage.getItem("lilact-doc-code")) app.project.setCode(true); } catch { /* as above */ }
	try { if (sessionStorage.getItem("lilact-doc-show") && app.project.has_app) { sessionStorage.removeItem("lilact-doc-show"); app.project.setApp(true); } } catch { /* as above */ }
	app.proposals.place();
	if (is_asked && kind === "site" && !app.files.place && globalThis.navigator.serviceWorker === undefined) app.set({ problem: "This page isn't from a safe address (https), so what you write can't be shown in the other pages." });
}
