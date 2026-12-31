/*
	The editor in a site of lilact-doc: it takes the place of the texts in the finished pages, saves them, and keeps the page and its index
	as they will be.
*/

import Lilact from "lilact";
import own from "virtual:theme";
import { checkDoc } from "../check.js";
import { textOf } from "../comments.js";
import { docOf, readDoc } from "../doc.js";
import { drawMath } from "../math.js";
import { createIndex, drawSite } from "../site.js";
import { addComment, addModuleComment, changeComment, joinChanges, joinOwn, placeOfComment, versionOf } from "../write.js";
import { slugOf } from "../markdown.js";
import { CodeFile, CodePanel } from "./Code.jsx";
import { drawerOf } from "./DocEditor.jsx";
import { makeDraw } from "./drawing.js";
import { Editor } from "./Editor.js";
import { ask, Files, FolderFiles, ServerFiles } from "./files.js";
import { Icon, Tool } from "./icons.jsx";
import { Menu } from "./Menu.jsx";
import { Panel } from "./Panel.jsx";
import { ProposalBox } from "./Proposals.jsx";
import { Surface } from "./Surface.jsx";
import { applyProposal, textAt } from "./tools.js";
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
	return { files: new Map([...site.files, ["assets/edit-index.json", JSON.stringify({ ...createIndex(doc), ...checkDoc(doc) })]]) };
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
				if (this.code?.path === path) this.code.take(event.text, Boolean(event.written));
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
				events.onmessage = async () => { this.region?.save.now(); await this.region?.saving; this.refresh(); for (const x of new Set([html.dataset.path, this.region?.place.path, this.code?.saved !== undefined && this.code.path])) if (x) this.files.look(x); if (this.has_files) globalThis.lilactDocLive?.refresh(); };
				events.addEventListener("bundler", ({ data }) => this.set({ bundler: JSON.parse(data) }));
				events.addEventListener("problem", ({ data }) => this.set({ build_problem: JSON.parse(data) ?? undefined }));
				events.onopen = () => { if (this.files.drafts.size) this.files.send().then(() => this.saved()); };
				events.onerror = () => { if (events.readyState === EventSource.CLOSED) setTimeout(listen, 2000); };
			};
			listen();
		}
		if (this.has_files) addEventListener("beforeunload", event => { if (this.code && !this.code.is_saved) this.code.save(); if (this.unsaved.size || this.code && !this.code.is_saved) event.preventDefault(); });
		if (this.files.place?.key) await this.unlock(this.files.place.key).catch(() => {}); // it can be from an older run
		if (kind === "server") this.#watchToken();
		addEventListener("online", () => this.files.send());
		addEventListener("focus", () => { if (this.files.place?.kind === "folder" && this.region) this.files.look(this.region.place.path); });
		addEventListener("pagehide", () => this.region?.save.now());
		addEventListener("popstate", () => { if (this.#addressOf(location) !== this.href) this.visit(location.href, { is_back: true }); });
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
		if (this.kind === "server" && this.files.state !== "away") { if (this.files.shown.size && !this.files.drafts.size) await this.forget(); return this.refresh(); }
		await this.draw();
		await this.refresh();
	}
	async forget() { await this.files.forget(); await globalThis.caches?.delete(`lilact-doc-edits:${this.root}`); this.cache = await globalThis.caches?.open(`lilact-doc-edits:${this.root}`).catch(() => undefined); this.markDrafts(); }

	// Draws a site in the worker. What doesn't come to an end is stopped.
	/* One drawing after the other. One that waits takes the newer texts, if they are for the same thing. */
	#jobs = [];
	#work(pack, name = "") {
		return new Promise(resolve => {
			const waiting = this.#jobs.find((x, i) => i > 0 && x.name === name);
			if (waiting) { waiting.pack = pack; waiting.listeners.push(resolve); return; }
			this.#jobs.push({ name, pack, listeners: [resolve] });
			if (this.#jobs.length === 1) this.#send();
		});
	}
	#send() {
		const [job] = this.#jobs;
		if (!job) return;
		const finish = data => { clearTimeout(timeout); this.#jobs.shift(); for (const x of job.listeners) x(data); this.#send(); };
		const fail = error => { this.worker.terminate(); this.worker = undefined; finish({ error }); };
		const timeout = setTimeout(fail, 12000, "It doesn't come to an end.");
		this.worker ??= new Worker(new URL("assets/editor-worker.js", this.root), { type: "module" });
		this.worker.onmessage = ({ data }) => finish(data);
		this.worker.onerror = () => fail("The pages can't be drawn in this browser now.");
		this.worker.postMessage({ pack: job.pack });
	}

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
		const id = this.drawn_id = (this.drawn_id ?? 0) + 1, { result, error } = await this.#work({ ...pack, files, project: { ...project, pages } });
		if (id !== this.drawn_id) return; // there is a newer one
		if (error) { this.set({ problem: error }); return; }
		const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json" };
		// If it is the server that is away, what is written in these pages is for it too
		const own = x => this.kind === "server" ? x.replace("data-edit=\"site\"", () => `data-edit="server" data-token="${this.files.place.token}" data-project="${html.dataset.project ?? ""}"`) : x;
		await Promise.all([...result.files].map(([name, text]) => this.cache?.put(new URL(encodeURI(name), this.root).href, new Response(name.endsWith(".html") ? own(text) : text, { headers: { "Content-Type": `${TYPES[name.split(".").at(-1)]}; charset=utf-8` } }))));
	}

	/** Takes what is new from the page that is made again. The text that is being written stays. */
	refresh = () => this.refreshing = (this.refreshing ?? Promise.resolve()).then(() => this.#refresh()).catch(error => { console.error(error); });
	async #refresh() {
		const [text] = await Promise.all([this.load(this.href), this.readIndex()]);
		if (text === undefined) return;
		const page = new DOMParser().parseFromString(text, "text/html");
		this.#takeAround(page);

		const [text_now, text_next] = [this.textBox(), this.textBox(page)];
		if (!this.region) this.#takeText(text_next);
		else { // the other texts are at new places in their files
			const [old, now] = [text_now, text_next].map(x => $$("[data-place]", x));
			if (old.length === now.length) old.forEach((x, i) => { if (x !== this.region.element) x.dataset.place = now[i].dataset.place; });
		}
		globalThis.lilactDoc?.follow();
		this.placeProposals();
		this.tell();
	}

	// The title and the menus of a page
	#takeAround(page) {
		document.title = page.title;
		const sidebar = $("#sidebar"), next = $("#sidebar", page);
		if (sidebar && next) {
			const open = new Map($$("details", sidebar).map(x => [$("summary a", x)?.textContent, x.open])), { scrollTop } = sidebar;
			sidebar.innerHTML = next.innerHTML;
			for (const x of $$("details", sidebar)) x.open ||= open.get($("summary a", x)?.textContent) ?? false;
			sidebar.scrollTop = scrollTop;
		}
		for (const x of [".contents", ".ends", ".brand"]) { const [old, now] = [$(x), $(x, page)]; if (old && now && old.innerHTML !== now.innerHTML) old.innerHTML = now.innerHTML; }
	}
	#takeText(next) {
		const now = this.textBox();
		this.#clearProposals();
		if (now.innerHTML !== next.innerHTML) now.innerHTML = next.innerHTML;
		this.region_old?.root.unmount();
		this.region_old = undefined;
		showLive(now);
	}
	textBox(page = document) { return $("article.text, main article", page) ?? $("main", page) ?? page.body; }

	#addressOf = url => decodeURIComponent(url.pathname.slice(new URL(this.root).pathname.length)).replace(/(^|\/)$/, "$1index.html");

	/** Goes to another page of the site without loading everything again, so the assistant can go on. */
	#turn = 0; // only the last text or page that is asked for is opened, as the one before can still be waiting
	async visit(address, { is_back = false } = {}) {
		const url = new URL(address, location.href), href = this.#addressOf(url);
		if (!url.href.startsWith(this.root)) return void location.assign(url);
		this.setApp(false);
		const toPlace = () => { const x = url.hash && document.getElementById(decodeURIComponent(url.hash.slice(1))); if (x) x.scrollIntoView(); else if (!is_back) scrollTo(0, 0); };
		if (href === this.href && !this.preview) { if (!is_back && url.hash !== location.hash) history.pushState(null, "", url); return toPlace(); }

		const turn = ++this.#turn;
		await this.leave();
		const text = await this.load(href).catch(() => undefined), page = text && new DOMParser().parseFromString(text, "text/html");
		await this.refreshing;
		if (turn !== this.#turn) return;
		if (!page?.documentElement.dataset.edit) return void location.assign(url); // it isn't one of these pages
		for (const x of $$("dialog[open]")) x.close();
		if ($("[data-menu][aria-expanded=true]")) $("[data-menu]").click();
		if (!is_back) history.pushState(null, "", url);
		this.preview = undefined;
		this.href = href;
		const { path } = page.documentElement.dataset;
		if (path) html.dataset.path = path; else delete html.dataset.path;
		html.dataset.root = page.documentElement.dataset.root;
		const [old, now] = [document, page].map(x => $$(".top .link", x)); // their addresses begin from the page
		old.forEach((x, i) => { if (now[i]) x.setAttribute("href", now[i].getAttribute("href")); });
		this.#takeAround(page);
		this.#takeText(this.textBox(page));
		globalThis.lilactDoc?.follow();
		this.placeProposals();
		if (this.is_editing) await this.#openPage();
		toPlace();
		this.tell();
	}
	/** What the person is looking at, for the assistant. */
	pageNow() { return html.dataset.path ?? this.index.modules.find(x => x.href === this.href)?.path; }

	/* The files of the project */
	get has_files() { return this.kind === "server" && "files" in html.dataset; }
	code_version = 0;
	unsaved = new Map; // the files that have mistakes, and aren't open

	get has_app() { return this.kind === "server" && "app" in html.dataset; }
	/** The address of the page of the project itself. It is at another port, so its scripts can't reach the editor. */
	async appAddress() {
		const { address, port, start } = await this.files.place.app();
		if (!address && !port) throw Object.assign(new Error("There is no page of your app yet."), { is_missing: true });
		return address ?? `${location.protocol}//${location.hostname}:${port}${start}`;
	}
	#tellApp(error, afterDialog) { this.set(error.is_locked ? { dialog: "token", afterDialog } : error.is_missing ? { dialog: "app" } : { problem: error.message }); }
	/** Shows the page of the project instead of its documentation, or the documentation again. What is done in it stays. */
	async setApp(is_shown) {
		if (is_shown === Boolean(this.is_app)) return;
		if (is_shown && !$(".app-view")) {
			let src;
			try { src = await this.appAddress(); }
			catch (error) { return this.#tellApp(error, () => this.files.place.key && this.setApp(true)); }
			const frame = Object.assign(document.createElement("iframe"), { className: "app-view", title: `${this.index.name || "The project"} itself`, allowFullscreen: true });
			frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads allow-pointer-lock allow-presentation"); // everything but leaving this page
			frame.src = src;
			document.body.append(frame);
		}
		if (is_shown) this.closeText();
		html.classList.toggle("has-app", is_shown);
		this.set({ is_app: is_shown });
	}
	async openApp() {
		const tab = open("", "_blank"); // it is only allowed at once
		try { const address = await this.appAddress(); tab.opener = null; tab.location.replace(address); }
		catch (error) { tab?.close(); this.#tellApp(error); }
	}

	setCode(is_open) {
		if (is_open && this.has_panel) this.setPanel(false);
		if (!is_open) { this.#leaveCode(); this.#endPreview(true); }
		html.classList.toggle("has-code", is_open);
		try { sessionStorage.setItem("lilact-doc-code", is_open ? "1" : ""); } catch { /* it isn't allowed */ }
		this.set({ has_code: is_open });
	}
	#leaveCode() {
		const { code } = this;
		this.code = undefined;
		if (!code) return;
		this.last_code = code.path;
		if (!code.is_saved) { this.unsaved.set(code.path, code); code.save().then(() => { if (code.is_saved) { this.unsaved.delete(code.path); this.tell(); } }); }
	}
	async listFiles() {
		const list = await this.files.place.list();
		this.templates = list.templates;
		return list;
	}
	/** Opens a file at the side, or the list of them. */
	async openCode(path, line) {
		if (!this.has_code) this.setCode(true);
		if (this.code?.path === path && path) { this.code_line = line; return this.tell(); }
		this.#leaveCode();
		if (!path) { this.code_version++; return this.tell(); }
		try {
			if (!this.templates) await this.listFiles();
			let file = this.unsaved.get(path);
			this.unsaved.delete(path);
			if (!file) {
				const saved = await this.files.read(path), { folder, files } = this.templates ?? {}, name = folder && path.startsWith(`${folder}/`) ? path.slice(folder.length + 1) : undefined;
				const template = name && /\.jsx$|^style\.css$/.test(name) ? name : undefined;
				if (saved === undefined && !template) throw new Error(`${path} isn't there.`);
				file = new CodeFile(this, path, saved, { template, original: template && (files[name] ?? (name === "style.css" ? "" : undefined)) });
			}
			this.code = file;
			this.code_line = line;
			this.tell();
			if (file.template) this.previewTemplate(file.template, file.text);
			else this.#endPreview();
		}
		catch (error) { this.set(error.is_locked ? { dialog: "token", afterDialog: () => this.files.place.key && this.openCode(path, line) } : { problem: error.message }); }
	}
	/** The first mistake of a code. Without the server nothing can tell. */
	async checkCode(path, text) { try { return (await this.files.place.check(path, text))[0]; } catch (error) { if (error.is_locked) return { message: "The token is needed for that.", is_locked: true }; /* otherwise it is away */ } }

	async makeFile(path) {
		if (await this.files.read(path) !== undefined) return this.openCode(path);
		await this.files.write(path, "");
		if (this.files.refused.has(path)) { const message = this.files.refused.get(path); await this.files.drop(path); throw new Error(message); }
		await this.saved();
		return this.openCode(path);
	}
	async removeFile(path) {
		const { code } = this, { template } = code;
		await this.files.remove(path);
		if (this.files.refused.has(path)) { const message = this.files.refused.get(path); await this.files.drop(path); throw new Error(message); }
		this.code = undefined;
		if (template) this.has_new_theme = true;
		await this.saved();
		if (template && code.original !== undefined) return this.openCode(path);
		this.#endPreview();
		this.code_version++;
		this.tell();
	}
	async renameFile(path, to) {
		if (!to || to === path) return;
		await this.code.save();
		if (!this.code.is_saved) throw new Error("It has a mistake, so it isn't saved. Correct it first.");
		await this.files.place.rename(path, to, this.code.saved);
		this.code = undefined;
		await this.saved();
		return this.openCode(to);
	}

	/* A template is drawn in a frame, as the readers will see it. The last good one stays until the next one is ready. */
	async previewTemplate(name, text) {
		if (this.is_older) { this.packed = undefined; this.is_older = false; }
		let pack;
		try { pack = await this.pack(); } catch { return; }
		const { result, error, reason, template, line } = await this.#work({ ...pack, theme: { ...pack.theme, [name]: text } }, name);
		if (error) return { message: template && template !== name ? `${template}${line !== undefined ? `, line ${line + 1}` : ""}: ${reason}` : reason ?? error, line: template === name ? line : undefined };
		if (this.code?.template !== name || this.code.text !== text) return;
		this.preview_files = result.files;
		this.showPreview(this.preview_href ?? this.href);
	}
	showPreview(href) {
		const text = this.preview_files?.get(href);
		if (text === undefined) return;
		this.preview_href = href;
		const root = new URL("../".repeat(href.split("/").length - 1) || "./", new URL(href, this.root)).href, css = this.preview_files.get("assets/style.css");
		let page = text.replace(/ data-edit="[^"]*"/, " data-edit=\"preview\"").replace(/<head>/, () => `<head><base href="${new URL(href, this.root).href}">`).replace(/<link rel="manifest"[^>]*>/, "").replace(/<script>[^]*?<\/script>/g, "").replace(/ data-root="[^"]*"/, () => ` data-root="${root}"`);
		if (css !== undefined) page = page.replace(/<link rel="stylesheet" href="[^"]*assets\/style\.css"[^>]*>/, () => `<style>${css.replace(/url\((["']?)(?!["']?(?:data:|https?:|\/|#))/g, `url($1${root}assets/`).replace(/<\/style/gi, "<\\/style")}</style>`);
		const older = $$(".preview"), next = Object.assign(document.createElement("iframe"), { className: "preview is-coming", title: "The page with this template", srcdoc: page });
		const { scrollX = 0, scrollY = older.length ? 0 : globalThis.scrollY } = older.at(-1)?.contentWindow ?? {};
		next.addEventListener("load", () => {
			if (!next.isConnected) return;
			const { contentWindow: view, contentDocument: inner } = next;
			inner.documentElement.dataset.theme = html.dataset.theme ?? "";
			view.scrollTo(scrollX, scrollY);
			inner.addEventListener("click", event => {
				const link = event.target.closest?.("a[href]");
				if (!link || event.defaultPrevented) return;
				const url = new URL(link.href);
				if (link.getAttribute("href").startsWith("#")) { event.preventDefault(); return void inner.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView(); }
				event.preventDefault();
				if (link.href.startsWith(this.root) && this.preview_files.has(this.#addressOf(url))) { $$(".preview").forEach(x => x.contentWindow.scrollTo(0, 0)); this.showPreview(this.#addressOf(url)); }
			});
			for (const x of $$(".preview")) if (x !== next) x.remove();
			next.classList.remove("is-coming");
		}, { once: true });
		for (const x of $$(".preview.is-coming")) x.remove();
		document.body.append(next);
	}
	#endPreview(is_closed = false) {
		for (const x of $$(".preview")) x.remove();
		const href = this.preview_href;
		this.preview_href = this.preview_files = undefined;
		if (!is_closed || !this.has_new_theme) return;
		this.has_new_theme = false; // the bars of the page have scripts of their own, so the page is loaded again
		this.region?.save.now();
		Promise.resolve(this.region?.saving).then(() => { if (href && href !== this.href) location.assign(new URL(href, this.root)); else location.reload(); });
	}

	/* The panel and the assistant */
	setPanel(is_open) {
		if (is_open && this.has_code) this.setCode(false);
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
		tryExample: async (code, options) => { await loadLive(); return globalThis.lilactDocLive.tryExample(code, options); },
		propose: async proposal => { this.proposals.set(proposal.id, proposal); await this.#keepProposal(proposal.id); this.placeProposals(); this.tell(); },
		getProposals: () => [...this.proposals.values()],
	};

	/* What is proposed */
	proposals = new Map;
	#boxes = [];
	async #keepProposal(id) { const value = this.proposals.get(id), key = `${this.scope}|${id}`; await ask("proposals", "readwrite", x => value ? x.put(value, key) : x.delete(key)).catch(() => {}); }

	#clearProposals() {
		for (const { root, box, element } of this.#boxes) { box.remove(); if (element && element !== this.region?.element) element.hidden = false; queueMicrotask(() => root.unmount()); }
		if (this.region) this.region.box.hidden = false;
		this.#boxes = [];
	}
	/** Shows the ones of this page at their places. */
	placeProposals() {
		const wanted = [...this.proposals.values()].map(x => [x, this.preview === x.id ? undefined : this.#elementOf(x)]).filter(([x, element]) => this.preview === x.id || element);
		if (wanted.length === this.#boxes.length && wanted.every(([x, element], i) => this.#boxes[i].proposal === x && this.#boxes[i].element === element && this.#boxes[i].box.isConnected)) return;
		this.#clearProposals();
		for (const [proposal, element] of wanted) {
			const is_open = element && element === this.region?.element;
			if (is_open && !this.region.is_page) continue; // the person is writing there now
			const box = document.createElement("div");
			if (this.preview === proposal.id) this.textBox().replaceChildren(box);
			else { (is_open ? this.region.box : element).after(box); (is_open ? this.region.box : element).hidden = true; }
			const root = Lilact.createRoot(box);
			root.render(<ProposalBox app={this} proposal={proposal}/>);
			this.#boxes.push({ proposal, element, box, root });
		}
	}
	#elementOf({ id, href, edits: [{ path }] }) {
		if (href?.split("#")[0] !== this.href) return;
		if (id.startsWith("page:") || id.startsWith("file:")) return $$("[data-place]", this.textBox()).find(x => { const place = JSON.parse(x.dataset.place); return place.path === path && (id.startsWith("page:") ? place.begin === undefined : place.kind === "module"); });
		const section = document.getElementById(decodeURIComponent(href.split("#")[1] ?? ""));
		return section && $("[data-place]", section);
	}
	async showProposal(proposal) {
		if (proposal.is_new) {
			await this.leave();
			this.preview = proposal.id;
			this.placeProposals();
			scrollTo(0, 0);
		}
		else {
			await this.visit(new URL(proposal.href, this.root).href);
			this.#boxes.find(x => x.proposal === proposal)?.box.scrollIntoView({ block: "center" });
		}
		if (innerWidth < 1000) this.setPanel(false);
	}
	async refuse({ id }) {
		this.proposals.delete(id);
		await this.#keepProposal(id);
		if (this.preview === id) { this.preview = undefined; this.#clearProposals(); return this.visit(new URL(this.href, this.root).href, { is_back: true }).then(() => this.refresh()); }
		this.placeProposals();
		this.tell();
	}
	async accept(list, { is_edited = false } = {}) {
		this.region?.save.now();
		await this.region?.saving;
		let made;
		for (const proposal of list) {
			try {
				const [{ path, target, before, after }] = proposal.edits;
				if (target.page && before !== undefined) { // the page can have changed at another place
					const now = await this.files.read(path), joined = now === before ? after : joinChanges(before, after, now ?? "");
					if (joined === undefined) { await this.#renew(proposal, now); continue; }
					Object.assign(proposal.edits[0], { before: now, after: joined });
				}
				const files = await applyProposal(proposal, this.host);
				this.proposals.delete(proposal.id);
				await this.#keepProposal(proposal.id);
				for (const [x, text] of files) { this.region?.take(x, text, { is_own: true, can_undo: true }); await this.files.write(x, text); }
				if (proposal.is_new) made = path;
			}
			catch (error) { if (!error.is_old) { this.set({ problem: error.message }); return; } await this.#renew(proposal); }
		}
		this.preview = undefined;
		this.placeProposals();
		await this.saved();
		if (made) this.go(made);
		else if (is_edited && list.length === 1 && !this.region) {
			this.setEditing(true);
			const element = list[0].id.startsWith("page:") ? undefined : this.#elementOf(list[0]);
			if (element) this.openRegion(element);
		}
	}
	// Something was changed since it was proposed. The person sees it against the text of now.
	async #renew(proposal, text) {
		const doc = await this.host.readDoc(), edits = [];
		for (const x of proposal.edits) {
			const before = x.target.page ? text ?? await this.files.read(x.path) : await textAt(doc, x.target, this.host);
			if (before !== undefined) edits.push({ ...x, before });
		}
		this.proposals.set(proposal.id, { ...proposal, edits, note: "The text was changed in the meantime. This is how it would be now" });
		if (!edits.length) this.proposals.delete(proposal.id);
		await this.#keepProposal(proposal.id);
		this.placeProposals();
		this.tell();
	}

	setEditing(is_editing) {
		if (is_editing === this.is_editing) return;
		this.is_editing = is_editing;
		html.classList.toggle("is-editing", is_editing);
		try { sessionStorage.setItem("lilact-doc-mode", is_editing ? "edit" : "read"); } catch { /* it isn't allowed */ }
		if (is_editing) this.#openPage();
		else { this.#turn++; this.leave(); }
		this.tell();
	}
	// The text of a page is always open
	async #openPage() {
		if (html.dataset.path) await this.openRegion($$("[data-place]", this.textBox()).find(x => JSON.parse(x.dataset.place).path === html.dataset.path));
		this.placeProposals();
	}

	/** Follows a link of a text that is being written: to a page of this site, or into another tab. */
	openLink(href) {
		if (href.startsWith(this.root) && !/\/assets\//.test(href)) this.visit(href); else open(href, "_blank", "noopener");
	}
	click(event) {
		const link = event.target.closest?.("a[href]");
		if (link && !event.defaultPrevented && !event.button && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && !link.target && !link.hasAttribute("download") && link.href.startsWith(this.root) && !/\/assets\//.test(link.href)) {
			event.preventDefault();
			return void this.visit(link.href);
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
		if (this.code && !this.code.is_saved) this.code.save();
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
		try { await this.#open(element, event, ++this.#turn); } finally { if (this.opening === element) this.opening = undefined; }
	}
	async #open(element, event, turn) {
		const nameOf = x => { const { path, name, kind } = JSON.parse(x.dataset.place); return [path, name, kind].join("|"); }, wanted = nameOf(element);
		const same = () => $$("[data-place]", this.textBox()).filter(x => nameOf(x) === wanted), index = same().indexOf(element);
		await this.leave();
		let code, place;
		for (let i = 0; ; i++) {
			code = await this.files.read(JSON.parse(element.dataset.place).path) ?? "";
			if (turn !== this.#turn) return;
			if (!element.isConnected) element = same()[index]; // the page was made again
			if (!element) return;
			place = JSON.parse(element.dataset.place);
			if (place.begin === undefined || versionOf(code) === place.version) break;
			if (i === 2) return this.set({ problem: `${place.path} was changed. Press the text again.` });
			await this.saved(); // the file is newer than the page
			if (turn !== this.#turn) return;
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
		this.setEditing(true);
		return this.visit(new URL(encodeURI(page.href), this.root).href);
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
		placeholder={is_page ? "Write here, or press / for more" : `Describe ${place.name ?? "this"}`} onSave={() => region.save.now()} onLeave={() => { if (!is_page) app.leave(); else region.save.now(); }} onDrawn={showLive} onOpenLink={x => app.openLink(x)}
		onAsk={app.options.assistant ? text => { app.asked = `About this in ${place.name ?? place.path}:\n> ${text.replace(/\n/g, "\n> ")}\n\n`; app.setPanel(true); } : undefined}/>;
}

// The live examples run in the text that is edited too
const loadLive = async () => { if (!globalThis.lilactDocLive) await import(/* @vite-ignore */ new URL("assets/live.js", app.root).href); };
function showLive(element) {
	if (element.querySelector("[data-live]")) loadLive().then(() => globalThis.lilactDocLive.watch(element)).catch(() => {});
}

/* What is in the page around the text */

const STATES = {
	saved: ["Saved"], saving: ["Saving"], kept: ["Kept in this browser"], away: ["Kept here until the server is back"], conflict: ["Changed at two places"], refused: ["Not saved"], locked: ["Not saved, as the token is needed"],
};

function Tools() {
	useSyncExternalStore(app.subscribe, () => app.version, () => app.version);
	const { files, is_editing, kind } = app, [menu, setMenu] = useState();
	const own_state = files.state === "saved" && files.shown.size && files.place?.kind !== "folder" ? "kept" : files.state;
	const [state] = STATES[own_state], has_problem = /^(?:conflict|refused|locked)$/.test(own_state);
	const is_file = Boolean(html.dataset.path);
	const items = [
		{ id: "panel", title: app.index.problems?.length ? `What is missing: ${app.index.problems.filter(x => !x.is_minor).length}` : "What is missing", icon: "tasks", run: () => app.setPanel(true) },
		{ id: "new", title: "New page", icon: "plus", run: () => app.set({ dialog: "new" }) },
		...is_file ? [
			{ id: "page", title: "This page", icon: "page", run: () => app.set({ dialog: "page" }) },
			{ id: "remove", title: "Remove this page", icon: "remove", run: () => app.set({ dialog: "remove" }) },
		] : [],
		...kind === "site" ? [
			...globalThis.showDirectoryPicker && files.place?.kind !== "folder" ? [{ id: "folder", title: files.older_folder ? `Go on in the folder ${files.older_folder.name}` : "Write into a folder", icon: "tag", is_first: true, run: openFolder }] : [],
			...files.shown.size ? [{ id: "download", title: "Download what is changed", icon: "down", run: () => app.download() }, { id: "discard", title: "Undo all the changes", icon: "undo", run: () => app.set({ dialog: "discard" }) }] : [],
		] : [],
		...app.has_app ? [
			...matchMedia("(max-width: 700px)").matches ? [{ id: "app", title: app.is_app ? "Back to the documentation" : "Show the app", icon: "code", is_first: true, run: () => app.setApp(!app.is_app) }] : [],
			{ id: "tab", title: "Open the app in a tab", icon: "outside", is_first: !matchMedia("(max-width: 700px)").matches, run: () => app.openApp() },
		] : [],
	];
	const [chosen, setChosen] = useState(0);
	const say = own_state === "saved" && !is_editing ? "" : state;
	return <>
		<button type="button" className={`edit-state${has_problem ? " is-problem" : ""}`} data-keep-open hidden={!say} onClick={() => app.set({ dialog: own_state === "conflict" ? "conflict" : own_state === "locked" ? "token" : "state" })} aria-live="polite">{say}</button>
		<button type="button" className="edit-toggle" data-keep-open aria-pressed={is_editing} onClick={() => app.setEditing(!is_editing)}><Icon name={is_editing ? "done" : "pen"}/>{is_editing ? "Done" : "Edit"}</button>
		{app.has_app && <button type="button" className="edit-toggle app-toggle" data-keep-open title={app.is_app ? "Show the documentation" : "Show the page of the project itself"} onClick={() => app.setApp(!app.is_app)}>{app.is_app ? "Docs" : "App"}</button>}
		{app.has_files && <button type="button" className={`round files-button${app.build_problem || app.bundler?.state === "wrong" ? " is-wrong" : ""}`} data-keep-open aria-label="Files" title="The files of the project" aria-pressed={Boolean(app.has_code)} onClick={() => app.setCode(!app.has_code)}><Icon name="code"/></button>}
		{app.options.assistant && <button type="button" className="round assistant-button" data-keep-open aria-label="Assistant" title="Assistant" aria-pressed={Boolean(app.has_panel)} onClick={() => app.setPanel(!app.has_panel)}><Icon name="assistant"/>{app.proposals.size > 0 && <small>{app.proposals.size}</small>}</button>}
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
	const [message, setMessage] = useState(), close = () => { const { afterDialog } = app; setMessage(); app.set({ dialog: null, afterDialog: undefined }); afterDialog?.(); };
	useEffect(() => { if (dialog) ref.current?.showModal(); }, [dialog]);
	const act = action => async event => { event.preventDefault(); setMessage(); try { if (await action(Object.fromEntries(new FormData(event.currentTarget.form ?? event.currentTarget)), event) !== false) close(); } catch (error) { setMessage(error.message); } };
	const { has_panel, has_code } = app;
	const View = { new: NewPage, page: PageFacts, remove: RemovePage, discard: Discard, conflict: Conflict, state: State, token: Token, app: NoApp }[dialog];
	return <>
		{has_panel && <Panel app={app}/>}
		{has_code && <CodePanel app={app}/>}
		{View && <dialog ref={ref} className="edit-dialog" data-keep-open onClose={close} onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
			<View key={dialog} act={act} close={() => ref.current.close()}/>
			{message && <p className="problem" role="alert">{message}</p>}
		</dialog>}
		{problem && !View && <p className="edit-problem" role="alert">{problem}<Tool icon="close" label="Close" onClick={() => app.set({ problem: undefined })}/></p>}
	</>;
}

const Buttons = ({ name, close, is_removing, children }) => <footer>{children}<button type="button" onClick={close}>Cancel</button><button className={is_removing ? "main is-removing" : "main"}>{name}</button></footer>;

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

const NoApp = ({ close }) => <div>
	<h2>There is no page of your app yet</h2>
	<p>This button shows your app beside its code. It is found if it is one of these files, also if you make it now:</p>
	<p><code>index.html</code>, or the same in <code>public</code>, <code>static</code>, <code>www</code> or <code>demo</code></p>
	<p>If it is somewhere else, or has a server of its own, tell it in <code>lilact-doc.json</code>:</p>
	<p><code>{'{ "app": "http://localhost:5173" }'}</code></p>
	<footer><button type="button" className="main" onClick={close}>Close</button></footer>
</div>;

const RemovePage = ({ act, close }) => <form onSubmit={act(() => app.removePage())}>
	<h2>Remove this page?</h2>
	<p>The file <code>{html.dataset.path}</code> is removed. Links to it from other pages stay as they are.</p>
	<Buttons name="Remove" close={close} is_removing/>
</form>;

function Token({ act, close }) {
	const [is_new, setIsNew] = useState(false);
	return <form onSubmit={act(({ token }) => app.unlock(token))}>
		<h2>{app.files.place.is_expired ? "The token has expired" : "The token for saving"}</h2>
		<p>{app.files.place.is_expired && !is_new ? <>Print a new one. It comes into the command line, where <code>lilact-doc --edit</code> is running.</> : <>The command line shows it, where <code>lilact-doc --edit</code> is running. Every start has a new one.</>}{!app.files.place.key && " Without it, what you write only stays in this browser."}</p>
		<label>Token<input name="token" className="is-code" required autoFocus autoComplete="off" spellCheck="false"/></label>
		{is_new && <p role="status">A new one is in the command line now. The older one isn't accepted anymore.</p>}
		<Buttons name="Use it" close={close}><button type="button" onClick={act(async () => { await app.files.place.renew(); setIsNew(true); return false; })}>Print a new one</button></Buttons>
	</form>;
}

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
		{files.state === "refused" && (files.refused.size ? <>
			<p>These changes are kept here, but they can't be written into the files:</p>
			<ul>{[...files.refused].map(([path, message]) => <li key={path}><code>{path}</code>: {message} <button type="button" onClick={async () => { await files.drop(path); app.saved(); }}>Forget this change</button></li>)}</ul>
		</> : <p>{files.message}</p>)}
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

	let mode, has_panel;
	try { mode = sessionStorage.getItem("lilact-doc-mode"); has_panel = sessionStorage.getItem("lilact-doc-panel") || new URL(location.href).searchParams.has("code") && sessionStorage.getItem("lilact-doc-assistant-login"); } catch { /* it isn't allowed */ }
	if (is_asked || mode === "edit" || kind === "server" && mode !== "read") app.setEditing(true);
	if (has_panel) app.setPanel(true);
	try { if (app.has_files && sessionStorage.getItem("lilact-doc-code")) app.setCode(true); } catch { /* as above */ }
	app.placeProposals();
	if (is_asked && kind === "site" && !app.files.place && globalThis.navigator.serviceWorker === undefined) app.set({ problem: "This page isn't from a safe address (https), so what you write can't be shown in the other pages." });
}
