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

/** Tells a model how to write a documentation. */
export const RULES: string;
/** Lets a model work with the tools. The messages are continued in place. It is "long" if it has to go on after many steps. */
export function runAssistant(options: {
	connection: { address: string; model: string; key?: string };
	messages: Message[];
	tools: AssistantTool[];
	signal?: AbortSignal;
	onEvent?(event: AssistantEvent): void;
	steps?: number;
}): Promise<"done" | "long">;
