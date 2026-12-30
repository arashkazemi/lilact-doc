/*
	The files that the editor can read and write: the texts and the code of one folder, and nothing outside of it.
*/

import fs from "node:fs";
import path from "node:path";
import { versionOf } from "./write.js";

const TEXT = /\.(?:md|markdown)$/i, CODE = /\.[mc]?[jt]sx?$/, PICTURE = /\.(?:png|jpe?g|gif|webp|avif|svg|mp4|webm)$/i;

const problem = (status, message, more) => Object.assign(new Error(message), { status, ...more });

/**
 * @param {string} root
 * @returns {object} The functions that a page can call through the server.
 */
export function openFiles(root) {
	root = fs.realpathSync(root);

	// The place of a file on the disk. Links in the folder can't lead out of it.
	function placeOf(name, kinds) {
		if (typeof name !== "string" || !name || name.length > 500 || /[\0\\:*?"<>|]/.test(name) || path.posix.isAbsolute(name)) throw problem(400, "This name can't be used.");
		const parts = name.split("/");
		if (parts.some(x => !x || x.startsWith(".") || x === "node_modules")) throw problem(403, `${name} can't be changed from here.`);
		if (!kinds.some(x => x.test(name))) throw problem(403, `${name} isn't a file of the documentation.`);
		let folder = root;
		for (const x of parts.slice(0, -1)) {
			folder = path.join(folder, x);
			if (!fs.existsSync(folder)) break;
			if (!isInside(fs.realpathSync(folder))) throw problem(403, `${name} is outside of the project.`);
		}
		const file = path.join(root, ...parts);
		if (fs.existsSync(file) && !isInside(fs.realpathSync(file))) throw problem(403, `${name} is outside of the project.`);
		return file;
	}
	const isInside = file => file === root || file.startsWith(root + path.sep);
	const readText = file => fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;

	// Fails if the file isn't as the page knows it
	function check(file, version) {
		const text = readText(file), now = text === undefined ? undefined : versionOf(text);
		if (now !== (version ?? undefined)) throw problem(409, "The file was changed in the meantime.", { text: text ?? null });
		return text;
	}

	return {
		read({ path: name }) { return { text: readText(placeOf(name, [TEXT, CODE])) ?? null }; },

		write({ path: name, text, version }) {
			const file = placeOf(name, [TEXT, CODE]);
			if (typeof text !== "string") throw problem(400, "There is no text.");
			if (check(file, version) === undefined && !TEXT.test(name)) throw problem(403, "Only Markdown files can be made from here.");
			fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.writeFileSync(file, text);
			return {};
		},

		remove({ path: name, version }) {
			const file = placeOf(name, [TEXT]);
			check(file, version);
			fs.rmSync(file, { force: true });
			return {};
		},

		rename({ path: name, to, version }) {
			const file = placeOf(name, [TEXT]), target = placeOf(to, [TEXT]);
			check(file, version);
			if (fs.existsSync(target)) throw problem(409, `There is already a file with the name ${to}.`);
			fs.mkdirSync(path.dirname(target), { recursive: true });
			fs.renameSync(file, target);
			return {};
		},

		// A picture never takes the place of another one
		add({ path: name, content }) {
			const folder = path.posix.dirname(name), extension = path.posix.extname(name), stem = path.posix.basename(name, extension);
			const bytes = Buffer.from(content ?? "", "base64");
			for (let i = 1; ; i++) {
				const next = path.posix.join(folder, `${stem}${i > 1 ? `-${i}` : ""}${extension}`);
				const file = placeOf(next, [PICTURE]);
				if (fs.existsSync(file)) { if (fs.readFileSync(file).equals(bytes)) return { path: next }; continue; }
				fs.mkdirSync(path.dirname(file), { recursive: true });
				fs.writeFileSync(file, bytes);
				return { path: next };
			}
		},

		/** The place of a picture of the project, for showing it before the site has it. */
		picture(name) { try { const file = placeOf(name, [PICTURE]); return fs.existsSync(file) ? file : undefined; } catch { /* it isn't one */ } },
	};
}
