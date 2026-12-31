import assert from "node:assert/strict";
import test from "node:test";
import { ask, Files } from "../src/edit/files.js";

const later = ms => new Promise(resolve => setTimeout(resolve, ms));
const refusal = message => Object.assign(new Error(message), { is_refused: true });

// The files behind a server that needs some time. `fail` can lose the question or the answer, or refuse it.
function placeOf(files, { ms = 5, fail = () => {} } = {}) {
	const log = [];
	const change = async (action, path, text, base) => {
		await later(ms);
		log.push(`${action} ${path}`);
		const problem = fail(action, path);
		if (problem === "lost") throw new TypeError("Failed to fetch");
		if (problem) throw refusal(problem);
		if (files[path] !== base) return { theirs: files[path] };
		if (text === undefined) delete files[path]; else files[path] = text;
		await later(ms);
		if (fail("answer", path) === "lost") throw new TypeError("Failed to fetch");
		return {};
	};
	return { kind: "server", log, read: async path => { await later(1); return files[path]; }, write: (path, text, base) => change("write", path, text, base), remove: (path, base) => change("remove", path, undefined, base) };
}
const make = (files, options) => { const place = placeOf(files, options); return { files: new Files({ scope: "a", place, readKept: async () => undefined }), place }; };

test("what is taken back while it is being saved", async () => {
	for (const ms of [2, 7, 12]) for (const path of ["a.js", "a.md"]) {
		const disk = { [path]: "One" }, { files, place } = make(disk);
		const first = files.write(path, "One x");
		await later(ms);
		await Promise.all([first, files.write(path, "One")]);
		assert.deepEqual([disk, files.state, files.drafts.size], [{ [path]: "One" }, "saved", 0]);
		assert.ok(!place.log.some(x => x.startsWith("remove")));
	}
});

test("a refused file stops nothing else, and a file is only removed on purpose", async () => {
	const disk = { "a.js": "A", "b.js": "B", "c.md": "C" }, { files } = make(disk, { fail: (action, path) => path === "a.js" && action !== "answer" ? "No." : undefined });
	await files.write("a.js", "A2");
	assert.deepEqual([files.state, files.message, [...files.refused]], ["refused", "No.", [["a.js", "No."]]]);
	await files.write("b.js", "B2");
	assert.deepEqual([disk, files.state], [{ "a.js": "A", "b.js": "B2", "c.md": "C" }, "refused"]);
	await assert.rejects(files.write("c.md", undefined));
	await files.remove("c.md");
	assert.ok(!("c.md" in disk));
	await files.write("a.js", "A");
	assert.deepEqual([files.state, files.drafts.size], ["saved", 0]);
});

test("whatever happens on the way, the files have the last text", async () => {
	let seed = 5;
	const random = n => (seed = seed * 48271 % 2147483647) % n;
	for (let i = 0; i < 150; i++) {
		let is_bad = true;
		const disk = { "a.js": "0", "b.md": "0" }, { files, place } = make(disk, { ms: 1, fail: () => is_bad && random(4) === 0 ? "lost" : undefined });
		const wanted = { ...disk }, work = [];
		await files.read("a.js"); await files.read("b.md");
		for (let step = 0; step < 12; step++) {
			const path = ["a.js", "b.md"][random(2)];
			if (path === "b.md" && random(6) === 0) { delete wanted[path]; work.push(files.remove(path)); }
			else work.push(files.write(path, wanted[path] = String(random(3)))); // often the one that it was before
			if (random(2)) await later(random(5));
		}
		await Promise.all(work);
		is_bad = false;
		await files.send();
		assert.deepEqual([disk, files.state, files.drafts.size], [wanted, "saved", 0], `${i}: ${place.log.join()}`);
	}
});

// As much of the database of a browser as is needed here
function makeDatabase() {
	const stores = new Map, answer = result => { const request = { result }; queueMicrotask(() => request.onsuccess()); return request; };
	const store = name => {
		const all = stores.get(name) ?? stores.set(name, new Map).get(name), within = ({ from, to }) => [...all].filter(([x]) => x >= from && x <= to);
		return { get: x => answer(all.get(x)), put: (value, key) => { all.set(key, structuredClone(value)); return answer(); }, delete: key => { all.delete(key); return answer(); }, getAllKeys: x => answer(within(x).map(y => y[0])), getAll: x => answer(within(x).map(y => structuredClone(y[1]))) };
	};
	return { transaction: () => ({ objectStore: store }) };
}

test("lost answers, a page that is opened again and other changes of the file", async () => {
	let seed = 11;
	const random = n => (seed = seed * 48271 % 2147483647) % n, before = ask.opened;
	globalThis.IDBKeyRange = { bound: (from, to) => ({ from, to }) };
	for (let i = 0; i < 400; i++) {
		ask.opened = Promise.resolve(makeDatabase());
		let is_bad = true, files, page, place, count = 0, arriving = Promise.resolve(); // they arrive in their order
		const disk = { "a.js": "mine\n\n\nmiddle\n\n\nother" }, log = [];
		const lose = () => { if (is_bad && random(5) === 0) throw new TypeError("Failed to fetch"); };
		const makePlace = () => ({
			kind: "server",
			async read(path) { await later(random(4)); lose(); const text = disk[path]; await later(random(6)); lose(); return text; },
			async write(path, text, base) { await (arriving = arriving.then(() => later(random(4)))); lose(); if (disk[path] !== base) return { theirs: disk[path] }; disk[path] = text; log.push(`saved ${text.split("\n")[0]}`); await later(random(6)); lose(); return {}; },
		});
		const open = async () => { // like the page: a text, and what is told about it
			const now = makePlace(), last = place = {}; // an older page gets no answers, but what it sent still arrives
			const answers = action => async (...x) => { const result = await action(...x).then(y => () => y, error => () => { throw error; }); if (place !== last) await new Promise(() => {}); return result(); };
			Object.assign(last, now, { read: answers(now.read), write: answers(now.write) });
			files = new Files({ scope: "a", place, readKept: async () => disk["a.js"] });
			page = undefined;
			const own = files;
			files.subscribe(({ joined, text }) => { if (joined && page && own === files) page.text = page.code = text; });
			await files.open();
			const code = await files.read("a.js");
			page = { code, text: code };
		};
		const type = change => { const from = page.code; page.text = page.code = page.text.replace(/^.*/, change); log.push(`typed ${page.text.split("\n")[0]}`); return files.write("a.js", page.text, from); };
		await open();
		let mine = "mine", other = "other";
		for (let step = 0; step < 14; step++) {
			const what = random(10);
			if (what < 5) void type(mine = random(3) ? `mine ${count++}` : "mine");
			else if (what === 5) { disk["a.js"] = disk["a.js"].replace(/.*$/, other = `other ${count++}`); log.push(other); }
			else if (what === 6) { log.push("opened again"); await open(); }
			else if (what === 7) { log.push("looks"); void files.look("a.js"); }
			else await later(random(12));
		}
		is_bad = false;
		await files.send(); await files.look("a.js"); await files.send();
		assert.deepEqual([disk["a.js"], files.state, files.drafts.size], [`${mine}\n\n\nmiddle\n\n\n${other}`, "saved", 0], `${i}: ${log.join(", ")}`);
		assert.equal(page.text, disk["a.js"], `${i}: ${log.join(", ")}`);
	}
	ask.opened = before;
});
