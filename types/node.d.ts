import type { Check } from "./index.js";
export * from "./index.js";

/** The options of `lilact-doc.json`. The README explains them. */
export interface Options {
	out?: string;
	name?: string;
	description?: string;
	entryPoints?: string | string[];
	entryPointStrategy?: "resolve" | "expand";
	readme?: string | false;
	pages?: string | string[] | false;
	exclude?: string | string[];
	excludeNotDocumented?: boolean;
	sort?: "kind" | "name" | "source";
	theme?: string;
	customCss?: string | string[];
	icon?: string;
	/** The address of the site. With it, the site has a `sitemap.xml`, and each page its canonical address. */
	url?: string;
	head?: string;
	lang?: string;
	links?: Record<string, string>;
	repository?: string | false;
	gitRevision?: string;
	sourceLinkTemplate?: string;
	disableSources?: boolean;
	editLinks?: boolean;
	includeVersion?: boolean;
	code?: boolean;
	math?: boolean;
	search?: boolean;
	/** The pages as Markdown too, with a list of them in `llms.txt`. */
	llms?: boolean;
	pwa?: boolean;
	live?: boolean;
	editor?: boolean;
	/** `false` for none. In a published site, it is only there with `true` or `published`. */
	assistant?: boolean | { model?: string; instructions?: string; actions?: number; published?: boolean };
	libraries?: Record<string, string>;
	config?: string;
	/** What `--edit --files` starts beside it, or `false`. Otherwise it is a script of the package.json, like `watch`. */
	bundler?: string | false;
	/** The page of the project itself, that `--edit --files` can show: an HTML file or an address. */
	app?: string | false;
}

export interface Project { root: string; out: string; name: string; options: Options; entries: string[]; pages: string[] }
type SiteFile = string | { copy: string };

/** Finds what there is to document in a folder. */
export function findProject(folder: string, options?: Options): Project;
/** Makes the files of the site, without writing them. */
export function makeSite(project: Project, options?: { warn?: (message: string) => void; is_watching?: boolean; is_editing?: boolean }): { files: Map<string, SiteFile>; doc: import("./index.js").Doc; check(): Check };
/** Writes them, and removes the ones that were written before and aren't needed any more. */
export function writeSite(project: Project, files: Map<string, SiteFile>): void;
/** Copies an original template into the folder of your own ones. Returns its path. */
export function ejectTemplate(project: Project, name: string): string;
/** Writes the workflow that puts the site on GitHub Pages. The options are the ones that it should give to the command. */
export function writeWorkflow(project: Project, options?: Record<string, unknown>): { file: string; branch: string; settings?: string; address?: string };
/** The files of a folder that the editor can read and write. */
export interface ProjectFiles {
	read(options: { path: string }): { text: string | null };
	write(options: { path: string; text: string; version?: string | null }): object;
	remove(options: { path: string; version?: string | null }): object;
	rename(options: { path: string; to: string; version?: string | null }): object;
	add(options: { path: string; content: string }): { path: string };
	find(options: { name: string }): { found: Array<{ path: string; line: number; text: string }> };
	/** Only with `is_whole`. */
	list(): { files: string[]; templates?: { folder: string; files: Record<string, string> } };
	check(options: { path: string; text: string }): Promise<{ problems: Array<{ message: string; line?: number; column?: number }> }>;
	picture(path: string): string | undefined;
}
/** With `is_whole`, it is every text file of the project, except secrets and what git ignores. `theme` and `originals` are the folders of the templates. */
export function openFiles(folder: string, options?: { is_whole?: boolean; findApp?: () => Promise<{ address: string } | { port: number; start: string } | undefined>; theme?: string; originals?: string }): ProjectFiles;
/** Shows the files to this computer. With `files`, the pages can change the project. */
export function serve(getFiles: () => Map<string, SiteFile>, port?: number, files?: ProjectFiles, onChange?: (path: string) => void | Promise<void>, onToken?: (token: string) => void, options?: { /** In milliseconds, two hours if it isn't given. */ token_time?: number }): Promise<{ address: string; readonly token?: string; reload(): void; /** Sends something to the open pages. */ tell(name: string, value: unknown): void; close(): void }>;
/** The folder of the original templates. */
export const THEME: string;
/** The command that makes a project again after changes. */
export function findBundler(root: string, wanted?: string | false): string | undefined;
export function startBundler(command: string, root: string, onState: (state: { command: string; state: "running" | "done" | "wrong" | "ended"; output: string }) => void): { again(): void; stop(): void };
/** Calls a function after the files of a folder are changed. */
export function watch(root: string, out: string, callback: () => void): (() => void) & { skip(): void };
