#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { ejectTemplate, findProject, makeSite, openFiles, serve, watch, writeSite } from "../src/node.js";

const HELP = `
Makes a documentation site from the code and the Markdown files of a project.

  npx lilact-doc [folder]             writes the site into the folder "site"
  npx lilact-doc --watch              shows it in the browser, and follows every change
  npx lilact-doc --edit               opens it for writing: the pages, and the comments of the code
  npx lilact-doc --check              tells what isn't described, and fails if something is wrong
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
  --config <file>         another file with the options
  --port <number>         for --watch and --edit (4400)

  --editor                puts the editor into the site, see the README

  --no-code, --no-math, --no-search, --no-pwa, --no-live, --no-assistant   leave a part out
`;

const string = { type: "string" }, list = { type: "string", multiple: true }, flag = { type: "boolean" };
const fail = message => { console.error(`\n  ${message}\n`); process.exit(1); };

let values, positionals;
try {
	({ values, positionals } = parseArgs({
		allowPositionals: true, allowNegative: true,
		options: { out: string, name: string, entryPoints: list, readme: string, pages: list, exclude: list, theme: string, icon: string, config: string, port: string, eject: string, code: flag, math: flag, search: flag, pwa: flag, live: flag, editor: flag, assistant: flag, edit: flag, check: flag, watch: { ...flag, short: "w" }, help: { ...flag, short: "h" }, version: { ...flag, short: "v" } },
	}));
}
catch (error) { fail(`${error.message.split(". To specify")[0]}.\n  See npx lilact-doc --help.`); }

const { watch: is_only_shown, edit: is_editing = false, check: is_checking = false, help, version, eject, port, ...given } = values;
const is_watching = is_only_shown || is_editing;
if (help) { console.log(HELP); process.exit(); }
if (version) { console.log(JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version); process.exit(); }

const folder = positionals[0] ?? ".";
const messages = new Set;
const warn = x => { if (!messages.has(x)) console.warn(`  ! ${x}`); messages.add(x); };

function make() {
	const begin = performance.now();
	const project = findProject(folder, given);
	const { files, doc } = makeSite(project, { warn, is_watching, is_editing });
	const count = doc.modules.reduce((sum, x) => sum + x.entries.length, 0);
	if (!doc.pages.length && !doc.modules.length && !is_editing) throw new Error(`There is nothing to document in ${project.root}. Add a README.md, or tell where the code is with "entryPoints".`);
	const parts = [doc.pages.length && `${doc.pages.length} ${doc.pages.length > 1 ? "pages" : "page"}`, count && `${count} ${count > 1 ? "entries" : "entry"} in ${doc.modules.length} ${doc.modules.length > 1 ? "modules" : "module"}`].filter(Boolean).join(", ");
	return { project, files, summary: `${project.name}: ${parts}, ${Math.round(performance.now() - begin)} ms` };
}

try {
	if (eject) {
		const file = ejectTemplate(findProject(folder, given), eject);
		console.log(`\n  ${path.relative(process.cwd(), file)} is ready to be changed.\n`);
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
		let { project, files, summary } = make();
		const again = () => {
			messages.clear();
			try {
				({ project, files, summary } = make());
				console.log(`  ${summary}`);
				server.reload();
			}
			catch (error) { console.error(`  ! ${error.message}`); }
		};
		const watcher = watch(project.root, project.out, again);
		const server = await serve(() => files, Number(port ?? 4400), is_editing ? openFiles(project.root) : undefined, () => { again(); watcher.skip(); }, token => console.log(`\n  A new token for saving. The older one isn't accepted anymore.\n  ${token}\n`));
		console.log(`\n  ${summary}\n  ${server.address}${server.token ? `#token=${server.token}\n\n  Saving needs this token. The address above has it already.\n  ${server.token}` : ""}\n`);
	}
}
catch (error) {
	if (process.env.DEBUG) console.error(error);
	fail(error.message);
}
