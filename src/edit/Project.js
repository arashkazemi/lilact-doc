/*
	What `--files` adds: the files of the project at the side, the templates while they are written, and the page of the app itself.
*/

import { CodeFile } from "./Code.jsx";
import { $, $$, html } from "./page.js";

export class Project {
	constructor(app) { this.app = app; }
	set(values) { Object.assign(this, values); this.app.tell(); }

	/* The files of the project */
	get has_files() { return this.app.kind === "server" && "files" in html.dataset; }
	code_version = 0;
	unsaved = new Map; // the files that have mistakes, and aren't open

	get has_app() { return this.app.kind === "server" && "app" in html.dataset; }
	/** The address of the page of the project itself. It is at another port, so its scripts can't reach the editor. */
	async appAddress() {
		const { address, port, start } = await this.app.files.place.app();
		if (!address && !port) throw Object.assign(new Error("There is no page of your app yet."), { is_missing: true });
		return address ?? `${location.protocol}//${location.hostname}:${port}${start}`;
	}
	#tellApp(error, afterDialog) { this.app.set(error.is_locked ? { dialog: "token", afterDialog } : error.is_missing ? { dialog: "app" } : { problem: error.message }); }
	/** Shows the page of the project instead of its documentation, or the documentation again. What is done in it stays. */
	async setApp(is_shown) {
		if (is_shown === Boolean(this.is_app)) return;
		if (is_shown && !$(".app-view")) {
			let src;
			try { src = await this.appAddress(); }
			catch (error) { return this.#tellApp(error, () => this.app.files.place.key && this.setApp(true)); }
			const frame = Object.assign(document.createElement("iframe"), { className: "app-view", title: `${this.app.index.name || "The project"} itself`, allowFullscreen: true });
			frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads allow-pointer-lock allow-presentation"); // everything but leaving this page
			frame.src = src;
			const { origin } = new URL(src);
			addEventListener("message", ({ source, origin: from, data }) => { // the button of the inspector, see follow.js
				const [name, line] = source === frame.contentWindow && from === origin && Array.isArray(data?.lilact_doc_source) ? data.lilact_doc_source : [];
				if (typeof name === "string" && Number.isInteger(line) && line >= 0) this.openSourceOf(name, line);
			});
			document.body.append(frame);
		}
		if (is_shown) this.app.closeText();
		html.classList.toggle("has-app", is_shown);
		this.set({ is_app: is_shown });
	}
	/** Opens or closes the inspector of Lilact in the app. The page of it is another site, so it is asked by a message. See follow.js. */
	async inspect() {
		const frame = $(".app-view"), { origin } = new URL(frame.src);
		const answer = await new Promise(resolve => {
			const take = event => { if (event.source === frame.contentWindow && event.origin === origin && typeof event.data?.lilact_doc_inspector === "string") end(event.data.lilact_doc_inspector); };
			const end = x => { removeEventListener("message", take); clearTimeout(timeout); resolve(x); };
			const timeout = setTimeout(end, 4000, "The page of the app doesn't answer. If it uses Lilact, press Ctrl+Shift+L in it.");
			addEventListener("message", take);
			frame.contentWindow.postMessage("lilact-doc-inspector", origin);
		});
		this.app.set({ problem: answer || undefined });
	}
	async openApp() {
		const tab = open("", "_blank"); // it is only allowed at once
		try { const address = await this.appAddress(); tab.opener = null; tab.location.replace(address); }
		catch (error) { tab?.close(); this.#tellApp(error); }
	}

	setCode(is_open) {
		if (is_open && this.app.has_panel) this.app.setPanel(false);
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
		if (!code.is_saved) { this.unsaved.set(code.path, code); code.save().then(() => { if (code.is_saved) { this.unsaved.delete(code.path); this.app.tell(); } }); }
	}
	/** Gets the names, files and packages of the project, for what the code editor offers. Without the server there are only the names. */
	async learn() {
		const { place } = this.app.files, get = action => Promise.resolve().then(action).catch(() => undefined);
		const [doc, list, packages] = await Promise.all([get(() => this.app.host.readDoc()), this.has_files && get(() => place.list()), this.has_files && get(() => place.packages())]);
		const propsOf = ({ kind, signatures = [] }) => kind === "component" ? signatures.flatMap(x => x.params[0]?.members ?? []).filter(x => /^[\w$-]+$/.test(x.name) && x.name !== "children" && !x.deprecated).map(({ name, type }) => ({ name, type })) : undefined;
		this.known = {
			names: (doc?.modules ?? []).flatMap(x => x.entries.filter(x => !/type|interface/.test(x.kind) && /^[\w$]+$/.test(x.name)).map(y => ({ name: y.name, kind: y.kind, path: y.source?.path ?? x.path, is_default: y.is_default, props: propsOf(y) }))),
			files: list?.files, packages: packages?.list?.map(x => x.name),
		};
		this.app.tell();
	}
	async listFiles() {
		const list = await this.app.files.place.list();
		this.templates = list.templates;
		return list;
	}
	/** Shows the source of something beside its page. It can be changed while the page is edited, also without `--files`. */
	async openSource(place) {
		const [, path, line] = place.match(/^(.*):(\d+)$/), { app } = this;
		if (app.is_editing && app.kind === "server" && !app.files.place.key && !app.was_asked) { // before something is written
			app.was_asked = true;
			return app.set({ dialog: "token", afterDialog: () => this.openSource(place) });
		}
		await this.openCode(path, line - 1, true);
	}
	/** Opens the code that the app names, as the bundler or the browser knows it. */
	async openSourceOf(name, line) {
		try {
			const path = await this.app.files.place.sourceOf(name);
			if (!path) throw new Error(`The code of this component is in ${name.slice(0, 200)}, and not in a file of the project that can be opened.`);
			await this.openSource(`${path}:${line + 1}`);
		}
		catch (error) { this.app.set(error.is_locked ? { dialog: "token", afterDialog: () => this.app.files.place.key && this.openSourceOf(name, line) } : { problem: error.message }); }
	}
	/** Opens the packages of npm at the side. */
	openPackages() {
		if (!this.has_code) this.setCode(true);
		this.#leaveCode();
		this.set({ is_packages: true });
	}
	/** Opens a file at the side, or the list of them. */
	async openCode(path, line, is_source = false) {
		this.is_packages = false;
		if (!this.has_code) this.setCode(true);
		if (this.code?.path === path && path) { this.code_line = line; this.code.mark = is_source ? line : undefined; this.code.tell(); return this.app.tell(); }
		this.#leaveCode();
		if (!path) { this.code_version++; return this.app.tell(); }
		try {
			if (!this.templates && !is_source) await this.listFiles();
			let file = this.unsaved.get(path);
			this.unsaved.delete(path);
			if (!file) {
				const saved = await this.app.files.read(path), { folder, files } = this.templates ?? {}, name = folder && path.startsWith(`${folder}/`) ? path.slice(folder.length + 1) : undefined;
				const template = name && /\.jsx$|^style\.css$/.test(name) ? name : undefined;
				if (saved === undefined && !template) throw new Error(`${path} isn't there.`);
				file = new CodeFile(this.app, path, saved, { template, original: template && (files[name] ?? (name === "style.css" ? "" : undefined)) });
			}
			Object.assign(file, { is_source, mark: is_source ? line : undefined });
			this.code = file;
			this.code_line = line;
			this.app.tell();
			if (file.template) this.previewTemplate(file.template, file.text);
			else this.#endPreview();
		}
		catch (error) { this.app.set(error.is_locked ? { dialog: "token", afterDialog: () => this.app.files.place.key && this.openCode(path, line) } : { problem: error.message }); }
	}
	/** The first mistake of a code. Without the server nothing can tell. */
	async checkCode(path, text) { try { return (await this.app.files.place.check(path, text))[0]; } catch (error) { if (error.is_locked) return { message: "The token is needed for that.", is_locked: true }; /* otherwise it is away */ } }

	async makeFile(path) {
		if (await this.app.files.read(path) !== undefined) return this.openCode(path);
		await this.app.files.write(path, "");
		if (this.app.files.refused.has(path)) { const message = this.app.files.refused.get(path); await this.app.files.drop(path); throw new Error(message); }
		await this.app.saved();
		return this.openCode(path);
	}
	async removeFile(path) {
		const { code } = this, { template } = code;
		await this.app.files.remove(path);
		if (this.app.files.refused.has(path)) { const message = this.app.files.refused.get(path); await this.app.files.drop(path); throw new Error(message); }
		this.code = undefined;
		if (template) this.has_new_theme = true;
		await this.app.saved();
		if (template && code.original !== undefined) return this.openCode(path);
		this.#endPreview();
		this.code_version++;
		this.app.tell();
	}
	async renameFile(path, to) {
		if (!to || to === path) return;
		await this.code.save();
		if (!this.code.is_saved) throw new Error("It has a mistake, so it isn't saved. Correct it first.");
		await this.app.files.place.rename(path, to, this.code.saved);
		this.code = undefined;
		await this.app.saved();
		return this.openCode(to);
	}

	/* A template is drawn in a frame, as the readers will see it. The last good one stays until the next one is ready. */
	async previewTemplate(name, text) {
		if (this.app.is_older) { this.app.packed = undefined; this.app.is_older = false; }
		let pack;
		try { pack = await this.app.pack(); } catch { return; }
		const { result, error, reason, template, line } = await this.app.jobs.draw({ ...pack, theme: { ...pack.theme, [name]: text } }, name);
		if (error) return { message: template && template !== name ? `${template}${line !== undefined ? `, line ${line + 1}` : ""}: ${reason}` : reason ?? error, line: template === name ? line : undefined };
		if (this.code?.template !== name || this.code.text !== text) return;
		this.preview_files = result.files;
		this.showPreview(this.preview_href ?? this.app.view.href);
	}
	showPreview(href) {
		const text = this.preview_files?.get(href);
		if (text === undefined) return;
		this.preview_href = href;
		const root = new URL("../".repeat(href.split("/").length - 1) || "./", new URL(href, this.app.root)).href, css = this.preview_files.get("assets/style.css");
		let page = text.replace(/ data-edit="[^"]*"/, " data-edit=\"preview\"").replace(/<head>/, () => `<head><base href="${new URL(href, this.app.root).href}">`).replace(/<link rel="manifest"[^>]*>/, "").replace(/<script>[^]*?<\/script>/g, "").replace(/ data-root="[^"]*"/, () => ` data-root="${root}"`);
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
				if (link.href.startsWith(this.app.root) && this.preview_files.has(this.app.view.hrefOf(url))) { $$(".preview").forEach(x => x.contentWindow.scrollTo(0, 0)); this.showPreview(this.app.view.hrefOf(url)); }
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
		this.app.region?.save.now();
		Promise.resolve(this.app.region?.saving).then(() => { if (href && href !== this.app.view.href) location.assign(new URL(href, this.app.root)); else location.reload(); });
	}
}
