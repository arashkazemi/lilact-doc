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
	pwa?: boolean;
	live?: boolean;
	libraries?: Record<string, string>;
	config?: string;
}

export interface Project { root: string; out: string; name: string; options: Options; entries: string[]; pages: string[] }
type SiteFile = string | { copy: string };

/** Finds what there is to document in a folder. */
export function findProject(folder: string, options?: Options): Project;
/** Makes the files of the site, without writing them. */
export function makeSite(project: Project, options?: { warn?: (message: string) => void; is_watching?: boolean }): { files: Map<string, SiteFile>; doc: import("./index.js").Doc };
/** Writes them, and removes the ones that were written before and aren't needed any more. */
export function writeSite(project: Project, files: Map<string, SiteFile>): void;
/** Copies an original template into the folder of your own ones. Returns its path. */
export function ejectTemplate(project: Project, name: string): string;
/** Shows the files to this computer. */
export function serve(getFiles: () => Map<string, SiteFile>, port?: number): Promise<{ address: string; reload(): void; close(): void }>;
/** Calls a function after the files of a folder are changed. */
export function watch(root: string, out: string, callback: () => void): () => void;
