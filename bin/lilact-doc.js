#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { ejectTemplate, findApp, findBundler, findProject, findSource, makeSite, openFiles, serve, serveApp, startBundler, THEME, watch, writeSite, writeWorkflow } from "../src/node.js";
import { runCommand } from "../src/bundler.js";
import { commandFor, findManager, openPackages } from "../src/packages.js";
import { isNewProject, openTemplates } from "../src/template.js";

const HELP = `
Makes a documentation site from the code and the Markdown files of a project.

  npx lilact-doc [folder]             writes the site into the folder "site"
  npx lilact-doc --watch              shows it in the browser, and follows every change
  npx lilact-doc --edit               opens it for writing: the pages, and the comments of the code
  npx lilact-doc --edit --files       all the files of the project can be changed, and its bundler runs
  npx lilact-doc --template <place>   begins a project in an empty folder, from owner/repo, npm:name, or another folder
  npx lilact-doc --check              tells what isn't described, and fails if something is wrong
  npx lilact-doc --github             puts the site on GitHub Pages after every push, by a workflow
  npx lilact-doc --eject <template>   copies a template into "doc-theme", to change it

Nothing has to be configured. These are for what should be different, and can also be in lilact-doc.json:

  --out <folder>          where the site is written (site)
  --name <text>           the name of the project
  --entryPoints <file>    a file that others import. It can be given several times
  --readme <file>         the first page, or "none"
  --pages <file>          a Markdown file, a folder or a pattern. It can be given several times
  --exclude <pattern>     what is left out. It can be given several times
  --theme <folder>        your own templates and style (doc-theme)
  --icon <file>           an SVG
  --url <address>         where the site will be, for its sitemap.xml and the search engines
  --config <file>         another file with the options
  --port <number>         for --watch and --edit (4400)

  --token-time <time>     for --edit: how long the token is accepted, like 30m, 8h or "never" (2h)
  --bundler <command>     for --files: what makes the project again after a change, or --no-bundler
  --app <file>            for --files: the page of the project itself, like public/index.html, an address, or --no-app
  --editor                puts the editor into the site, see the README

  --no-code, --no-math, --no-search, --no-llms, --no-pwa, --no-live, --no-assistant   leave a part out
`;

const string = { type: "string" }, list = { type: "string", multiple: true }, flag = { type: "boolean" };
const fail = message => { console.error(`\n  ${message}\n`); process.exit(1); };

let values, positionals;
try {
	({ values, positionals } = parseArgs({
		args: process.argv.slice(2).filter(x => x !== "--no-bundler" && x !== "--no-app"),
		allowPositionals: true, allowNegative: true,
		options: { out: string, name: string, entryPoints: list, readme: string, pages: list, exclude: list, theme: string, icon: string, url: string, config: string, port: string, "token-time": string, template: string, eject: string, github: flag, code: flag, math: flag, search: flag, llms: flag, pwa: flag, live: flag, editor: flag, assistant: flag, edit: flag, files: flag, bundler: string, app: string, check: flag, watch: { ...flag, short: "w" }, help: { ...flag, short: "h" }, version: { ...flag, short: "v" } },
	}));
}
catch (error) { fail(`${error.message.split(". To specify")[0]}.\n  See npx lilact-doc --help.`); }

for (const x of ["bundler", "app"]) if (values[x] === undefined && process.argv.includes(`--no-${x}`)) values[x] = false;
const { watch: is_only_shown, files: is_whole = false, template: wanted, edit: is_editing = is_whole || wanted !== undefined, check: is_checking = false, github, help, version, eject, port, "token-time": given_time = "2h", ...given } = values;
const is_watching = is_only_shown || is_editing;
if (help) { console.log(HELP); process.exit(); }
if (version) { console.log(JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version); process.exit(); }

const [, amount, unit] = given_time.match(/^(\d+(?:\.\d+)?)(m|h|d)$/) ?? [], token_time = given_time === "never" ? Infinity : amount * { m: 1, h: 60, d: 1440 }[unit] * 60000;
if (!(token_time > 0)) fail(`"${given_time}" isn't a time. Use one like 30m, 8h or 7d, or "never".`);

