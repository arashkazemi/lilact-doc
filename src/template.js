/*
	Begins a project from a template: one of lilact-doc, a repository, a package of npm, or a folder of this computer. The sites of the
	repositories give an archive of them, that is read here, so neither git nor another tool is needed. A template comes from somebody else. So
	nothing of it runs here, nothing is written outside of the folder, and a file that is already there stays.
*/

import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { isSecretFile } from "./secrets.js";

const MOST_FILES = 5000, LARGEST_ARCHIVE = 50e6, LARGEST = 200e6, TIME = 60000;
const problem = (message, status = 400) => Object.assign(new Error(message), { status });

const DOCS = fileURLToPath(new URL("../templates/docs", import.meta.url));
/** The ones that come with lilact-doc. */
const OWN = {
	app: { title: "App", find: () => path.join(path.dirname(createRequire(import.meta.url).resolve("create-lilact/package.json")), "template") },
	docs: { title: "Only documentation", find: () => DOCS },
};

// What a new folder usually has. A README that has only a title and a line is made by the site of the repository.
const USUAL = /^(?:\.git|\.gitignore|\.gitattributes|\.DS_Store|Thumbs\.db|desktop\.ini|\.idea|\.vscode|licen[sc]e(?:\.\w+)?)$/i;
const isShort = file => { try { return fs.statSync(file).size < 2000 && /^\s*(?:#[^\n]*(?:\n+[^\n#][^\n]*)?)?\s*$/.test(fs.readFileSync(file, "utf8").replace(/\r/g, "")); } catch { return false; } };

/** Whether a folder has nothing yet, so that a project can begin in it. */
export const isNewProject = root => fs.readdirSync(root).every(x => USUAL.test(x) || /^readme(?:\.md)?$/i.test(x) && isShort(path.join(root, x)));

const safe = x => x.split("/").map(encodeURIComponent).join("/");
const HOSTS = {
	"github.com": {
		inner: /^tree\/([^/]+)(?:\/(.+))?$/,
		archive: ({ name, ref = "HEAD" }) => `https://codeload.github.com/${safe(name)}/tar.gz/${safe(ref)}`,
	},
	"gitlab.com": {
		inner: /^-\/tree\/([^/]+)(?:\/(.+))?$/,
		archive: ({ name, ref }) => `https://gitlab.com/api/v4/projects/${encodeURIComponent(name)}/repository/archive.tar.gz${ref ? `?sha=${encodeURIComponent(ref)}` : ""}`,
	},
	"codeberg.org": {
		inner: /^src\/(?:branch|tag|commit)\/([^/]+)(?:\/(.+))?$/,
		archive: async ({ name, ref }, ask) => `https://codeberg.org/api/v1/repos/${safe(name)}/archive/${encodeURIComponent(ref ?? JSON.parse(await ask(`https://codeberg.org/api/v1/repos/${safe(name)}`)).default_branch)}.tar.gz`,
	},
};
const HELP = "Use owner/repo, an address of GitHub, GitLab or Codeberg, npm:name, or a folder that begins with ./ or /.";

/** Reads what is written in the field: where a template is, and how it is called. */
export function parseSource(text) {
	text = String(text ?? "").trim();
	if (!text) throw problem(`The template is missing. ${HELP}`);
	if (Object.hasOwn(OWN, text)) return { kind: "own", name: text, label: OWN[text].title };
	if (/^(?:\.{1,2}(?:[\\/]|$)|\/|~(?:[\\/]|$)|[a-z]:[\\/]|\\\\)/i.test(text)) return { kind: "folder", name: text, label: text };

	const [, of_npm, version] = text.match(/^npm:((?:@[a-z0-9~-][\w.~-]*\/)?[a-z0-9~-][\w.~-]*)(?:@([\w.+~^-]+))?$/i) ?? [];
	if (of_npm) return { kind: "npm", name: of_npm, ref: version, label: `npm:${of_npm}${version ? `@${version}` : ""}` };

	const address = text.replace(/^git@([\w.-]+):/, "https://$1/").replace(/^(?:git\+)?(?:https?|ssh|git):\/\/(?:git@)?(?:www\.)?/, "https://").replace(/^github:/, "");
	const is_short = !address.startsWith("https://") && !/^(?:github\.com|gitlab\.com|codeberg\.org)\//.test(address);
	let url;
	try { url = new URL(is_short ? `https://github.com/${address}` : address.startsWith("https://") ? address : `https://${address}`); } catch { throw problem(`This isn't the place of a template. ${HELP}`); }
	const host = HOSTS[url.hostname];
	if (!host || url.port || url.username) throw problem(`Templates can't be taken from ${url.host}. ${HELP}`);

	let parts, ref, folder;
	try { parts = decodeURIComponent(url.pathname).split("/").filter(Boolean); ref = decodeURIComponent(url.hash.slice(1)) || undefined; } catch { parts = []; }
	const count = url.hostname === "gitlab.com" ? (x => x < 0 ? parts.length : x)(parts.indexOf("-")) : 2;
	const name = parts.slice(0, count).join("/").replace(/\.git$/, ""), rest = parts.slice(count).join("/");
	if (rest) {
		const inner = is_short ? [, undefined, rest] : rest.match(host.inner);
		if (!inner) throw problem("This address is of something else in the repository. Use the one of the repository, or of a folder in it.");
		ref ??= inner[1];
		folder = inner[2];
	}
	const isPlain = x => x.split("/").every(y => /^[\w.@+ -]+$/.test(y) && !/^\.+$/.test(y));
	if (name.split("/").length < 2 || !isPlain(name) || [ref, folder].some(x => x && !isPlain(x))) throw problem(`This isn't the place of a template. ${HELP}`);
	return { kind: "repository", host: url.hostname, name, ref, folder, label: `${url.hostname}/${name}${folder ? `/${folder}` : ""}${ref ? ` (${ref})` : ""}` };
}

// Takes something from the network, but not more than it should be
async function load(address, { fetch, most = 5e6, missing }) {
	const site = new URL(address).hostname;
	let response;
	const parts = [];
	try {
		response = await fetch(address, { signal: AbortSignal.timeout(TIME), headers: { "User-Agent": "lilact-doc" } });
		if (response.ok) {
			let size = 0;
			for await (const x of response.body) { if ((size += x.length) > most) throw problem("This template is too large."); parts.push(x); }
		}
	}
	catch (error) {
		if (error.status) throw error;
		throw problem(error.name === "TimeoutError" ? `${site} takes too long to answer.` : `${site} can't be reached${error.cause?.code ? ` (${error.cause.code})` : ""}.`, 502);
	}
	if ([401, 403, 404].includes(response.status)) throw problem(missing, 404);
	if (response.status === 429) throw problem(`${site} doesn't accept more requests now. Try it again in some minutes.`, 502);
	if (!response.ok) throw problem(`${site} has answered with an error (${response.status}).`, 502);
	return Buffer.concat(parts);
}

async function loadRepository(source, { fetch }) {
	const missing = `There is no public repository at ${source.host}/${source.name}${source.ref ? `, or nothing in it with the name ${source.ref}` : ""}.`;
	const address = await HOSTS[source.host].archive(source, async x => (await load(x, { fetch, missing })).toString("utf8"));
	return readArchive(await load(address, { fetch, missing, most: LARGEST_ARCHIVE }));
}

async function loadPackage({ name, ref }, { fetch }) {
	const registry = "https://registry.npmjs.org/", missing = `There is no package with the name ${name}${ref ? ` and the version ${ref}` : ""} on npm.`;
	const { dist } = JSON.parse(await load(`${registry}${name.replace("/", "%2f")}/${encodeURIComponent(ref ?? "latest")}`, { fetch, missing }));
	if (!dist?.tarball?.startsWith(registry)) throw problem("This package has no archive on npm.");
	const bytes = await load(dist.tarball, { fetch, missing, most: LARGEST_ARCHIVE });
	const [, sum] = String(dist.integrity).match(/sha512-(\S+)/) ?? [];
	if (sum && crypto.createHash("sha512").update(bytes).digest("base64") !== sum) throw problem("The archive isn't the one that npm tells. Try it again.", 502);
	return readArchive(bytes);
}

/** Reads a .tar.gz: the path of each file with `{ bytes, is_executable }`, or with `{ is_link }`. All of them are in one folder, that is left out. */
export function readArchive(bytes) {
	let data;
	try { data = gunzipSync(bytes, { maxOutputLength: LARGEST }); }
	catch (error) { throw problem(error.code === "ERR_BUFFER_TOO_LARGE" ? "This template is too large." : "The archive is broken. Try it again."); }

	const files = new Map, text = (at, length) => data.toString("utf8", at, at + length).replace(/\0[^]*/, "");
	let long_name, extra = {};
	for (let at = 0; at + 512 <= data.length && data[at]; ) {
		let sum = 256;
		for (let i = 0; i < 512; i++) if (i < 148 || i > 155) sum += data[at + i];
		if (sum !== parseInt(text(at + 148, 8).trim(), 8)) throw problem("The archive is broken. Try it again.");

		const kind = String.fromCharCode(data[at + 156] || 48), prefix = text(at + 257, 5) === "ustar" && data[at + 262] === 0 ? text(at + 345, 155) : "";
		const size = extra.size !== undefined ? Number(extra.size) : parseInt(text(at + 124, 12).trim() || "0", 8), begin = at + 512, end = begin + size;
		if (!(size >= 0) || end > data.length) throw problem("The archive is broken. Try it again.");
		const mode = parseInt(text(at + 100, 8).trim() || "0", 8), name = extra.path ?? long_name ?? (prefix ? `${prefix}/` : "") + text(at, 100);
		at = begin + Math.ceil(size / 512) * 512;

		if (kind === "L") { long_name = text(begin, size); continue; }
		if (kind === "x") { extra = readExtra(data.subarray(begin, end)); continue; }
		if (kind === "g" || kind === "K") continue;
		[long_name, extra] = [undefined, {}];
		const inner = name.replace(/^(?:\.\/)?[^/]+\//, "");
		if (kind === "5" || !inner || inner === name) continue;
		files.set(inner, kind === "0" || kind === "7" ? { bytes: data.subarray(begin, end), is_executable: Boolean(mode & 0o111) } : { is_link: true });
		if (files.size > MOST_FILES) throw problem("This template has too many files.");
	}
	return files;
}
function readExtra(data) { // lines like "27 path=a/long/name\n", with their length in bytes
	const result = {};
	for (let at = 0; at < data.length; ) {
		const space = data.indexOf(32, at), length = Number(data.toString("utf8", at, space));
		if (!(length > 0)) break;
		const [, name, value] = data.toString("utf8", space + 1, at + length - 1).match(/^([^=]*)=([^]*)$/) ?? [];
		if (name) result[name] = value;
		at += length;
	}
	return result;
}

function readFolder(folder) {
	const files = new Map;
	let size = 0;
	const visit = (place, before) => {
		for (const x of fs.readdirSync(place, { withFileTypes: true })) {
			const name = before + x.name, file = path.join(place, x.name);
			if (/^(?:node_modules|\.git)$/i.test(x.name)) continue;
			if (x.isDirectory()) visit(file, `${name}/`);
			else if (x.isSymbolicLink()) files.set(name, { is_link: true });
			else if (x.isFile()) {
				const about = fs.statSync(file);
				if ((size += about.size) > LARGEST) throw problem("This folder is too large for a template.");
				files.set(name, { bytes: isSecretFile(name) ? Buffer.alloc(0) : fs.readFileSync(file), is_executable: Boolean(about.mode & 0o111) });
			}
			if (files.size > MOST_FILES) throw problem("This folder has too many files for a template.");
		}
	};
	visit(folder, "");
	return files;
}
function openFolder(name, root) {
	const folder = path.resolve(root, name.replace(/^~(?=[\\/]|$)/, () => os.homedir()));
	if (!fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw problem(`There is no folder at ${folder}.`);
	const real = fs.realpathSync(folder), own = fs.realpathSync(root), home = fs.realpathSync(os.homedir());
	if (real === own || `${own}${path.sep}`.startsWith(`${real}${path.sep}`)) throw problem("The new project is in this folder, so it can't be its template.");
	if (`${home}${path.sep}`.startsWith(`${real}${path.sep}`) || path.relative(home, real).split(path.sep).some(x => x !== ".." && x.startsWith("."))) throw problem("This folder can have private files, so it isn't used as a template.");
	return readFolder(real);
}

const isSafe = name => name.length < 400 && !/[\0\\:*?"<>|\p{Cc}\p{Cf}]/u.test(name) && name.split("/").every(x => x && x !== "." && x !== ".." && !/[. ]$/.test(x) && !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(x));

/**
 * Reads a template, without writing anything.
 *
 * @param {string} text - What is written in the field.
 * @param {object} options
 * @param {string} options.root - Where the project will be. A folder can be relative to it.
 * @param {Function} [options.fetch]
 * @returns {Promise<object>} `files` has the path and the content of each file, and `left` what isn't taken, with the reason.
 */
export async function readTemplate(text, { root, fetch = globalThis.fetch }) {
	const source = parseSource(text), { kind, name } = source;
	let all = kind === "own" ? readFolder(OWN[name].find()) : kind === "folder" ? openFolder(name, root) : kind === "npm" ? await loadPackage(source, { fetch }) : await loadRepository(source, { fetch });

	// The packages that are made for `npm create` have it in a folder
	const inner = source.folder ?? (kind === "npm" && /(?:^|\/)create-/.test(name) ? ["template", "templates/default"].find(x => [...all.keys()].some(y => y.startsWith(`${x}/`))) : undefined);
	if (inner) all = new Map([...all].filter(([x]) => x.startsWith(`${inner}/`)).map(([x, y]) => [x.slice(inner.length + 1), y]));
	if (!all.size) throw problem(source.folder ? `There is no folder ${source.folder} in this repository.` : "There is nothing in this template.");

	// npm leaves out a .gitignore and changes a package.json, so they have a _ in the templates that are packages
	const has_signs = all.has("_package.json") || kind === "own", files = new Map, left = [], known = new Set;
	for (const [original, { bytes, is_link, is_executable }] of all) {
		const path = has_signs ? original.replace(/(^|\/)_(?=\.|package\.json$)/, "$1") : original;
		if (!isSafe(path)) throw problem(`This template has a file with the name ${JSON.stringify(path)}, that can't be written. So nothing of it is used.`);
		if (/(?:^|\/)(?:node_modules|\.git)(?:\/|$)/i.test(path)) continue;
		if (is_link) left.push({ path, reason: "a link" });
		else if (isSecretFile(path)) left.push({ path, reason: "can have secrets or change how the packages are installed" });
		else if (known.has(path.toLowerCase())) left.push({ path, reason: "its name is only different in its capital letters" });
		else { known.add(path.toLowerCase()); files.set(path, { bytes, is_executable }); }
	}

	let pkg = {};
	try { pkg = JSON.parse(files.get("package.json").bytes.toString("utf8")); } catch { /* it has none */ }
	const title = files.get("README.md")?.bytes.toString("utf8").match(/^#\s+(.+?)\s*#*\s*$/m)?.[1];
	return {
		source, files, left, has_signs, is_own: kind === "own", has_package: files.has("package.json"),
		name: kind === "own" ? OWN[name].title : typeof pkg.name === "string" && !has_signs ? pkg.name : title && !title.includes("{{") ? title : name.split(/[\\/]/).at(-1),
		description: typeof pkg.description === "string" ? pkg.description : undefined,
		scripts: Object.entries(pkg.scripts ?? {}).filter(([, x]) => typeof x === "string"),
		has_settings: [...files.keys()].some(x => /^(?:lilact-doc\.json|typedoc\.jsonc?|\.config\/typedoc\.json|doc-theme\/.*)$/.test(x)),
	};
}

/** A name that npm accepts. */
export const nameFor = text => String(text ?? "").toLowerCase().replace(/[^a-z0-9._~-]+/g, "-").replace(/^[-._]+|-+$/g, "").slice(0, 200) || "my-project";

// The project has another name and another place than its template
function changeNames(path, bytes, { name, has_signs }) {
	if (has_signs && !bytes.subarray(0, 8000).includes(0)) bytes = Buffer.from(bytes.toString("utf8").replaceAll("{{name}}", name));
	if (path !== "package.json" && path !== "package-lock.json") return bytes;
	const text = bytes.toString("utf8");
	try {
		const values = JSON.parse(text);
		if (!values || typeof values !== "object" || Array.isArray(values)) return bytes;
		values.name = name;
		if (path === "package.json") for (const x of ["repository", "homepage", "bugs"]) delete values[x];
		else if (values.packages?.[""]) values.packages[""].name = name;
		return Buffer.from(`${JSON.stringify(values, null, text.match(/^[ \t]+/m)?.[0] ?? 2)}\n`);
	}
	catch { return bytes; }
}

/** Writes a template into the folder. What is there stays. @returns {string[]} The files that are there, and so aren't written. */
export function writeTemplate(root, template, name) {
	const kept = [], { has_signs } = template, real = fs.realpathSync(root);
	for (const [file, { bytes, is_executable }] of template.files) {
		const target = path.join(root, ...file.split("/"));
		fs.mkdirSync(path.dirname(target), { recursive: true });
		if (!`${fs.realpathSync(path.dirname(target))}${path.sep}`.startsWith(`${real}${path.sep}`)) { kept.push(file); continue; } // a folder that is there can be a link
		try { fs.writeFileSync(target, changeNames(file, bytes, { name, has_signs }), { flag: "wx", mode: is_executable ? 0o755 : 0o644 }); }
		catch (error) { if (error.code !== "EEXIST") throw error; kept.push(file); }
	}
	return kept;
}

/**
 * What the start page asks for.
 *
 * @param {string} root
 * @param {object} options
 * @param {string} [options.wanted] - The template that is given in the command line.
 * @param {() => string} options.getCommand - Gives the command that installs the packages.
 * @param {boolean} options.is_whole - Whether something may run here.
 * @param {(is_own: boolean) => void} options.onBegin - After the files are written.
 * @param {(command: string) => void} options.onRun - Runs a command, and tells the page by itself how it goes.
 * @param {Function} [options.fetch]
 */
export function openTemplates(root, { wanted, getCommand, is_whole, onBegin, onRun, fetch }) {
	let last; // what was shown is what is written
	return {
		get is_new() { return isNewProject(root); },
		wanted,
		async look({ source }) {
			const template = await readTemplate(source, { root, fetch });
			const id = crypto.randomUUID(), { files, left, name, description, scripts, is_own, has_package, has_settings } = template;
			last = { id, template };
			return {
				id, name, description, label: template.source.label, scripts, left, is_own, has_package, has_settings, size: [...files.values()].reduce((sum, x) => sum + x.bytes.length, 0),
				files: [...files.keys()].sort(), kept: [...files.keys()].filter(x => fs.existsSync(path.join(root, x))), project: nameFor(path.basename(root)),
			};
		},
		begin({ id, name }) {
			if (last?.id !== id) throw problem("This template isn't there anymore. Choose it again.", 409);
			if (!isNewProject(root)) throw problem("There are files in this folder now, so a template isn't written into it.", 409);
			const { template } = last, kept = writeTemplate(root, template, nameFor(name));
			last = undefined;
			onBegin(template.is_own);
			return { kept, has_package: template.has_package, command: getCommand(), can_install: is_whole && template.has_package };
		},
		install() {
			if (!is_whole) throw problem("Start it with --files for that.", 403);
			onRun(getCommand());
			return {};
		},
	};
}
