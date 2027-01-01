/*
	Finds what there is to document in a folder, and writes the site. It is the only part that knows the disk.
*/

import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { placesOf, readCode } from "./code.js";
import { checkDoc } from "./check.js";
import { createIndex, drawApp, drawSite, readDoc } from "./site.js";

const own = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const isFile = file => fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
const isFolder = file => fs.statSync(file, { throwIfNoEntry: false })?.isDirectory() ?? false;
const unix = file => file.split(path.sep).join("/");

// JSON with comments and with commas at the end, like tsconfig.json
export function parseJSON(text) {
	const plain = text.replace(/^\uFEFF/, "").replace(/("(?:[^"\\]|\\.)*")|\/\/.*|\/\*[^]*?\*\//g, (_, x) => x ?? "").replace(/("(?:[^"\\]|\\.)*")|,(\s*[}\]])/g, (_, x, y) => x ?? y);
	return JSON.parse(plain);
}
const readJSON = file => { try { return parseJSON(fs.readFileSync(file, "utf8")); } catch (error) { if (isFile(file)) throw new Error(`${path.basename(file)} can't be read: ${error.message}`); } };

const DEFAULTS = { out: "site", theme: "doc-theme", code: true, math: true, search: true, llms: true, pwa: true, live: true, editor: false };
const KNOWN = "out editor assistant name description entryPoints entryPointStrategy readme pages projectDocuments exclude excludeNotDocumented sort theme customCss icon favicon head lang links navigationLinks repository gitRevision sourceLinkTemplate disableSources editLinks includeVersion code math search llms url pwa live libraries bundler app $schema".split(" ");
const CONFIGS = ["lilact-doc.json", "typedoc.json", "typedoc.jsonc", ".config/typedoc.json"];

/**
 * The options of a folder: the ones that are given, then the ones of its files, then what is found. If the files are from somebody else and weren't
 * accepted yet, `is_trusted` is false. Then its settings and templates aren't used, as they can run code and read other files.
 */
export function findProject(folder, given = {}, { is_trusted = true } = {}) {
	const root = path.resolve(folder);
	if (!isFolder(root)) throw new Error(`There is no folder at ${root}.`);

	const config_file = !is_trusted ? undefined : given.config ? path.resolve(root, given.config) : CONFIGS.map(x => path.join(root, x)).find(isFile);
	if (is_trusted && given.config && !isFile(config_file)) throw new Error(`${given.config} is not found.`);
	const config = config_file ? readJSON(config_file) : is_trusted && readJSON(path.join(root, "tsconfig.json"))?.typedocOptions || {};
	const pkg = readJSON(path.join(root, "package.json")) ?? {};
	const strange = config_file && !/typedoc/.test(config_file) ? Object.keys(config).filter(x => !KNOWN.includes(x)) : [];
	if (strange.length) throw new Error(`${path.basename(config_file)} has ${strange.map(x => `"${x}"`).join(", ")}, that ${strange.length > 1 ? "are" : "is"} not known. These can be used: ${KNOWN.slice(0, -1).join(", ")}.`);
	const options = { ...DEFAULTS, icon: config.favicon, url: config.hostedBaseUrl, links: config.navigationLinks, ...config, ...given };

	const out = path.resolve(root, options.out);
	const listed = listFiles(root, out, options.exclude);
	const relative = file => unix(path.relative(root, path.resolve(root, file)));

	const readme = options.readme === "none" || options.readme === false ? undefined : options.readme ? relative(options.readme) : ["README.md", "readme.md", "Readme.md", "README.markdown", "index.md", "docs/index.md", "docs/README.md"].find(x => listed.includes(x));
	const entries = options.code === false ? [] : options.entryPoints ? expand([options.entryPoints].flat(), listed, relative, options.entryPointStrategy === "expand") : findEntries(pkg, root, listed);
	const pages = findPages(options, listed, relative, entries).filter(x => x !== readme);
	const repository = findRepository(options, pkg, root);

	// The given files can be only parts of the package, so its own ones tell what can be imported from it
	const exported = new Set, read = x => isFile(path.resolve(root, x)) ? fs.readFileSync(path.resolve(root, x), "utf8") : undefined;
	if (options.entryPoints && entries.length) readCode({ entries: findEntries(pkg, root, listed), resolver: read, exported });

	return {
		root, out, config_file, options, repository, entries, exported: [...exported], pages, has_given_entries: Boolean(options.entryPoints), sources: listed.filter(x => isSource(x) && !x.endsWith(".d.ts")), readme: readme ?? (entries.length ? undefined : pages[0]),
		package_name: pkg.name, name: options.name ?? pkg.name ?? path.basename(root), version: options.includeVersion === false ? undefined : pkg.version, description: options.description ?? pkg.description,
		theme: is_trusted ? path.resolve(root, options.theme) : path.join(own, "theme/none"),
	};
}

