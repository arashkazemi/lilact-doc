/*
	The files of the project in a page. What is written is first kept in this browser, and then goes to the place of the files: the server of
	`npx lilact-doc --edit`, or a folder of this computer. If there is none, or it can't be reached, it waits here.
*/

import { joinChanges, joinOwn, versionOf } from "../write.js";

/** @returns {Promise<IDBDatabase>} */
const database = () => new Promise((resolve, reject) => {
	const request = indexedDB.open("lilact-doc", 2);
	request.onupgradeneeded = () => { for (const x of ["drafts", "shown", "folders", "proposals"]) if (!request.result.objectStoreNames.contains(x)) request.result.createObjectStore(x); };
	request.onsuccess = () => resolve(request.result);
	request.onerror = () => reject(request.error);
});
/** Asks the database of this browser. Without one, like in some private windows, there is no answer. */
export const ask = async (store, mode, action) => {
	const opened = await (ask.opened ??= database().catch(() => undefined)); // a private window can be without one
	if (!opened) return;
	return new Promise((resolve, reject) => {
		const request = action(opened.transaction(store, mode).objectStore(store));
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
};

/** The files behind the server of `--edit`. */
export class ServerFiles {
	kind = "server";
	/** `token` is the one of the page, and `key` the one that the person gives, for saving. */
	constructor(root, token) { Object.assign(this, { root, token, name: `lilact-doc-token:${root}` }); try { this.key = localStorage.getItem(this.name) ?? undefined; } catch { /* it isn't allowed */ } }

	/** Takes the token that the command line shows. */
	async unlock(key) {
		try { const { time } = await this.#ask("unlock", { key }); this.ends_at = time === undefined ? undefined : Date.now() + time; } catch (error) { if (error.is_refused) throw error; } // if the server is away, it is seen when something is saved
		this.is_expired = false;
		if (key === this.key) return;
		this.key = key;
		try { localStorage.setItem(this.name, key); } catch { /* as above */ }
	}

	/** Lets the command line show a new one. */
	async renew() { await this.#ask("renew", {}); this.lock(); }

	/** Forgets the token, as it isn't accepted anymore. */
	lock(is_expired = false) {
		try { if (localStorage.getItem(this.name) === this.key) localStorage.removeItem(this.name); } catch { /* as above */ }
		Object.assign(this, { key: undefined, ends_at: undefined, is_expired });
	}

	async #ask(action, { key = this.key, ...options }, is_again) {
		const response = await fetch(new URL("lilact-doc-api", this.root), { method: "POST", headers: { "x-lilact-doc": this.token, ...key && { "x-lilact-doc-token": encodeURIComponent(key) }, "Content-Type": "application/json" }, body: JSON.stringify({ action, ...options }) });
		const result = await response.json();
		if (result.is_old && !is_again) { // the server was started again
			const page = await (await fetch(this.root, { cache: "reload" })).text();
			const token = page.match(/data-token="([^"]+)"/)?.[1];
			if (token && token !== this.token) { this.token = token; return this.#ask(action, { key, ...options }, true); }
		}
		if (response.status === 409 && "text" in result) return { theirs: result.text ?? undefined };
		if (result.is_locked && key && key === this.key) this.lock(result.is_expired);
		if (!response.ok) throw Object.assign(new Error(result.error), { is_refused: true, is_locked: result.is_locked });
		return result;
	}
	async read(path) { return (await this.#ask("read", { path })).text ?? undefined; }
	write(path, text, base) { return this.#ask("write", { path, text, version: base === undefined ? null : versionOf(base) }); }
	remove(path, base) { return this.#ask("remove", { path, version: versionOf(base) }); }
	async find(name) { return (await this.#ask("find", { name })).found; }
	/** The files that can be opened, and the original templates. */
	list() { return this.#ask("list", {}); }
	/** Where the page of the project itself is: `{ address }`, or `{ port, start }`. */
	app() { return this.#ask("app", {}); }
	/** The path of the file that a code of this page is from, if it is in the project. */
	async sourceOf(name) { return (await this.#ask("sourceOf", { name })).path; }
	/** What a template has, before it is written. */
	look(source) { return this.#ask("look", { source }); }
	begin(id, name) { return this.#ask("begin", { id, name }); }
	install() { return this.#ask("install", {}); }
	/** The packages of the project. */
	packages() { return this.#ask("packages", {}); }
	newerPackages() { return this.#ask("newerPackages", {}); }
	searchPackages(text) { return this.#ask("searchPackages", { text }); }
	changePackages(change) { return this.#ask("changePackages", change); }
	async check(path, text) { return (await this.#ask("check", { path, text })).problems; }
	rename(path, to, base) { return this.#ask("rename", { path, to, version: versionOf(base) }); }
	async add(path, blob) { return (await this.#ask("add", { path, content: await toBase64(blob) })).path; }
}
const toBase64 = blob => new Promise((resolve, reject) => { const reader = new FileReader; reader.onload = () => resolve(reader.result.split(",")[1]); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob); });

/** The files of a folder that is opened with the File System Access API. */
export class FolderFiles {
	kind = "folder";
	constructor(folder) { this.folder = folder; }

	async #find(path, create = false) {
		const parts = path.split("/"), name = parts.pop();
		let folder = this.folder;
		for (const x of parts) folder = await folder.getDirectoryHandle(x, { create });
		return { folder, name };
	}
	async #file(path) {
		try { const { folder, name } = await this.#find(path); return await (await folder.getFileHandle(name)).getFile(); }
		catch (error) { if (error.name !== "NotFoundError" && error.name !== "TypeMismatchError") throw error; }
	}
	async read(path) { return (await this.#file(path))?.text(); }
	async #put(path, content) {
		const { folder, name } = await this.#find(path, true);
		const stream = await (await folder.getFileHandle(name, { create: true })).createWritable();
		await stream.write(content);
		await stream.close();
	}
	async write(path, text, base) {
		const now = await this.read(path);
		if (now !== base) return { theirs: now };
		await this.#put(path, text);
		return {};
	}
	async remove(path, base) {
		const now = await this.read(path);
		if (now !== base) return { theirs: now };
		const { folder, name } = await this.#find(path);
		await folder.removeEntry(name);
		return {};
	}
	async add(path, blob) {
		const [, stem, extension] = path.match(/^(.*?)(\.\w+)$/);
		for (let i = 1; ; i++) {
			const next = `${stem}${i > 1 ? `-${i}` : ""}${extension}`;
			if (await this.#file(next)) continue;
			await this.#put(next, blob);
			return next;
		}
	}
}

/** The one of the texts that has the most in common with this one. */
function nearestOf(text, others) {
	const distance = other => {
		const length = Math.min(text.length, other.length);
		let a = 0, b = 0;
		while (a < length && text[a] === other[a]) a++;
		while (b < length - a && text.at(-1 - b) === other.at(-1 - b)) b++;
		return Math.max(text.length, other.length) - a - b;
	};
	return others.map(x => [distance(x), x]).sort((x, y) => x[0] - y[0])[0]?.[1];
}

export class Files {
	/**
	 * What waits here: the path, and `{ text, base }`, `{ blob }` for a picture, or `{ is_removed: true, base }`. `sent` has the texts that were
	 * sent since `base`. The file can have one of them already, as an answer can be lost, also by closing the page.
	 */
	drafts = new Map;
	/** All that is changed since the site was made, for drawing it again here. */
	shown = new Map;
	conflicts = new Map; // the path, and `{ theirs }`
	refused = new Map; // the path, and why. The other files don't wait for them.
	state = "saved"; // or "saving", "kept", "away", "conflict", "refused", "locked"
	#known = new Map; // how the files are at their place, as far as it is known
	#listeners = new Set;
	#work = Promise.resolve();

	/**
	 * @param {object} options
	 * @param {string} options.scope - What the drafts of a site are kept by. The ones of two sites or projects are separate.
	 * @param {string} [options.older_scope] - Where they were kept until 0.3.2.
	 * @param {ServerFiles | FolderFiles} [options.place]
	 * @param {(path: string) => Promise<string | undefined>} options.readKept - Reads a file from the ones that came with the site.
	 */
	constructor({ scope, older_scope, place, readKept }) { Object.assign(this, { scope, older_scope, place, readKept }); }

	subscribe = listener => { this.#listeners.add(listener); return () => this.#listeners.delete(listener); };
	#tell(event = {}) { for (const x of this.#listeners) x(event); }
	#set(state, message) { this.message = message; if (state !== this.state) { this.state = state; this.#tell(); } }

	async open() {
		const readAll = async (name, scope) => {
			const range = IDBKeyRange.bound(`${scope}|`, `${scope}|\uffff`);
			const [keys, values] = [await ask(name, "readonly", x => x.getAllKeys(range)) ?? [], await ask(name, "readonly", x => x.getAll(range)) ?? []];
			return keys.map((x, i) => [x.slice(scope.length + 1), values[i]]);
		};
		for (const name of ["drafts", "shown"]) for (const [path, value] of await readAll(name, this.scope)) this[name].set(path, value);
		// Until 0.3.2, a draft without a text was a file that is removed, but it was also made by mistake. Then nothing is shown as removed.
		for (const [path, draft] of [...this.drafts]) if (!draft.blob && !draft.is_removed && typeof draft.text !== "string") {
			const is_meant = this.shown.has(path) && this.shown.get(path).content === undefined;
			await this.#keep(path, is_meant ? { is_removed: true, base: draft.base } : undefined);
		}
		// The older ones can be from another project. They belong to this one if they began from what its file has now.
		if (this.older_scope) for (const [path, draft] of await readAll("drafts", this.older_scope)) {
			const is_own = typeof draft.text === "string" && typeof draft.base === "string" && await this.place.read(path).catch(() => {}) === draft.base;
			if (is_own && !this.drafts.has(path)) await this.#keep(path, draft);
			if (is_own || typeof draft.text !== "string") await ask("drafts", "readwrite", x => x.delete(`${this.older_scope}|${path}`));
		}
		if (!this.place) {
			const folder = await ask("folders", "readonly", x => x.get(this.scope));
			if (folder && await folder.queryPermission({ mode: "readwrite" }) === "granted") this.place = new FolderFiles(folder);
			else if (folder) this.older_folder = folder;
		}
		if (this.drafts.size) await this.send();
		return this;
	}

	async #show(path, content) {
		if (this.place?.kind === "server" && this.state !== "away") return; // the server makes the site
		this.shown.set(path, { content });
		try { await ask("shown", "readwrite", x => x.put({ content }, `${this.scope}|${path}`)); } catch { /* as above */ }
	}
	/** Forgets the changes that the site has now. */
	async forget(isKnown = () => true) {
		for (const [path, { content }] of [...this.shown]) {
			if (this.drafts.has(path) || !isKnown(path, content)) continue;
			this.shown.delete(path);
			await ask("shown", "readwrite", x => x.delete(`${this.scope}|${path}`));
		}
	}

	async #keep(path, draft) {
		if (draft) this.drafts.set(path, draft); else this.drafts.delete(path);
		try { await ask("drafts", "readwrite", x => draft ? x.put(draft, `${this.scope}|${path}`) : x.delete(`${this.scope}|${path}`)); } catch { /* there is no place left, or none at all */ }
	}

	// One after another, so the answer of a reading isn't older than what was saved before it
	#inTurn(action) {
		const result = this.#work.then(action);
		this.#work = result.catch(() => {});
		return result;
	}

	// Only one answer can be lost while the server is there. What is kept for that case is older.
	async #ask(path) {
		for (let i = 0; ; i++) try { return await this.place.read(path); } catch (error) { if (error.is_refused || i === 2) throw error; await new Promise(resolve => setTimeout(resolve, 200)); }
	}

	async #readPlace(path) {
		if (this.place) try { return await this.#inTurn(async () => { const text = await this.#ask(path); this.#known.set(path, text); return text; }); } catch (error) { if (error.is_refused) throw error; this.#set("away"); }
		const text = await this.readKept(path);
		this.#known.set(path, text);
		return text;
	}

	/** The text of a file, as it is with what waits here. */
	async read(path) {
		const draft = this.drafts.get(path);
		return draft ? draft.text : this.#readPlace(path);
	}

	/** Takes a new text for a file. If it was written on an older text than the one that is here now, `from`, the two are joined. */
	async write(path, text, from) {
		if (typeof text !== "string") throw new Error(`There is no text for ${path}.`);
		this.#tell({ written: path, text });
		await this.#change(path, { text }, from);
	}

	/** Removes a file. */
	remove(path) { return this.#change(path, { is_removed: true }); }

	async #change(path, change, from) {
		if (!this.drafts.has(path) && !this.#known.has(path)) await this.#readPlace(path);
		const draft = this.drafts.get(path), base = draft ? draft.base : this.#known.get(path);
		const now = draft ? draft.text : base;
		let is_joined = false;
		if (from !== undefined && now !== undefined && now !== from) {
			const text = (draft ? joinOwn : joinChanges)(from, change.text, now);
			if (text !== undefined) { is_joined = text !== change.text; change = { text }; }
			else if (!this.conflicts.has(path)) return this.oppose(path, change.text, from, now, Boolean(draft));
		}
		// What is taken back has to be sent too, if the file can have the change already
		const is_as_before = change.text === base && !change.is_removed && !this.conflicts.has(path) && !draft?.sent;
		await this.#keep(path, is_as_before ? undefined : { ...change, base, ...draft?.sent && { sent: draft.sent } });
		if (is_joined) this.#tell({ joined: path, text: change.text });
		await this.send();
		await this.#show(path, change.text);
	}

	/** Keeps a picture. The address can be another one than the wanted one, if there is already such a file. */
	async add(path, blob) {
		if (this.place) try { return { path: await this.place.add(path, blob), is_sent: true }; } catch (error) { if (error.is_refused) throw error; this.#set("away"); }
		const [, stem, extension] = path.match(/^(.*?)(\.\w+)$/);
		let next = path;
		for (let i = 2; this.drafts.has(next); i++) next = `${stem}-${i}${extension}`;
		await this.#keep(next, { blob });
		await this.#show(next, blob);
		this.#set(this.place ? "away" : "kept");
		return { path: next };
	}

	/** Sends what waits here. One file after another, so no change comes before an older one. */
	send() { return this.#inTurn(() => this.#send()).catch(error => { this.#set("refused", error.message); }); }
	async #send() {
		if (!this.place) return this.#set(this.drafts.size ? "kept" : "saved");
		this.refused.clear();
		for (const path of [...this.drafts.keys()]) {
			const draft = this.drafts.get(path);
			if (!draft || this.conflicts.has(path)) continue;
			if (this.state !== "away") this.#set("saving");
			let result;
			const is_again = draft.sent?.includes(draft.text);
			if (!draft.blob && !is_again) await this.#mark(path, x => [...x, draft.text].slice(-20));
			try {
				result = draft.blob ? { path: await this.place.add(path, draft.blob) } : draft.is_removed ? await this.place.remove(path, draft.base) : await this.place.write(path, draft.text, draft.base);
			}
			catch (error) {
				if (error.is_refused && !is_again) await this.#mark(path, x => x.filter(y => y !== draft.text)); // it wasn't taken
				if (error.is_locked) return this.#set("locked", error.message);
				if (error.is_refused || error.name === "NotAllowedError") { this.refused.set(path, error.message); continue; }
				return this.#set("away");
			}
			const now = this.drafts.get(path); // it can be written on in the meantime, or be gone
			if (!("theirs" in result)) {
				this.#known.set(path, draft.text);
				await this.#keep(path, now && now !== draft ? { ...now, base: draft.text, sent: undefined } : undefined);
				if (now && now !== draft) return this.#send();
				this.#tell({ sent: path });
				continue;
			}
			if (!now) { this.#known.set(path, result.theirs); continue; }
			if (now.sent?.includes(result.theirs) && now.text !== result.theirs) { await this.#keep(path, { ...now, base: result.theirs, sent: undefined }); return this.#send(); }
			await this.#meet(path, result.theirs);
		}
		this.#set(this.conflicts.size ? "conflict" : this.refused.size ? "refused" : "saved", [...this.refused.values()].join(" "));
	}

	// Remembers what is sent, in the same draft, as it is compared with what is written in the meantime
	async #mark(path, change) {
		const draft = this.drafts.get(path);
		if (!draft) return;
		const sent = change(draft.sent ?? []);
		draft.sent = sent.length ? sent : undefined;
		await this.#keep(path, draft);
	}

	// The file is another one than the one that was changed here
	async #meet(path, theirs) {
		const draft = this.drafts.get(path);
		this.#known.set(path, theirs);
		if (draft.text === theirs && !(draft.is_removed && theirs !== undefined)) { await this.#keep(path); this.#tell({ sent: path }); return; }
		const joined = draft.is_removed || theirs === undefined || draft.base === undefined ? undefined : joinChanges(nearestOf(theirs, [draft.base, ...draft.sent ?? []].filter(x => x !== undefined)), draft.text, theirs);
		if (joined === undefined) { this.conflicts.set(path, { theirs }); this.#tell({ conflict: path }); return; }
		await this.#keep(path, { text: joined, base: theirs });
		this.#tell({ joined: path, text: joined });
		return this.#send();
	}

	/** What is written here and what is in the file can't be joined. With `is_own` the other text is also from here, and not in the file. */
	async oppose(path, text, base, theirs, is_own = false) {
		if (is_own) base = this.drafts.has(path) ? this.drafts.get(path).base : this.#known.get(path);
		await this.#keep(path, { text, base });
		this.conflicts.set(path, { theirs, is_own });
		this.#set("conflict");
		this.#tell({ conflict: path });
	}

	/** Decides a conflict: with the text that should stay. */
	async settle(path, text) {
		const { theirs, is_own } = this.conflicts.get(path), base = is_own ? this.drafts.get(path)?.base : theirs;
		this.conflicts.delete(path);
		await this.#keep(path, text === base ? undefined : { text, base });
		this.#tell({ joined: path, text, is_chosen: true });
		await this.send();
	}

	/** Forgets what waits here for a file, so it stays as it is at its place. */
	async drop(path) {
		await this.#keep(path);
		this.conflicts.delete(path);
		this.shown.delete(path);
		await ask("shown", "readwrite", x => x.delete(`${this.scope}|${path}`));
		await this.send();
		this.#tell({ joined: path, text: await this.#readPlace(path), is_chosen: true });
	}

	/** Looks whether a file was changed at its place. */
	async look(path) {
		if (!this.place) return;
		let now, before;
		try { await this.#inTurn(async () => { before = this.#known.get(path); now = await this.place.read(path); if (!this.drafts.has(path)) this.#known.set(path, now); }); } catch { return; }
		if (now === before) { if (this.drafts.size) this.send(); return; }
		if (this.conflicts.get(path)?.is_own) return; // the other text is only here
		if (this.drafts.has(path)) { this.conflicts.delete(path); return this.send(); }
		this.#tell({ joined: path, text: now });
	}

	async openFolder(folder) {
		if (!folder) {
			folder = this.older_folder ?? await showDirectoryPicker({ id: "lilact-doc", mode: "readwrite" });
			if (await folder.requestPermission({ mode: "readwrite" }) !== "granted") return;
		}
		const files = new FolderFiles(folder);
		await this.check?.(files);
		this.place = files;
		this.older_folder = undefined;
		await ask("folders", "readwrite", x => x.put(folder, this.scope));
		this.#known.clear();
		await this.send();
		this.#tell();
	}

	async discard() {
		for (const x of [...this.drafts.keys()]) await this.#keep(x);
		await this.forget();
		this.conflicts.clear();
		this.refused.clear();
		this.#known.clear();
		this.#set("saved");
	}
}