const folder = positionals[0] ?? ".";
const messages = new Set;
const warn = x => { if (!messages.has(x)) console.warn(`  ! ${x}`); messages.add(x); };

let is_trusted = true; // a template that has just been written isn't, see template.js

function make() {
	const begin = performance.now();
	const project = findProject(folder, given, { is_trusted });
	const { files, doc } = makeSite(project, { warn, is_watching, is_editing });
	const count = doc.modules.reduce((sum, x) => sum + x.entries.length, 0);
	if (!doc.pages.length && !doc.modules.length && !is_editing) throw new Error(`There is nothing to document in ${project.root}. Add a README.md, tell where the code is with "entryPoints", or begin a project with npx lilact-doc --edit.`);
	const parts = [doc.pages.length && `${doc.pages.length} ${doc.pages.length > 1 ? "pages" : "page"}`, count && `${count} ${count > 1 ? "entries" : "entry"} in ${doc.modules.length} ${doc.modules.length > 1 ? "modules" : "module"}`].filter(Boolean).join(", ");
	return { project, files, summary: `${project.name}: ${parts}, ${Math.round(performance.now() - begin)} ms` };
}

try {
	if (eject) {
		const file = ejectTemplate(findProject(folder, given), eject);
		console.log(`\n  ${path.relative(process.cwd(), file)} is ready to be changed.\n`);
		process.exit();
	}
	if (github) {
		const { file, branch, settings, address } = writeWorkflow(findProject(folder, given), given);
		console.log(`\n  ${path.relative(process.cwd(), file)} is written. It makes the site after every push to "${branch}".\n\n  1. In the settings of the repository, choose "GitHub Actions" as the source of "Pages"${settings ? `:\n     ${settings}` : "."}\n  2. Commit this file and push it.${address ? ` Then the site is at:\n     ${address}` : ""}\n`);
		process.exit();
	}
	if (is_checking) {
		const project = findProject(folder, given), { problems, described, count } = makeSite(project, { warn }).check();
		const wrong = problems.filter(x => x.is_wrong), missing = problems.filter(x => x.is_missing && !x.is_minor);
		const show = list => list.map(x => `    ${x.path}${x.line ? `:${x.line}` : ""}${x.name ? `  ${x.name}` : ""}\n      ${x.message}`).join("\n");
		if (wrong.length) console.log(`\n  Wrong:\n${show(wrong)}`);
		if (missing.length) console.log(`\n  Missing:\n${show(missing)}`);
		console.log(`\n  ${project.name}: ${count ? `${described} of ${count} described, ` : ""}${wrong.length || "nothing"} wrong\n`);
		process.exit(wrong.length ? 1 : 0);
	}
	if (!is_watching) {
		const { project, files, summary } = make();
		writeSite(project, files);
		console.log(`\n  ${summary}\n  ${path.relative(process.cwd(), path.join(project.out, "index.html"))}\n`);
	}
	else {
		let { project, files, summary } = make(), bundler, app, installing;
		if (wanted !== undefined && !isNewProject(project.root)) throw new Error(`There are files in ${project.root}. A template is only for a new project, so begin in an empty folder.`);
		const lasts = token_time === Infinity ? "" : `. It is accepted for ${amount} ${{ m: "minute", h: "hour", d: "day" }[unit]}${Number(amount) === 1 ? "" : "s"}`;
		const again = () => {
			messages.clear();
			try {
				const older = files;
				({ project, files, summary } = make());
				if (files.size !== older.size || [...files].some(([x, y]) => typeof y === "string" && y !== older.get(x))) console.log(`  ${summary}`); // a log in the folder would make it endless
				if (is_editing) server.tell("problem", null);
				server.reload();
				app?.check();
			}
			catch (error) {
				console.error(`  ! ${error.message}`);
				if (is_editing) server.tell("problem", { message: error.reason ?? error.message, path: error.template && path.relative(project.root, path.join(project.theme, error.template)).split(path.sep).join("/"), line: error.line });
			}
		};
		const watcher = watch(project.root, project.out, again);
		const pageOfApp = () => findApp(project.root, project.options.app), page = is_whole && pageOfApp();
		let starting;
		const showApp = async () => { // it can also be made later
			if (!is_trusted) throw Object.assign(new Error("Nothing of this template runs yet. Install its packages first. They are in the panel of the files."), { status: 403 });
			const page = pageOfApp();
			if (!page || /^https?:/.test(page)) return page && { address: page };
			const from = Number(new URL(server.address).port);
			app = await (starting ??= serveApp(project.root, page, { port: from + 1, from }));
			return { port: app.port, start: app.start };
		};
		const own_files = is_editing ? openFiles(project.root, { is_whole, findApp: is_whole && project.options.app !== false ? showApp : undefined, theme: project.theme, originals: THEME }) : undefined;
		// The package manager, for the start page and for the view of the packages. What it installs can run, so the person has accepted that.
		let is_installing = false, bundler_state;
		const runManager = command => {
			if (is_installing) throw Object.assign(new Error("Another command is still running."), { status: 409 });
			if (!is_trusted) { is_trusted = true; again(); }
			is_installing = true;
			installing = runCommand(command, project.root, x => {
				server.tell("install", x);
				if (x.state === "running") return;
				is_installing = false;
				console.log(x.state === "done" ? `\n  ${command}: done.` : `\n  ! ${command} didn't work:\n${x.output.split("\n").slice(-12).map(y => `    ${y}`).join("\n")}`);
				if (x.state === "done" && (!bundler || bundler_state !== "done")) startOwnBundler(); // it can find what is new now
			});
		};
		if (own_files) for (const x of [
			openTemplates(project.root, { wanted, is_whole, getCommand: () => commandFor(findManager(project.root), { way: "install" }), onBegin(is_own) { is_trusted = is_own; }, onRun: runManager }),
			is_whole ? openPackages(project.root, { isTrusted: () => is_trusted, onRun: runManager }) : {},
			{ sourceOf: ({ name }) => ({ path: findSource(project.root, pageOfApp() ?? "", String(name)) }) },
		]) Object.defineProperties(own_files, Object.getOwnPropertyDescriptors(x));
		const server = await serve(() => files, Number(port ?? 4400), own_files, () => { again(); watcher.skip(); bundler?.again(); }, token => console.log(`\n  A new token for saving${lasts}. The older one isn't accepted anymore.\n  ${token}\n\n  Or open this address:\n  ${server.address}#token=${token}\n`), { token_time });
		console.log(`\n  ${summary}\n  ${server.address}${server.token ? `#token=${server.token}\n\n  Saving needs this token${lasts}. The address above has it already.\n  ${server.token}` : ""}\n`);
		if (is_whole) {
			const command = findBundler(project.root, project.options.bundler);
			if (!own_files.is_new) console.log(`  All the files of the project can be changed. So who has the token can run code on this computer.\n  ${command ? `The bundler is started: ${command}` : "There is no bundler. A script with the name \"watch\" in the package.json is started, or the option \"bundler\"."}\n  ${page ? `The button "App" shows ${page}` : "There is no page of your app yet. The button \"App\" tells what is needed."}\n`);
			if (command) startOwnBundler();
		}
		const stop = () => { bundler?.stop(); installing?.stop(); };
		for (const x of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(x, () => { stop(); process.exit(); });
		process.on("exit", stop);

		function startOwnBundler() {
			const command = findBundler(project.root, project.options.bundler);
			bundler?.stop();
			bundler = undefined;
			if (!command || !is_trusted) return;
			let last;
			bundler = startBundler(command, project.root, x => { bundler_state = x.state; server.tell("bundler", x); if (x.state !== "running") app?.check(); if (x.state === "wrong" && last !== "wrong") console.error(`  ! The bundler has a problem:\n${x.output.split("\n").slice(-12).map(y => `    ${y}`).join("\n")}`); last = x.state; });
		}
	}
}
catch (error) {
	if (process.env.DEBUG) console.error(error);
	fail(error.message);
}