// The files of the project, without the ones that are made or installed
function listFiles(root, out, exclude = []) {
	const patterns = [exclude].flat().map(toPattern);
	const list = [];
	const visit = (folder, depth) => {
		for (const x of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) {
			const file = path.join(folder, x.name), name = unix(path.relative(root, file));
			if (x.name.startsWith(".") || x.name === "node_modules" || x.name === "bower_components" || file === out || patterns.some(y => y.test(name))) continue;
			if (x.isDirectory()) { if (depth < 12 && !isFile(path.join(file, ".lilact-doc"))) visit(file, depth + 1); }
			else if (x.isFile()) list.push(name);
		}
	};
	visit(root, 0);
	return list;
}

function toPattern(glob) {
	const text = glob.replace(/^\.\//, "").replace(/[.+^$()|[\]\\]/g, "\\$&").replace(/\{([^}]*)\}/g, (_, x) => `(?:${x.replace(/,/g, "|")})`)
		.replace(/\*\*\/|\*\*|\*|\?/g, x => x === "**/" ? "(?:.*/)?" : x === "**" ? ".*" : x === "*" ? "[^/]*" : "[^/]");
	return new RegExp(`^${text}(?:/.*)?$`);
}

const isSource = x => /\.[mc]?[jt]sx?$/.test(x) && !/(?:\.|\/|^)(?:test|spec|stories|bench|config)s?\.[mc]?[jt]sx?$|(?:^|\/)(?:tests?|__tests__|__mocks__|examples?|demos?|benchmarks?|scripts?|fixtures?|stories)\/|\.min\.\w+$/.test(x);

function expand(paths, listed, relative, is_all) {
	return [...new Set(paths.flatMap(x => {
		const name = relative(x);
		if (/[*{?]/.test(x)) { const pattern = toPattern(name); return listed.filter(y => pattern.test(y) && isSource(y)); }
		if (listed.includes(name)) return [name];
		const inner = listed.filter(y => y.startsWith(`${name}/`) && isSource(y)); // a folder
		const index = inner.find(y => y.startsWith(`${name}/index.`));
		return inner.length ? index && !is_all ? [index] : inner : [name];
	}))];
}

// The sources of what the package gives. The files of dist are usually made from src, and the ones of src have the comments.
function findEntries(pkg, root, listed) {
	const sources = listed.filter(x => isSource(x) && !x.endsWith(".d.ts"));
	const stems = Map.groupBy(sources, x => x.replace(/\.[mc]?[jt]sx?$/, "")), known = new Set(listed);
	const targetsOf = x => {
		if (typeof x === "string") return [x];
		if (!x || typeof x !== "object") return [];
		const list = Object.entries(x).filter(([key]) => !/^(?:\.\/package\.json|require|node|development|production|react-server|react-native|edge-light|workerd|deno|bun)$/.test(key));
		if (list.some(([key]) => key.startsWith("."))) return list.flatMap(([, y]) => targetsOf(y));
		return list.map(([, y]) => targetsOf(y)).find(y => y.length) ?? []; // the first condition that has a file
	};

	const found = [];
	for (const group of [pkg.source, pkg.exports, pkg.module, pkg.main, pkg.types ?? pkg.typings]) {
		if (found.length) break;
		for (const target of targetsOf(group)) {
			const name = target.replace(/^\.\//, "");
			if (name.includes("*") || !/\.[mc]?[jt]sx?$|^[^.]+$/.test(name)) continue;
			const parts = name.replace(/\.min(?=\.)|\.(?:runtime|production|development|esm|cjs|umd|module|browser)(?=\.)/g, "").replace(/(?:\.d)?\.[mc]?[jt]sx?$/, "").split("/");
			const is_made = /^(?:dist|build|lib|out|esm|cjs|es|umd|types|output)$/.test(parts[0]);
			const inner = parts.filter((x, i) => i >= parts.length - 1 || !/^(?:dist|build|lib|out|esm|cjs|es|umd|types|output|src)$/.test(x)).join("/");
			const places = ["src/", "source/", "lib/", ""].flatMap(x => [`${x}${inner}`, `${x}${inner}/index`]);
			const source = places.flatMap(x => stems.get(x) ?? []).find(x => x !== name);
			const beside = [name, `${name}.js`, `${name}/index.js`].find(x => known.has(x) && !/\.min\./.test(x));
			if (is_made && source || beside) found.push(is_made && source || beside);
		}
	}
	if (found.length) { // the types of a file that is made tell more than the file
		const stem = x => x.replace(/(?:\.d)?\.[mc]?[jt]sx?$/, "");
		const types = new Set(found.filter(x => /\.d\.[mc]?ts$/.test(x)).map(stem));
		return [...new Map(found.filter(x => /\.d\.[mc]?ts$/.test(x) || !types.has(stem(x)) && !known.has(`${stem(x)}.d.ts`)).concat(found.flatMap(x => known.has(`${stem(x)}.d.ts`) ? [`${stem(x)}.d.ts`] : [])).map(x => [stem(x), x])).values()];
	}

	const usual = sources.find(x => /^(?:(?:src|source|lib)\/)?(?:index|main|mod)\.[mc]?[jt]sx?$/.test(x)) ?? sources.find(x => x.replace(/\.[mc]?[jt]sx?$/, "").split("/").at(-1) === (pkg.name ?? path.basename(root)).split("/").at(-1));
	if (usual) return [usual];
	const folder = ["src/", "source/", "lib/", "components/"].find(x => sources.some(y => y.startsWith(x)));
	return folder ? sources.filter(x => x.startsWith(folder)) : sources.filter(x => !x.includes("/"));
}

function findPages(options, listed, relative, entries) {
	const isMarkdown = x => /\.(?:md|markdown)$/i.test(x);
	if (options.pages === false) return [];
	const given = options.pages ?? options.projectDocuments;
	if (given) return [given].flat().flatMap(x => {
		const name = relative(x);
		if (/[*{?]/.test(x)) { const pattern = toPattern(name); return listed.filter(y => pattern.test(y) && isMarkdown(y)); }
		return listed.includes(name) ? [name] : listed.filter(y => y.startsWith(`${name}/`) && isMarkdown(y));
	});
	const has_package = entries.length > 0 || listed.includes("package.json");
	return listed.filter(x => isMarkdown(x) && !/(?:^|\/)licen[sc]e[\w-]*\.\w+$/i.test(x) && (has_package
		? /^(?:docs?|documentation|guides?|pages|manual|tutorials?)\//i.test(x) || /^(?:changes|changelog|history|contributing|code_of_conduct|security|upgrading|migration|faq)\.(?:md|markdown)$/i.test(x)
		: true)); // a folder of texts
}

function findRepository({ repository: given, gitRevision }, pkg, root) {
	if (given === false) return;
	const { url = given ?? pkg.repository, directory } = typeof (given ?? pkg.repository) === "object" ? given ?? pkg.repository : {};
	let address = typeof url === "string" ? url : undefined;
	let folder = root, inner = "";
	while (!fs.existsSync(path.join(folder, ".git")) && path.dirname(folder) !== folder) folder = path.dirname(folder);
	if (fs.existsSync(path.join(folder, ".git"))) {
		inner = unix(path.relative(folder, root));
		if (!address) { try { address = fs.readFileSync(path.join(folder, ".git/config"), "utf8").match(/\[remote "origin"\][^[]*?url\s*=\s*(\S+)/)?.[1]; } catch { /* a worktree */ } }
	}
	if (!address) return;
	address = address.replace(/^git\+/, "").replace(/^(?:github|gitlab|bitbucket):/, x => `https://${x.slice(0, -1)}.${x === "bitbucket:" ? "org" : "com"}/`).replace(/^[\w-]+\/[\w.-]+$/, "https://github.com/$&").replace(/^(?:ssh:\/\/)?git@([^:/]+)[:/]/, "https://$1/").replace(/^git:\/\//, "https://").replace(/\/\/[^/@]*@/, "//").replace(/\.git$/, "").replace(/\/$/, "");
	return /^https?:/.test(address) ? { url: address, folder: directory ?? inner, branch: gitRevision } : undefined;
}

// Where a browser can read the files of a public repository. In another one, or at another place, the links lead there.
function rawAddress(repository, { gitRevision, sourceLinkTemplate }) {
	const [, name] = repository?.url.match(/^https?:\/\/github\.com\/([^/]+\/[^/]+)$/) ?? [];
	return name && !sourceLinkTemplate ? `https://raw.githubusercontent.com/${name}/${gitRevision ?? repository.branch ?? "HEAD"}/${repository.folder ? `${repository.folder}/` : ""}` : undefined;
}

/** The folder of the original templates. */
export const THEME = path.join(own, "theme");

const themeFile = name => { const file = path.join(own, "theme", name); return isFile(file) ? fs.readFileSync(file, "utf8") : undefined; };

/**
 * Makes the site in the memory. Returns its files, as text or as { copy } with the path of a file.
 *
 * @param {boolean} [options.is_editing] - Whether it is for the server of `--edit`, that can write the files.
 */
export function makeSite(project, { warn = () => {}, is_watching = false, is_editing = false } = {}) {
	const { root } = project;
	const options = { ...project.options, editor: is_editing || project.options.editor };
	const source_places = { own: is_watching && !is_editing ? "site" : options.editor ? "editor" : undefined, raw: rawAddress(project.repository, options) };
	options.has_sources = Boolean(!options.disableSources && (source_places.own || source_places.raw));
	const sources = new Map; // what the site is made from, for making it again without this computer
	const resolver = name => {
		if (!sources.has(name)) { const file = path.resolve(root, name); sources.set(name, isFile(file) ? fs.readFileSync(file, "utf8") : undefined); }
		return sources.get(name);
	};
	if (is_editing && !project.readme && !project.pages.length) { // nothing is written yet
		project = { ...project, readme: "README.md" };
		if (resolver("README.md") === undefined) sources.set("README.md", "");
	}
	const isExcluded = options.exclude ? (patterns => x => patterns.some(y => y.test(x)))([options.exclude].flat().map(toPattern)) : undefined;

	const read = entries => readDoc({ ...project, entries, resolver, warn, isExcluded, math: options.math, sort: options.sort, excludeNotDocumented: options.excludeNotDocumented });
	let doc = read(project.entries);
	if (project.entries.length && !project.has_given_entries && !doc.modules.some(x => x.entries.length)) { // an app exports nothing, but its parts do
		const folder = project.entries[0].replace(/[^/]*$/, "");
		doc = read(project.sources.filter(x => x.startsWith(folder)));
		doc.entries = project.sources.filter(x => x.startsWith(folder));
	}
	const own_theme = {};
	const theme = name => { const file = path.join(project.theme, name); return isFile(file) ? own_theme[name] = fs.readFileSync(file, "utf8") : undefined; };
	const site = drawSite(doc, { base: themeFile, theme }, options);
	const files = new Map(site.files);

	for (const x of [options.customCss].flat().filter(Boolean)) files.set("assets/style.css", `${files.get("assets/style.css")}\n\n${fs.readFileSync(path.resolve(root, x), "utf8")}`);
	const script = fs.readFileSync(path.join(own, "src/search.js"), "utf8").replace(/^export /gm, "").replace(/\/\*\* Makes the list[^]*?\n}\n/, "");
	files.set("assets/site.js", `${options.search === false ? "" : script}\n${themeFile("site.js")}`);

	const icon = [options.icon && path.resolve(root, options.icon), path.join(project.theme, "icon.svg"), path.join(own, "theme/icon.svg")].find(x => x && isFile(x));
	if (options.icon && icon !== path.resolve(root, options.icon)) warn(`${options.icon} is not found.`);
	files.set("assets/icon.svg", { copy: icon });
	for (const x of fs.readdirSync(path.join(own, "theme/fonts"))) files.set(`assets/fonts/${x}`, { copy: path.join(own, "theme/fonts", x) });
	if (isFolder(project.theme)) for (const x of fs.readdirSync(project.theme, { recursive: true })) if (isFile(path.join(project.theme, x)) && !/\.jsx$|^(?:style\.css|icon\.svg)$/.test(x)) files.set(`assets/${unix(x)}`, { copy: path.join(project.theme, x) });

	const can_edit = options.editor;
	if ((site.has_math || can_edit && options.math !== false) && !options.drawMath) {
		const folder = path.join(own, "dist/katex");
		for (const x of ["katex.min.css", ...fs.readdirSync(path.join(folder, "fonts")).map(x => `fonts/${x}`)]) files.set(`assets/katex/${x}`, { copy: path.join(folder, x) });
	}
	if (site.is_live || can_edit && options.live !== false) {
		const libraries = Object.entries(options.libraries ?? {}).map(([name, x]) => {
			if (/^https?:/.test(x)) return [name, x];
			const file = path.resolve(root, x), there = `libraries/${name.replace(/[^\w.-]+/g, "-")}${path.extname(x)}`;
			if (isFile(file)) files.set(`assets/${there}`, { copy: file });
			else warn(`${x} is not found. It is the library ${name}.`);
			return [name, `./${there}`];
		});
		const react = "./lilact/lilact.react.min.js";
		const imports = { lilact: "./lilact/lilact.min.js", react, "react-dom": react, "react-dom/client": react, "react/jsx-runtime": react, ...Object.fromEntries(libraries) };
		const dist = path.dirname(require.resolve("lilact"));
		for (const x of ["lilact.min.js", "lilact.react.min.js"]) if (Object.values(imports).includes(`./lilact/${x}`)) files.set(`assets/lilact/${x}`, { copy: path.join(dist, x) });

		// the examples can import the package
		const name = project.package_name, entry = project.entries[0]?.replace(/\.d\.([mc]?)ts$/, ".$1js"); // types can't run
		const parts = imports[name] ? new Map : sourcesOf(resolver(entry ?? "") && entry, resolver, readJSON(path.join(root, "package.json"))?.imports);
		for (const [name, code] of parts) files.set(`assets/source/${name}`, code);

		const colors = fs.readFileSync(path.join(own, "src/highlight.js"), "utf8").replace(/^export /gm, "");
		const public_entries = doc.modules.flatMap(x => x.entries);
		const settings = { imports, name, entry: parts.size ? entry : undefined, sources: [...parts.keys()], names: public_entries.map(x => x.name), default_name: public_entries.find(x => x.is_default)?.name };
		files.set("assets/live.js", `${colors}\n${themeFile("live.js").replace("/* SETTINGS */", () => JSON.stringify(settings))}`);
		files.set("assets/live.html", themeFile("live.html"));
	}
	if (options.has_sources && doc.modules.some(x => x.entries.length)) {
		const colors = fs.readFileSync(path.join(own, "src/highlight.js"), "utf8").replace(/^export /gm, "");
		files.set("assets/source.js", `${colors}\n${themeFile("source.js").replace("/* SETTINGS */", () => JSON.stringify(source_places))}`);
		files.set("assets/edit.css", styleOfEditor());
		if (source_places.own === "site") for (const x of new Set(doc.modules.flatMap(x => x.entries.map(y => y.source.path)))) files.set(`assets/code/${x}`, resolver(x));
	}
	if (can_edit) addEditor();
	for (const x of site.assets) {
		const file = path.resolve(root, x);
		if (isFile(file) && file.startsWith(root + path.sep)) files.set(`assets/files/${x}`, { copy: file });
		else warn(`${x} is not found. It is used by a page.`);
	}

	if (is_editing) for (const [name, x] of files) if (name.endsWith(".html")) files.set(name, x.replace("data-edit=\"site\"", "data-edit=\"server\""));
	if (is_watching && !is_editing) for (const [name, x] of files) if (name.endsWith(".html")) files.set(name, x.replace("<html ", "<html data-watch ").replace("</body>", "<script>new EventSource(\"/lilact-doc-changes\").onmessage = () => location.reload()</script>\n</body>"));
	if (options.pwa !== false && (!is_watching || is_editing)) {
		const hash = crypto.createHash("sha1");
		for (const [name, x] of files) hash.update(name).update(x.copy ? fs.readFileSync(x.copy) : x);
		for (const [name, x] of drawApp(doc, [...files.keys()], is_editing ? "edit" : hash.digest("hex").slice(0, 12), { ...options, is_editing })) files.set(name, x);
	}
	else for (const [name, x] of files) if (name.endsWith(".html")) files.set(name, x.replace(/<link rel="manifest"[^>]*>\n/, ""));
	return { files, doc, check };

	function styleOfEditor() { return [themeFile("edit.css"), theme("edit.css")].filter(Boolean).join("\n\n"); }

	function check() { return checkDoc(doc, { hasFile: x => fs.existsSync(path.resolve(root, x)) }); }

	function addEditor() {
		const local = code => code.replace(/(\bfrom\s*|\bimport\s*)(["'])lilact\2/g, "$1$2./lilact/lilact.min.js$2");
		files.set("assets/lilact/lilact.min.js", { copy: path.join(path.dirname(require.resolve("lilact")), "lilact.min.js") });
		const { published, ...wanted } = typeof options.assistant === "object" ? options.assistant ?? {} : { published: options.assistant };
		const has_assistant = options.assistant !== false && Boolean(is_editing || published); // in a published site, only if it is asked for
		for (const x of fs.readdirSync(path.join(own, "dist")).filter(x => x.endsWith(".js") && (has_assistant || x !== "assistant.js"))) files.set(`assets/${x}`, local(fs.readFileSync(path.join(own, "dist", x), "utf8")));
		files.set("assets/editor-worker.js", local(fs.readFileSync(path.join(own, "src/edit/worker.js"), "utf8")));
		files.set("assets/dom.js", fs.readFileSync(path.join(own, "src/dom.js"), "utf8"));
		files.set("assets/edit.css", styleOfEditor());
		files.set("assets/edit-index.json", JSON.stringify({ ...createIndex(doc), ...check() }));

		const { root: _, out, config_file, theme: folder, sources: __, options: { theme: ___, config, ...rest }, ...facts } = { ...project, options: { ...options, assistant: has_assistant && wanted } };
		for (const [name, x] of sources) if (x === undefined) sources.delete(name);
		files.set("assets/edit-files.json", JSON.stringify({ project: { ...facts, entries: doc.entries ?? project.entries }, options: rest, files: Object.fromEntries(sources), theme: own_theme }));
	}
}

// The files that are needed for running the package in a page. Their imports get the full names, so the page has nothing to search for.
function sourcesOf(entry, resolver, subpaths = {}) {
	const found = new Map;
	const visit = name => {
		if (found.has(name)) return;
		found.set(name, resolver(name));
		if (/\.[mc]?[jt]sx?$/.test(name)) found.set(name, found.get(name).replace(/(\bfrom\s*|\bimport\s*\(?\s*)(["'])([.#][^"'\n]+)\2/g, (whole, before, quote, from) => {
			if (from.startsWith("#")) {
				from = subpathOf(from, subpaths);
				if (!from?.startsWith(".")) return from ? `${before}${quote}${from}${quote}` : whole;
				from = `${path.posix.relative(path.posix.dirname(name), ".") || "."}/${from.slice(2)}`;
			}
			const file = placesOf(from, name).find(x => resolver(x) !== undefined);
			if (file === undefined) return whole;
			visit(file);
			const path_there = path.posix.relative(path.posix.dirname(name), file);
			return `${before}${quote}${path_there.startsWith(".") ? "" : "./"}${path_there}${quote}`;
		}));
	};
	if (entry) visit(entry);
	return found;
}

// What a name with # stands for, by the "imports" of the package.json
function subpathOf(name, subpaths) {
	for (const [key, value] of Object.entries(subpaths)) {
		const [begin, end] = key.split("*");
		if (end === undefined ? name !== key : !name.startsWith(begin) || !name.endsWith(end)) continue;
		let x = value;
		while (x && typeof x === "object") x = Object.entries(x).find(([condition]) => /^(?:development|browser|import|module|default)$/.test(condition))?.[1];
		return typeof x === "string" ? x.replaceAll("*", name.slice(begin.length, end ? -end.length : undefined)) : undefined;
	}
}

const MARK = ".lilact-doc"; // it has the list of the files that are written, so only these are removed the next time

export function writeSite({ out, root }, files) {
	const relative = path.relative(out, root);
	if (relative === "" || !relative.startsWith("..") || isFile(path.join(out, "package.json"))) throw new Error(`The site can't be written to ${out}, as the project is there. Choose another folder with "out".`);
	const mark = path.join(out, MARK);
	if (isFolder(out) && !isFile(mark) && fs.readdirSync(out).some(x => !x.startsWith(".")) && !isFile(path.join(out, "assets/style.css")) && !isFile(path.join(out, ".nojekyll"))) throw new Error(`${path.relative(root, out)} has other files. Empty it, or choose another folder with "out".`);

	const older = isFile(mark) ? fs.readFileSync(mark, "utf8").split("\n").filter(Boolean) : [];
	for (const x of older) if (!files.has(x) && !x.includes("..")) fs.rmSync(path.join(out, x), { force: true });

	for (const [name, x] of files) {
		const file = path.join(out, name);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		if (x.copy) fs.copyFileSync(x.copy, file);
		else if (!isFile(file) || fs.readFileSync(file, "utf8") !== x) fs.writeFileSync(file, x);
	}
	fs.writeFileSync(path.join(out, ".nojekyll"), ""); // for GitHub Pages
	fs.writeFileSync(mark, [...files.keys()].join("\n"));
}

/** Copies an original template into the folder of the own ones, to change it there. */
export function ejectTemplate({ theme }, name) {
	const names = fs.readdirSync(path.join(own, "theme")).filter(x => x.endsWith(".jsx") || x === "icon.svg");
	const file = names.find(x => x.toLowerCase() === name.toLowerCase() || x.replace(/\.\w+$/, "").toLowerCase() === name.toLowerCase());
	if (!file) throw new Error(`There is no template with the name ${name}. These can be changed: ${names.map(x => x.replace(/\.jsx$/, "")).join(", ")}.`);
	const target = path.join(theme, file);
	if (isFile(target)) throw new Error(`${target} is already there.`);
	fs.mkdirSync(theme, { recursive: true });
	fs.copyFileSync(path.join(own, "theme", file), target);
	return target;
}
