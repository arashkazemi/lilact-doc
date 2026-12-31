import type { Doc } from "./index.js";

/** A change of one text: a page, the comment of something, or the comment at the beginning of a file. */
export interface Edit {
	path: string;
	target: { page: true } | { entry: string; member?: string } | { module: string };
	/** The text as it was. Without it, the file is new. */
	before?: string;
	after: string;
}
export interface Proposal {
	/** There is one for each thing. A newer one with the same `id` takes the place of the older one. */
	id: string;
	title: string;
	href?: string;
	edits: Edit[];
	/** Its examples were tried, and they run. */
	is_tried?: boolean;
	is_new?: boolean;
}

/** What the tools work with. */
export interface Host {
	/** The documentation as it is now. */
	readDoc(): Promise<Doc> | Doc;
	read(path: string): Promise<string | undefined>;
	/** Where a name is used. */
	find?(name: string): Promise<{ path: string; line: number; text: string }[]>;
	/** Runs an example where it can't do any harm. Without it, the examples aren't tried. */
	tryExample?(code: string, options: { signal?: AbortSignal }): Promise<{ text?: string; error?: { message: string; line?: number } }>;
	/** Takes a proposal. Nothing is written by the tools. */
	propose(proposal: Proposal): Promise<void> | void;
	/** The ones that aren't accepted or refused yet. */
	getProposals?(): Proposal[];
}

export interface AssistantTool {
	name: string;
	description: string;
	/** A JSON Schema. */
	parameters: object;
	/** Whether it proposes something. The other ones only read. */
	is_proposal?: boolean;
	run(args: object, options?: { signal?: AbortSignal }): Promise<string>;
}
export function createTools(host: Host): AssistantTool[];

/** The new texts of the files. It fails with `is_old` if a text isn't the one of the proposal any more. */
export function applyProposal(proposal: Proposal, host: Pick<Host, "readDoc" | "read">): Promise<Map<string, string>>;

export interface Message { role: "system" | "user" | "assistant" | "tool"; content: string; tool_calls?: object[]; tool_call_id?: string }
export type AssistantEvent =
	| { text: string }
	| { message: Message }
	| { usage: { total_tokens?: number; cost?: number } }
	| { call: string; name: string; args: object; result?: undefined }
	| { call: string; name: string; args: object; result: string };

/** Tells a model how to write a documentation, and to do only what is asked. */
export const RULES: string;
/** The rules, with what the model has to know about the project, and the own rules of the project. */
export function rulesFor(doc: Doc, instructions?: string): string;

/** How many actions one request can have, and how many letters of the project can be read for it. */
export const LIMITS: { actions: number; letters: number };
/** The names and pages that a request is about, as `name:Button`, `file:src/index.ts` and `page:docs/start.md`. */
export function mentionedIn(doc: Doc, request: string): Set<string>;
/** Keeps a model to one request: it can only propose what is asked for, and read a limited amount. `targets` has what was proposed. */
export function guardTools(tools: AssistantTool[], options: {
	readDoc(): Promise<Doc> | Doc;
	request: string;
	/** What the request is about, if it is known. By default it is found in the text. */
	scope?: "everything" | Iterable<string>;
	/** What the requests before it were about. It counts if this one names nothing. */
	earlier?: Iterable<string>;
	/** Asks the person about something else. Without it, the answer is no. */
	askMore?(target: { id: string; title: string }): Promise<boolean | "everything">;
	letters?: number;
	onSent?(event: { name: string; args: object; letters: number }): void;
}): { tools: AssistantTool[]; targets: Set<string> };

/** Lets a model work with the tools. The messages are continued in place. It is "long" if it has no actions left. */
export function runAssistant(options: {
	connection: { address: string; model: string; key?: string };
	messages: Message[];
	tools: AssistantTool[];
	signal?: AbortSignal;
	onEvent?(event: AssistantEvent): void;
	/** How often it can use a tool, 30 by default. */
	actions?: number;
	steps?: number;
}): Promise<"done" | "long">;
