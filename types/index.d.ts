/** Gives the source of a file, or `undefined` if there is none. It is the same kind of function that Lilact uses. */
export type Resolver = (path: string) => string | undefined;

export type Kind = "component" | "hook" | "function" | "class" | "constant" | "type";

/** What a function takes, or what is in a type. */
export interface Member {
	name: string;
	type?: string;
	description?: string;
	default?: string;
	optional?: boolean;
	deprecated?: string | true;
	members?: Member[];
}

/** Something that a module exports. */
export interface Entry {
	id: string;
	name: string;
	kind: Kind;
	/** The first sentence of the comment. */
	summary: string;
	/** The whole comment, in Markdown. */
	text: string;
	/** Its address in the site. */
	href: string;
	source: { path: string; line: number };
	signatures?: { params: Member[]; returns?: string; returns_description?: string }[];
	members?: Member[];
	category?: string;
	deprecated?: string | true;
	module: Module;
}

/** A file of the code. */
export interface Module {
	id: string;
	name: string;
	path: string;
	href: string;
	entries: Entry[];
}

/** A Markdown file. */
export interface Page {
	path: string;
	title: string;
	label: string;
	href: string;
	/** The folder that it is in, or an empty text. */
	folder: string;
	/** What is between the lines of `---` at its beginning. */
	front: Record<string, string | boolean>;
}

/** A Markdown text that is parsed. Give it to the template `Markdown`. */
export interface MarkdownDocument { blocks: object[]; path?: string }

/** Everything that is known about a project. The templates draw it. */
export interface Doc {
	name: string;
	version?: string;
	description?: string;
	pages: Page[];
	modules: Module[];
	/** What couldn't be read. */
	warnings: string[];
	/** All the names that the code exports, also the ones without an entry. `*` stands for the ones of a package that can't be read. */
	exported: Set<string>;
	/** Finds what is documented with a name, like `Button` or `Store.close`. */
	find(name: string): Entry | { href: string; kind: string; name: string } | undefined;
	/** Parses a Markdown text. The path is of the file that it comes from, for its links. */
	parse(markdown: string, path?: string): MarkdownDocument;
}

export interface ReadOptions {
	resolver: Resolver;
	/** The files that others import. What they export is documented, also if it comes from other files. */
	entries?: string[];
	/** The Markdown files. A resolver can't tell which files there are. */
	pages?: string[];
	/** The Markdown file of the first page. */
	readme?: string;
	name?: string;
	/** The name that the package is imported by, if it isn't the same as `name`. */
	package_name?: string;
	version?: string;
	description?: string;
	repository?: { url: string; folder?: string; branch?: string };
	/** Whether `$` begins a formula. */
	math?: boolean;
	sort?: "kind" | "name" | "source";
	excludeNotDocumented?: boolean;
	isExcluded?: (path: string) => boolean;
	warn?: (message: string) => void;
}

export function readDoc(options: ReadOptions): Doc;

/** The pages with their sections, and the modules with their entries, as plain data. */
export interface DocIndex {
	name: string;
	pages: { path: string; title: string; label: string; href: string; folder: string; order: number; is_home: boolean; is_hidden: boolean; headings: { id: string; text: string; level: number }[] }[];
	modules: { name: string; path: string; href: string; entries: { id: string; name: string; kind: Kind; href: string }[] }[];
	names: [string, { href: string; kind: string }][];
}
export function createIndex(doc: Doc): DocIndex;

export interface Problem {
	/** The name that it is about, if it isn't about a page. */
	name?: string;
	path: string;
	line?: number;
	/** Its place in the site. */
	href: string;
	message: string;
	/** Something is wrong, like a link that leads nowhere. */
	is_wrong?: boolean;
	/** Something isn't described. */
	is_missing?: boolean;
	/** It can be left as it is, like a type without a text. */
	is_minor?: boolean;
	/** The parameters or props without a text. */
	params?: string[];
}
/** The numbers are for the components, the hooks, the functions and the classes. */
export interface Check { problems: Problem[]; described: number; count: number }
/** Finds what isn't described, and what is wrong. The links to files are only checked with `hasFile`. */
export function checkDoc(doc: Doc, options?: { hasFile?(path: string): boolean }): Check;

export interface SiteFiles {
	/** Gives the source of an original template, like the files of `lilact-doc/theme`. */
	base: Resolver;
	/** Gives the source of a template of your own. */
	theme?: Resolver;
}

export interface SiteOptions {
	/** Draws a formula in another way than KaTeX. Returns HTML. */
	drawMath?: (formula: string, is_block: boolean) => string;
	search?: boolean;
	live?: boolean;
	pwa?: boolean;
	/** Whether the site can be edited. */
	editor?: boolean;
	links?: Record<string, string>;
	lang?: string;
	/** HTML for the head of every page. */
	head?: string;
	[name: string]: unknown;
}

/** Draws the pages. Nothing is written. */
export function drawSite(doc: Doc, files: SiteFiles, options?: SiteOptions): {
	files: Map<string, string>;
	/** The pictures and the other files that the pages use. */
	assets: Set<string>;
	has_math: boolean;
	is_live: boolean;
};

export interface SearchItem { n: string; k: string; h: string; p?: string; s?: string; t?: string }

/** Makes the list that `search` looks into. */
export function searchItems(doc: Doc): SearchItem[];

/** Finds the words in the names, the headings and the texts. Small mistakes are forgiven. */
export function search(items: SearchItem[], query: string, kind?: string, limit?: number): SearchItem[];

/** The colors of a code: its parts, with their kinds. */
export function highlight(code: string, language?: string): { text: string; kind?: string }[];

export function parseMarkdown(text: string, options?: { math?: boolean }): MarkdownDocument;

export const KINDS: Record<Kind, string>;

/** For the templates: the documentation, the current page and the functions that make addresses. */
export function useSite(): {
	doc: Doc;
	options: SiteOptions;
	page: { href: string; label: string };
	/** The address of a page or a file of the site, from the current page. */
	url(path: string): string;
};

/** For the templates: HTML that is used as it is. */
export function Raw(props: { html: string }): any;

/** For the templates: marks the text of an entry, a module or a Markdown file, so it can be edited. */
export function Editable(props: { of: object; children?: any }): any;
