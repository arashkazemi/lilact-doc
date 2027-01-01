/* The workflow that puts the site on GitHub Pages. See --github. */
import fs from "node:fs";
import path from "node:path";

const unix = x => x.split(path.sep).join("/");
const read = file => { try { return fs.readFileSync(file, "utf8"); } catch { return ""; } };
const has = (...names) => fs.existsSync(path.join(...names));
const quote = (text, is_simple, quoted) => is_simple.test(text) ? text : quoted(text);
const inShell = x => quote(String(x), /^[\w@%+=:,./-]+$/, x => `'${x.replaceAll("'", "'\\''")}'`);
const inYAML = x => quote(x, /^(?!.*(?:: | #))\w[\w ./@=+$%,&:-]*$/, JSON.stringify);

const INSTALL = { "package-lock.json": "npm ci", "npm-shrinkwrap.json": "npm ci", "pnpm-lock.yaml": "corepack enable && pnpm install --frozen-lockfile", "yarn.lock": "corepack enable && yarn install" };

function branchOf(root) { // the one of the repository, or the one that is open now
	const [, name = "main"] = `${read(path.join(root, ".git/refs/remotes/origin/HEAD"))}\n${read(path.join(root, ".git/HEAD"))}`.match(/^ref: refs\/(?:remotes\/origin|heads)\/(\S+)/m) ?? [];
	return name;
}

/**
 * Writes `.github/workflows/docs.yml`, that makes the site again after every push and puts it on GitHub Pages.
 *
 * @param {object} project - From `findProject`.
 * @param {object} [given] - The options that are only given in the command. The workflow gives them too.
 * @returns {{ file: string, branch: string, settings?: string, address?: string }} Where it is, and the pages on GitHub.
 */
export function writeWorkflow({ root, out, repository, options: { url } = {} }, given = {}) {
	let top = root;
	while (!has(top, ".git") && path.dirname(top) !== top) top = path.dirname(top);
	if (!has(top, ".git")) throw new Error(`${root} isn't in a git repository. Begin one with "git init".`);
	const file = path.join(top, ".github/workflows/docs.yml");
	if (fs.existsSync(file)) throw new Error(`${unix(path.relative(root, file))} is already there.`);

	const branch = branchOf(top), steps = [];
	const step = (command, folder) => steps.push(`      - run: ${inYAML(command)}${folder === top ? "" : `\n        working-directory: ${inYAML(unix(path.relative(top, folder)))}`}`);

	// The packages are installed where their lock file is, that can be above the folder of this package
	let pkg = {}, lock, holder = root;
	try { pkg = JSON.parse(read(path.join(root, "package.json"))); } catch { /* a folder of texts */ }
	while (!(lock = Object.keys(INSTALL).find(x => has(holder, x))) && holder !== top) holder = path.dirname(holder);
	if (has(root, "package.json")) step(INSTALL[lock] ?? "npm install", lock ? holder : root);

	const { version } = JSON.parse(read(new URL("../package.json", import.meta.url)));
	const is_installed = ["dependencies", "devDependencies"].some(x => pkg[x]?.["lilact-doc"] || pkg[x]?.lilact);
	const options = Object.entries(given).flatMap(([name, x]) => x === true ? `--${name}` : x === false ? `--no-${name}` : [x].flat().map(x => `--${name} ${inShell(x)}`));
	step([is_installed ? "npx lilact-doc" : `npx --yes lilact-doc@${version.replace(/\.\d+$/, "")}`, ...options, ...url ? [] : ["--url \"${{ steps.site.outputs.base_url }}\""]].join(" "), root);

	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, `# Puts the documentation on GitHub Pages after every push. It was made by "npx lilact-doc --github", and can be changed.
# In the settings of the repository, the source of "Pages" should be "GitHub Actions".
name: Documentation
on:
  push:
    branches: [${JSON.stringify(branch)}]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  docs:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: \${{ steps.pages.outputs.page_url }}
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
${url ? "" : `      - uses: actions/configure-pages@v6 # knows the address of the site
        id: site
`}${steps.join("\n")}
      - uses: actions/upload-pages-artifact@v5
        with:
          path: ${inYAML(unix(path.relative(top, out)))}
      - uses: actions/deploy-pages@v5
        id: pages
`);

	const [, owner, name] = repository?.url.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)$/) ?? [];
	const site = owner && `${owner.toLowerCase()}.github.io`;
	return { file, branch, ...owner && { settings: `${repository.url}/settings/pages`, address: `https://${site}/${name.toLowerCase() === site ? "" : `${name}/`}` } };
}
