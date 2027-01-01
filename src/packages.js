/*
	The packages of the project, for the view of them in the page: what is there, and adding, removing and updating by the package manager that the
	project uses. Only names of npm are taken, and no addresses or folders.
*/

import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const problem = (message, status = 400) => Object.assign(new Error(message), { status });
const readJSON = file => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* it isn't there, or is being written */ } };

const LOCKS = { "pnpm-lock.yaml": "pnpm", "yarn.lock": "yarn", "bun.lock": "bun", "bun.lockb": "bun", "package-lock.json": "npm" };
const parentsOf = folder => { const list = [folder]; while (path.dirname(list.at(-1)) !== list.at(-1)) list.push(path.dirname(list.at(-1))); return list; };

/** The package manager of a project: by its lock file, also above it in a larger project, or the one that lilact-doc is started with. */
export function findManager(root) {
	for (const folder of parentsOf(root)) {
		const lock = Object.keys(LOCKS).find(x => fs.existsSync(path.join(folder, x)));
		if (lock) return LOCKS[lock];
		if (fs.existsSync(path.join(folder, ".git"))) break;
	}
	return process.env.npm_config_user_agent?.match(/^(npm|pnpm|yarn|bun)\//)?.[1] ?? "npm";
}

const COMMANDS = {
	npm: { add: "install", dev: "--save-dev", remove: "uninstall" },
	pnpm: { add: "add", dev: "--save-dev", remove: "remove" },
	yarn: { add: "add", dev: "--dev", remove: "remove" },
	bun: { add: "add", dev: "--dev", remove: "remove" },
};
const NAME = /^(?:@[a-z\d][\w.-]*\/)?[a-z\d][\w.-]*$/i, VERSION = /^[\w.^~*+-]+$/;

/**
 * The command for a change. What comes from the page is only put into it if it is the name of a package, and maybe a version.
 *
 * @param {string} manager
 * @param {object} change
 * @param {"install" | "add" | "remove"} change.way
 * @param {string} [change.name] - Like `react` or `react@19`.
 * @param {boolean} [change.is_dev] - Whether it is only for development.
 */
export function commandFor(manager, { way, name, is_dev = false }) {
	const words = COMMANDS[manager];
	if (way === "install") return `${manager} install`;
	if (way !== "add" && way !== "remove") throw problem("It isn't known.");
	const [, own, version] = String(name ?? "").trim().match(/^(.+?)(?:@([^@]+))?$/) ?? [];
	if (!own || own.length > 214 || !NAME.test(own) || version !== undefined && (way === "remove" || !VERSION.test(version))) throw problem(`${JSON.stringify(String(name ?? ""))} isn't the name of a package. Use one like react or react@19.`);
	return [manager, words[way], ...way === "add" && is_dev ? [words.dev] : [], `"${own}${version ? `@${version}` : ""}"`].join(" ");
}

/**
 * @param {string} root
 * @param {object} options
 * @param {() => boolean} options.isTrusted - Whether the code of the project may run already. See template.js.
 * @param {(command: string) => void} options.onRun - Runs a command, and tells the page by itself how it goes.
 * @param {Function} [options.fetch]
 */
export function openPackages(root, { isTrusted, onRun, fetch = globalThis.fetch }) {
	const file = path.join(root, "package.json");
	const installedOf = name => { for (const x of parentsOf(root)) { const found = readJSON(path.join(x, "node_modules", name, "package.json"))?.version; if (found) return found; } };

	return {
		packages() {
			const has_file = fs.existsSync(file), pkg = readJSON(file);
			if (has_file && !pkg) throw problem("The package.json has a mistake.", 409);
			const listOf = (values, is_dev) => Object.entries(values ?? {}).filter(([x, y]) => NAME.test(x) && typeof y === "string").map(([name, wanted]) => ({ name, wanted, is_dev, installed: installedOf(name) }));
			return { manager: findManager(root), has_file, is_trusted: isTrusted(), list: [...listOf(pkg?.dependencies, false), ...listOf(pkg?.devDependencies, true)] };
		},

		/** The newest versions of the packages that aren't the newest ones. npm knows the registry of the project. */
		newerPackages: () => new Promise((resolve, reject) => execFile("npm outdated --json", { cwd: root, shell: true, timeout: 60000, maxBuffer: 1e7 }, (error, output) => {
			let found;
			try { found = JSON.parse(output || "{}"); } catch { /* it has said something else */ }
			if (!found || found.error) return reject(problem(`npm can't tell the newer versions${found?.error?.summary ? `: ${found.error.summary}` : "."}`, 502));
			resolve({ newer: Object.fromEntries(Object.entries(found).map(([name, x]) => [name, [x].flat()[0]]).filter(([, x]) => x.latest && x.latest !== x.current).map(([name, x]) => [name, x.latest])) });
		})),

		async searchPackages({ text }) {
			text = String(text ?? "").trim().replace(/(?<=.)@[^/]*$/, "").slice(0, 100);
			if (text.length < 2) return { found: [] };
			try {
				const response = await fetch(`https://registry.npmjs.org/-/v1/search?size=40&text=${encodeURIComponent(text)}`, { signal: AbortSignal.timeout(8000) });
				const { objects = [] } = await response.json();
				const all = objects.map(({ package: x }) => ({ name: String(x.name), version: String(x.version), description: String(x.description ?? "").slice(0, 200) })).filter(x => NAME.test(x.name));
				// The names that are like it first, as npm puts the ones that are used the most first
				const like = text.toLowerCase(), rank = ({ name }) => name === like ? 0 : name.startsWith(like) ? 1 : name.includes(like) ? 2 : 3;
				return { found: all.map(x => [rank(x), x]).sort(([a], [b]) => a - b).slice(0, 6).map(([, x]) => x) };
			}
			catch { return { found: [] }; } // the name can be written without it too
		},

		changePackages(change) {
			const command = commandFor(findManager(root), change), packages = path.join(root, "node_modules");
			if (fs.lstatSync(packages, { throwIfNoEntry: false })?.isSymbolicLink()) throw problem(`The folder node_modules is a link to ${fs.readlinkSync(packages)}. npm would take the link away, and everything in it would be missing here. Change the packages at that place, or remove the link first.`, 409);
			if (!fs.existsSync(file)) { // otherwise, npm takes the next one above this folder
				if (change.way !== "add") throw problem("There is no package.json yet.", 409);
				fs.writeFileSync(file, `${JSON.stringify({ name: path.basename(root).toLowerCase().replace(/[^a-z\d._-]+/g, "-").replace(/^[-._]+/, "") || "my-project", version: "0.1.0", private: true, type: "module" }, null, 2)}\n`);
			}
			onRun(command);
			return { command };
		},
	};
}
