/*
	The files that the editor can read and write: the texts and the code of one folder, and nothing outside of it. With --files it is every text
	file, except what git ignores and what usually has secrets.
*/

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { isSecretFile } from "./secrets.js";
import { versionOf } from "./write.js";

const TEXT = /\.(?:md|markdown)$/i, CODE = /\.[mc]?[jt]sx?$/, PICTURE = /\.(?:png|jpe?g|gif|webp|avif|svg|mp4|webm)$/i;

const problem = (status, message, more) => Object.assign(new Error(message), { status, ...more });

const LARGEST = 2e6;
const isBinary = bytes => bytes.subarray(0, 8000).includes(0);

// Finds mistakes with exact places, and is there with Lilact
let esbuild;
function loadESBuild() {
	if (esbuild === undefined) try { esbuild = createRequire(createRequire(import.meta.url).resolve("lilact"))("esbuild"); } catch { esbuild = null; }
	return esbuild;
}

/**
 * @param {string} root
 * @param {object} [options]
 * @param {boolean} [options.is_whole] - Whether all of the text files can be changed, and not only the ones of the documentation.
 * @param {string} [options.theme] - The folder of the own templates.
 * @param {boolean} [options.has_app] - Whether the page of the project itself can be shown.
 * @param {string} [options.originals] - The folder of the original ones.
 * @returns {object} The functions that a page can call through the server.
 */
