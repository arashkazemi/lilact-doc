import type { Doc } from "./index.js";

export interface Heading { id: string; text: string; level: number }

export interface DocEditorProps {
	/** The Markdown text. If it is changed from outside, the editor takes it, and it can be undone. */
	value?: string;
	/** Only the first text. */
	defaultValue?: string;
	onChange?(text: string): void;
	/** With Ctrl+S, and when the text is left after changes. */
	onSave?(text: string): void;
	/** The path of the text in its project. The links and the pictures begin from it. */
	path?: string;
	/** From `readDoc`. Then the names of the code can be linked with `[[`. */
	doc?: Doc;
	/** Keeps a picture that is dropped or pasted, and gives its path. */
	onAddFile?(file: File): Promise<string>;
	/** Follows a link, that is opened with Ctrl and a click or with its bar. Without it, a new tab is opened. */
	onOpenLink?(address: string): void;
	/** The address where a picture of the project can be loaded from. */
	assetOf?(path: string): string;
	/** The source of a template of your own, like "Code.jsx", or of "style.css". */
	theme?(name: string): string | undefined;
	/** The ones of the system are used if it isn't given. */
	colors?: "light" | "dark";
	math?: boolean;
	readOnly?: boolean;
	autoFocus?: boolean;
	placeholder?: string;
	onHeadings?(headings: Heading[]): void;
	/** The address of the folder of lilact-doc, for its fonts. */
	assets?: string;
	editorRef?: { current: Editor | null } | ((editor: Editor | null) => void);
	className?: string;
	style?: object;
}

/** Edits a Markdown text in its finished look. */
export function DocEditor(props: DocEditorProps): any;
/** Shows a Markdown text. */
export function DocView(props: DocEditorProps): any;

export interface Chunk { id: number; kind: string; begin: number; end: number; source: string }

/** What the editor does with a text, without a page. */
export class Editor {
	constructor(text?: string, options?: { math?: boolean; tags?: boolean; onChange?(text: string): void });
	readonly text: string;
	readonly chunks: Chunk[];
	readonly active: { id: number; begin: number; value: string; selection: [number, number] } | null;
	readonly can_undo: boolean;
	readonly can_redo: boolean;
	subscribe(listener: () => void): () => void;
	open(id: number, begin?: number, end?: number): void;
	close(): void;
	replace(text: string): void;
	input(value: string, begin?: number, end?: number): void;
	paste(text: string): void;
	wrap(before: string, after?: string): void;
	turnInto(kind: string): void;
	insertAfter(id: number | undefined, text?: string, begin?: number, end?: number): void;
	change(id: number, text: string): void;
	move(id: number, before?: number): void;
	remove(...ids: number[]): void;
	undo(): boolean;
	redo(): boolean;
	readonly properties: Record<string, string | boolean>;
	setProperty(name: string, value: string | boolean | undefined): void;
}
