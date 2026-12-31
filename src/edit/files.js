/*
	The files of the project in a page. What is written is first kept in this browser, and then goes to the place of the files: the server of
	`npx lilact-doc --edit`, or a folder of this computer. If there is none, or it can't be reached, it waits here.
*/

import { joinChanges, versionOf } from "../write.js";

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
		await this.#ask("unlock", { key });
		this.key = key;
		try { localStorage.setItem(this.name, key); } catch { /* as above */ }
	}

	/** Lets the command line show a new one. */
	async renew() { await this.#ask("renew", {}); this.key = undefined; }

	async #ask(action, { key = this.key, ...options }, is_again) {
		const response = await fetch(new URL("lilact-doc-api", this.root), { method: "POST", headers: { "x-lilact-doc": this.token, ...key && { "x-lilact-doc-token": encodeURIComponent(key) }, "Content-Type": "application/json" }, body: JSON.stringify({ action, ...options }) });
		const result = await response.json();
		if (result.is_old && !is_again) { // the server was started again
			const page = await (await fetch(this.root, { cache: "reload" })).text();
			const token = page.match(/data-token="([^"]+)"/)?.[1];
			if (token && token !== this.token) { this.token = token; return this.#ask(action, { key, ...options }, true); }
		}
		if (response.status === 409 && "text" in result) return { theirs: result.text ?? undefined };
		if (result.is_locked) this.key = undefined;
		if (!response.ok) throw Object.assign(new Error(result.error), { is_refused: true, is_locked: result.is_locked });
		return result;
	}
	async read(path) { return (await this.#ask("read", { path })).text ?? undefined; }
	write(path, text, base) { return this.#ask("write", { path, text, version: base === undefined ? null : versionOf(base) }); }
	remove(path, base) { return this.#ask("remove", { path, version: versionOf(base) }); }
	async find(name) { return (await this.#ask("find", { name })).found; }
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

export class Files {
	/** What waits here: the path, and `{ text, base }`, or `{ blob }` for a picture. A text that is `undefined` is a file that is removed. */
	drafts = new Map;
	/** All that is changed since the site was made, for drawing it again here. */
	shown = new Map;
	conflicts = new Map; // the path, and `{ theirs }`
	state = "saved"; // or "saving", "kept", "away", "conflict", "refused", "locked"
	#known = new Map; // how the files are at their place, as far as it is known
	#sent = new Map; // what was sent last, as the answer can be lost
	#listeners = new Set;
	#work = Promise.resolve();

	/**
	 * @param {object} options
	 * @param {string} options.scope - The address of the site. The drafts of two sites are separate.
	 * @param {ServerFiles | FolderFiles} [options.place]
	 * @param {(path: string) => Promise<string | undefined>} options.readKept - Reads a file from the ones that came with the site.
	 */
	constructor({ scope, place, readKept }) { Object.assign(this, { scope, place, readKept }); }

	subscribe = listener => { this.#listeners.add(listener); return () => this.#listeners.delete(listener); };
	#tell(event = {}) { for (const x of this.#listeners) x(event); }
	#set(state, message) { this.message = message; if (state !== this.state) { this.state = state; this.#tell(); } }

	async open() {
		const range = IDBKeyRange.bound(`${this.scope}|`, `${this.scope}|\uffff`);
		for (const name of ["drafts", "shown"]) {
			const [keys, values] = [await ask(name, "readonly", x => x.getAllKeys(range)) ?? [], await ask(name, "readonly", x => x.getAll(range)) ?? []];
			keys.forEach((x, i) => this[name].set(x.slice(this.scope.length + 1), values[i]));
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

	async #readPlace(path) {
		if (this.place) try { const text = await this.place.read(path); this.#known.set(path, text); return text; } catch (error) { if (error.is_refused) throw error; this.#set("away"); }
		const text = await this.readKept(path);
		this.#known.set(path, text);
		return text;
	}

	/** The text of a file, as it is with what waits here. */
	async read(path) {
		const draft = this.drafts.get(path);
		return draft ? draft.text : this.#readPlace(path);
	}

	/** Takes a new text for a file. Nothing, if it should be removed. */
	async write(path, text) {
		const draft = this.drafts.get(path);
		if (!draft && !this.#known.has(path)) await this.#readPlace(path);
		const base = draft ? draft.base : this.#known.get(path);
		if (text === base && !this.conflicts.has(path)) await this.#keep(path);
		else await this.#keep(path, { text, base });
		await this.send();
		await this.#show(path, text);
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
	send() { return this.#work = this.#work.then(() => this.#send()).catch(error => { this.#set("refused", error.message); }); }
	async #send() {
		if (!this.place) return this.#set(this.drafts.size ? "kept" : "saved");
		for (const [path, draft] of [...this.drafts]) {
			if (this.conflicts.has(path)) continue;
			this.#set("saving");
			let result;
			const is_sent = this.#sent.has(path) ? { text: this.#sent.get(path) } : undefined;
			try {
				result = draft.blob ? { path: await this.place.add(path, draft.blob) } : draft.text === undefined ? await this.place.remove(path, draft.base) : (this.#sent.set(path, draft.text), await this.place.write(path, draft.text, draft.base));
			}
			catch (error) {
				if (error.is_refused) is_sent ? this.#sent.set(path, is_sent.text) : this.#sent.delete(path); // it wasn't taken
				if (error.is_refused || error.name === "NotAllowedError") { this.#set(error.is_locked ? "locked" : "refused", error.message); return; }
				return this.#set("away");
			}
			if (!("theirs" in result)) {
				this.#sent.delete(path);
				this.#known.set(path, draft.text);
				const now = this.drafts.get(path);
				await this.#keep(path, now === draft ? undefined : { ...now, base: draft.text }); // it was written on in the meantime
				if (now !== draft) return this.#send();
				this.#tell({ sent: path });
				continue;
			}
			this.#sent.delete(path);
			if (is_sent && result.theirs === is_sent.text) { await this.#keep(path, { ...draft, base: result.theirs }); return this.#send(); }
			await this.#meet(path, result.theirs);
		}
		this.#set(this.conflicts.size ? "conflict" : "saved");
	}

	// The file is another one than the one that was changed here
	async #meet(path, theirs) {
		const draft = this.drafts.get(path);
		this.#known.set(path, theirs);
		if (draft.text === theirs) { await this.#keep(path); this.#tell({ sent: path }); return; }
		const joined = draft.text === undefined || theirs === undefined || draft.base === undefined ? undefined : joinChanges(draft.base, draft.text, theirs);
		if (joined === undefined) { this.conflicts.set(path, { theirs }); this.#tell({ conflict: path }); return; }
		await this.#keep(path, { text: joined, base: theirs });
		this.#tell({ joined: path, text: joined });
		return this.#send();
	}

	/** What is written here and what is in the file can't be joined. */
	async oppose(path, text, base, theirs) {
		await this.#keep(path, { text, base });
		this.conflicts.set(path, { theirs });
		this.#set("conflict");
		this.#tell({ conflict: path });
	}

	/** Decides a conflict: with the text that should stay. */
	async settle(path, text) {
		const { theirs } = this.conflicts.get(path);
		this.conflicts.delete(path);
		await this.#keep(path, text === theirs ? undefined : { text, base: theirs });
		this.#tell({ joined: path, text });
		await this.send();
	}

	/** Looks whether a file was changed at its place. */
	async look(path) {
		if (!this.place) return;
		let now;
		const before = this.#known.get(path);
		try { now = await this.place.read(path); } catch { return; }
		if (now === before) { if (this.drafts.size) this.send(); return; }
		if (this.drafts.has(path)) { this.conflicts.delete(path); return this.send(); }
		this.#known.set(path, now);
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
		this.#known.clear();
		this.#set("saved");
	}
}