export function openFiles(root, { is_whole = false, has_app = false, theme, originals } = {}) {
	root = fs.realpathSync(root);

	const isHidden = x => x.toLowerCase() === "node_modules" || (is_whole ? x.toLowerCase() === ".git" : x.startsWith("."));

	// The place of a file on the disk. Links in the folder can't lead out of it, or to what is closed.
	function placeOf(name, kinds) {
		if (typeof name !== "string" || !name || name.length > 500 || /[\0\\:*?"<>|\p{Cc}\p{Cf}]/u.test(name) || /[. ](?:\/|$)|~\d/.test(name.replace(/(^|\/)\.{1,2}(?=\/|$)/g, "$1x")) || path.posix.isAbsolute(name)) throw problem(400, "This name can't be used.");
		const parts = name.split("/");
		if (parts.some(x => !x || x === "." || x === ".." || isHidden(x))) throw problem(403, `${name} can't be changed from here.`);
		if (is_whole ? isSecretFile(name) : !kinds.some(x => x.test(name))) throw problem(403, is_whole ? `${name} can have secrets, so it can't be opened here.` : `${name} isn't a file of the documentation.`);
		let folder = root;
		for (const x of parts.slice(0, -1)) {
			folder = path.join(folder, x);
			if (!fs.existsSync(folder)) break;
			if (!isInside(fs.realpathSync(folder))) throw problem(403, `${name} is outside of the project.`);
		}
		const file = path.join(root, ...parts);
		if (fs.existsSync(file)) {
			const real = fs.realpathSync(file), own = path.relative(root, real).split(path.sep);
			if (!isInside(real)) throw problem(403, `${name} is outside of the project.`);
			if (own.some(isHidden) || isSecretFile(own.join("/"))) throw problem(403, `${name} leads to a file that can't be opened here.`);
		}
		return file;
	}
	const isInside = file => file === root || file.startsWith(root + path.sep);
	function readText(file) {
		if (!fs.existsSync(file)) return;
		const { size } = fs.statSync(file);
		if (is_whole && size > LARGEST) throw problem(403, "This file is too large to be edited here.");
		const bytes = fs.readFileSync(file);
		if (is_whole && isBinary(bytes)) throw problem(403, "This isn't a text.");
		return bytes.toString("utf8");
	}
	// The other files of the project are only for who has the token
	const isOfDocs = name => (TEXT.test(name) || CODE.test(name)) && !name.split("/").some(x => x.startsWith("."));
	function mayChange(name) {
		if (!is_whole || isOfDocs(name)) return;
		let is_ignored = false;
		try { execFileSync("git", ["check-ignore", "-q", "--", name], { cwd: root, stdio: "ignore" }); is_ignored = true; } catch { /* it isn't, or there is no git */ }
		if (is_ignored) throw problem(403, `${name} is ignored by git, so it can't be opened here.`);
	}

	function listed() {
		try { return execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1e8 }).split("\0").filter(Boolean); }
		catch { /* there is no git */ }
		return fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter(x => x.isFile()).map(x => path.relative(root, path.join(x.parentPath, x.name)).split(path.sep).join("/")).filter(x => !/(?:^|\/)(?:node_modules|dist|build|coverage|\.[^/]+)\//.test(x)).slice(0, 20000);
	}

	// Fails if the file isn't as the page knows it
	function check(file, version) {
		const text = readText(file), now = text === undefined ? undefined : versionOf(text);
		if (now !== (version ?? undefined)) throw problem(409, "The file was changed in the meantime.", { text: text ?? null });
		return text;
	}

	return {
		/** A name for the folder. The changes that wait in a browser are kept by it. */
		id: versionOf(root),
		is_whole,
		has_app,

		/** Whether something can only be read with the token. */
		isPrivate: (action, name) => ["list", "check", "app"].includes(action) || is_whole && action === "read" && !(typeof name === "string" && isOfDocs(name)),

		read({ path: name }) { const file = placeOf(name, [TEXT, CODE]); mayChange(name); return { text: readText(file) ?? null }; },

		/** Where the page of the project itself is. Whoever starts the server sets `app_place`. */
		app() {
			if (!this.app_place) throw problem(404, "There is no page of the project.");
			return this.app_place;
		},

		/** All the files that can be opened, and the original templates. */
		list() {
			if (!is_whole) throw problem(403, "Start it with --files to change all the files.");
			const files = listed().filter(x => {
				if (PICTURE.test(x) && !/\.svg$/i.test(x) || /\.(?:woff2?|ttf|otf|eot|zip|gz|tgz|pdf|ico|mp3|wasm|jar|so|dll|exe|node)$/i.test(x)) return false;
				try { const about = fs.statSync(placeOf(x)); return about.isFile() && about.size <= LARGEST; } catch { return false; }
			});
			const folder = theme && path.relative(root, theme).split(path.sep).join("/");
			const templates = folder && !folder.startsWith("..") && originals ? { folder, files: Object.fromEntries(fs.readdirSync(originals).filter(x => x.endsWith(".jsx")).map(x => [x, fs.readFileSync(path.join(originals, x), "utf8")])) } : undefined;
			return { files: files.sort(), templates };
		},

		/** The mistakes of a code, that make it impossible to run. */
		async check({ path: name, text }) {
			const loader = { css: "css", json: "json", jsx: "jsx", tsx: "tsx", ts: "ts", mts: "ts", cts: "ts", js: "jsx", mjs: "jsx", cjs: "jsx" }[String(name).split(".").at(-1).toLowerCase()];
			if (typeof text !== "string" || !loader || /(?:^|\/)(?:[tj]sconfig[^/]*|\.[^/]*|[^/]*\.code-workspace)$/.test(name) && loader === "json") return { problems: [] };
			const { transform } = loadESBuild() ?? {};
			if (!transform) return { problems: [] };
			const { errors } = await transform(text, { loader, jsx: "preserve", logLevel: "silent" }).then(() => ({ errors: [] }), x => x);
			return { problems: (errors ?? []).slice(0, 5).map(x => ({ message: x.text, line: x.location ? x.location.line - 1 : undefined, column: x.location?.column })) };
		},

		write({ path: name, text, version }) {
			const file = placeOf(name, [TEXT, CODE]);
			if (typeof text !== "string") throw problem(400, "There is no text.");
			mayChange(name);
			if (check(file, version) === undefined && !is_whole && !TEXT.test(name)) throw problem(403, "Only Markdown files can be made from here.");
			fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.writeFileSync(file, text);
			return {};
		},

		remove({ path: name, version }) {
			const file = placeOf(name, [TEXT]);
			mayChange(name);
			check(file, version);
			fs.rmSync(file, { force: true });
			return {};
		},

		rename({ path: name, to, version }) {
			const file = placeOf(name, [TEXT]), target = placeOf(to, [TEXT]);
			mayChange(name);
			mayChange(to);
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

		// Where a name is used. What git ignores isn't looked at, as it can have secrets.
		find({ name }) {
			if (typeof name !== "string" || !/^[\w$]{2,80}$/.test(name)) throw problem(400, "This isn't a name.");
			const word = new RegExp(`(?<![\\w$])${name.replace(/\$/g, "\\$")}(?![\\w$])`), found = [];
			for (const x of listed()) {
				let file;
				try { file = placeOf(x, [TEXT, CODE]); } catch { continue; }
				if (!fs.existsSync(file) || fs.statSync(file).size > 300000) continue;
				let count = 0;
				for (const [i, text] of fs.readFileSync(file, "utf8").split(/\r?\n/).entries()) if (word.test(text) && text.length < 1000 && count++ < 5) found.push({ path: x, line: i + 1, text: text.slice(0, 240) });
				if (found.length > 200) break;
			}
			const is_test = x => /(?:^|[/.])(?:tests?|specs?|stories|examples?|demos?)(?:[/.]|$)/i.test(x.path);
			return { found: found.sort((a, b) => Number(is_test(b)) - Number(is_test(a))).slice(0, 60) };
		},

		/** The place of a picture of the project, for showing it before the site has it. */
		picture(name) { try { const file = placeOf(name, [PICTURE]); return fs.existsSync(file) ? file : undefined; } catch { /* it isn't one */ } },
	};
}
