/*
	The assistant in the panel: connecting a model, the conversation, and what it is doing.
*/

import Lilact from "lilact";
import { Icon } from "../edit/icons.jsx";
import { createTools } from "../edit/tools.js";
import { guardTools, LIMITS } from "./guard.js";
import { beginLogin, cleanAddress, connection, finishLogin, listModels, OPENROUTER } from "./provider.js";
import { forgetResults, rulesFor, runAssistant } from "./run.js";

const { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } = Lilact;

const STEPS = {
	overview: () => "Looked at the project", search: x => `Searched for ${x.text}`, read: x => `Read ${x.name}`, source: x => `Looked at the code of ${x.name}`, check: x => `Checked ${x.name ?? "everything"}`,
	try_example: () => "Ran an example", describe: x => `Proposed a text for ${x.name}`, edit_page: x => `Proposed changes of ${x.path}`, create_page: x => `Proposed the page ${x.path}`,
};

class Assistant {
	#listeners = new Set;
	version = 0;
	log = []; // { who: "person" | "model" | "step" | "problem" | "question" | "sent", text }
	is_running = false;
	cost = 0;
	tokens = 0;
	#messages = [];
	#last = { targets: [] }; // the request before: its text, its scope, and what was proposed
	#stop;

	constructor(app) { this.app = app; this.connection = connection.get(); }
	subscribe = listener => { this.#listeners.add(listener); return () => this.#listeners.delete(listener); };
	tell() { this.version++; for (const x of this.#listeners) x(); }

	connect(values) { connection.set(values); this.connection = connection.get() ?? values; this.tell(); this.app.tell(); }
	disconnect() { this.stop(); connection.forget(); this.connection = undefined; this.tell(); this.app.tell(); }

	stop() { this.#stop?.abort(new Error("It was stopped.")); }
	clear() { this.stop(); this.#messages = []; this.#last = { targets: [] }; this.log = []; this.tell(); }

	/** How often it can use a tool for one request. */
	get actions() { return Math.min(200, Math.max(1, Math.trunc(this.app.options.assistant?.actions) || LIMITS.actions)); }

	// It wants to propose something that wasn't asked for
	#askMore = ({ title }) => new Promise((resolve, reject) => {
		const step = this.log.at(-1)?.is_busy ? this.log.pop() : undefined; // it isn't made yet
		const { signal } = this.#stop, question = { who: "question", text: `It also wants to write about ${title}. You didn't ask for this.` };
		const end = () => { signal.removeEventListener("abort", stop); delete question.answer; this.tell(); };
		const stop = () => { end(); reject(signal.reason); };
		question.answer = (value, text) => { question.text += ` ${text}`; if (value && step) this.log.push(step); end(); resolve(value); };
		signal.addEventListener("abort", stop);
		this.log.push(question);
		this.tell();
	});

	/** `scope` is what the request is about, if a button tells it. See `guardTools`. */
	async send(text, { scope, is_more = false } = {}) {
		if (!this.connection || this.is_running) return;
		const { app } = this, page = app.pageNow();
		if (!is_more) { forgetResults(this.#messages); this.log.push({ who: "person", text }); }
		const { request, scope: wanted } = is_more ? this.#last : { request: text, scope };
		const sent = { who: "sent", list: [], letters: 0 };
		this.can_go_on = false;
		this.is_running = true;
		this.#stop = new AbortController;
		this.tell();
		let own, targets;
		try {
			const system = { role: "system", content: rulesFor(await app.host.readDoc(), app.options.assistant?.instructions) };
			if (this.#messages.length) this.#messages[0] = system; else this.#messages.push(system);
			this.#messages.push({ role: "user", content: `${text}${page && !is_more ? `\n\n(The person is looking at ${page}.)` : ""}` });
			const guarded = guardTools(createTools(app.host), {
				readDoc: app.host.readDoc, request, scope: wanted, earlier: this.#last.targets, askMore: this.#askMore,
				onSent: ({ name, args, letters }) => { sent.letters += letters; const what = STEPS[name]?.(args) ?? name; if (!sent.list.includes(what)) sent.list.push(what); },
			});
			({ targets } = guarded);
			const result = await runAssistant({
				connection: this.connection, messages: this.#messages, tools: guarded.tools, signal: this.#stop.signal, actions: this.actions,
				onEvent: ({ text, message, call, name, args, result, usage }) => {
					if (text !== undefined) { if (!own) this.log.push(own = { who: "model" }); own.text = text; }
					if (message) own = undefined;
					if (usage) { this.tokens += usage.total_tokens ?? 0; this.cost += Number(usage.cost) || 0; }
					if (call && result === undefined) this.log.push({ who: "step", call, text: STEPS[name]?.(args) ?? name, is_busy: true });
					else if (call) { const step = this.log.find(x => x.call === call); if (step) Object.assign(step, { is_busy: false, is_wrong: result.startsWith("Error") }); }
					this.tell();
				},
			});
			this.can_go_on = result === "long";
			if (this.can_go_on) this.log.push({ who: "step", text: `It has used its ${this.actions} actions for this request.` });
		}
		catch (error) { this.log.push(this.#stop.signal.aborted ? { who: "step", text: "Stopped" } : { who: "problem", text: error.message }); this.can_go_on = this.#messages.length > 2; }
		for (const x of this.log) x.is_busy = false;
		if (sent.list.length) this.log.push(sent);
		this.#last = { request, scope: wanted, targets: [...is_more || !targets?.size ? this.#last.targets : [], ...targets ?? []] };
		this.is_running = false;
		this.tell();
	}
}

/**
 * Makes the assistant of a page. If the person comes back from OpenRouter, it is connected then.
 *
 * @internal
 */
export async function startAssistant(app) {
	const assistant = new Assistant(app);
	try { assistant.connection = await finishLogin() ?? assistant.connection; }
	catch (error) { assistant.log.push({ who: "problem", text: error.message }); }
	return assistant;
}

const useAssistant = x => { useSyncExternalStore(x.subscribe, () => x.version, () => x.version); return x; };

/** @internal */
export function AssistantView({ app, assistant }) {
	const { log, connection, is_running, can_go_on } = useAssistant(assistant), end = useRef(null);
	useLayoutEffect(() => { const box = end.current?.closest(".panel-text"); if (log.length && box && box.scrollHeight - box.scrollTop - box.clientHeight < 240) box.scrollTop = box.scrollHeight; });
	if (!connection) return <><Log log={log}/><Connect assistant={assistant} wanted={app.options.assistant?.model}/></>;
	return <>
		{!log.length && <section className="assistant-hint"><p>It reads your pages and your code, runs its examples, and proposes texts. You decide about each of them.</p></section>}
		<Log log={log}/>
		{can_go_on && !is_running && <button type="button" className="plain" onClick={() => assistant.send("Go on.", { is_more: true })}>Go on</button>}
		<span ref={end}/>
	</>;
}

const sizeOf = letters => letters < 1000 ? `${letters} letters` : `${(letters / 1000).toFixed(1)} thousand letters`;

const Entry = ({ who, text, is_busy, is_wrong, answer, list, letters }) => who === "sent"
	? <details className="is-sent"><summary>{sizeOf(letters)} of your project were sent</summary><ul>{list.map(x => <li key={x}>{x}</li>)}</ul></details>
	: <>
		<p className={`is-${who}${is_busy ? " is-busy" : ""}${is_wrong ? " is-wrong" : ""}`} dir="auto">{text}{who === "step" && is_wrong && ": this didn't work"}</p>
		{answer && <div className="answers" role="group" aria-label={text}>
			<button type="button" onClick={() => answer(true, "You allowed it.")}>Allow</button>
			<button type="button" onClick={() => answer("everything", "You allowed everything for this request.")}>Allow everything</button>
			<button type="button" className="main" onClick={() => answer(false, "You didn't allow it.")}>No</button>
		</div>}
	</>;

const Log = ({ log }) => log.length > 0 && <div className="log" role="log" aria-label="The conversation">{log.map((x, i) => <Entry key={i} {...x}/>)}</div>;

function Connect({ assistant, wanted = "" }) {
	const [models, setModels] = useState([]), [problem, setProblem] = useState(), [is_kept, setKept] = useState(false), [is_own, setOwn] = useState(false);
	const load = async (address, key) => { try { setModels(await listModels({ address, key })); } catch { /* the name can still be written */ } };
	const act = action => async event => { event.preventDefault(); setProblem(); try { await action(Object.fromEntries(Object.entries(Object.fromEntries(new FormData(event.currentTarget))).map(([x, y]) => [x, String(y).trim()]))); } catch (error) { setProblem(error.message); } };
	const Model = ({ onFocus }) => <label>Model<input name="model" defaultValue={wanted} list="assistant-models" required autoComplete="off" spellCheck="false" className="is-code" onFocus={onFocus}/></label>;
	return <section className="connect">
		<h3>Connect a model</h3>
		<p>What the assistant reads, like your texts and your code, is sent to the provider that you choose. It is sent from this page, and it ends when you close it.</p>
		{!is_own ? <form onSubmit={act(async ({ model }) => { await beginLogin({ is_kept, model }); })}>
			{Model({ onFocus: () => models.length || load(OPENROUTER) })}
			<button className="main">Connect to OpenRouter</button>
		</form> : <form onSubmit={act(async ({ address, key, model }) => {
			const value = { address: cleanAddress(address), key, model, is_kept };
			await listModels(value).catch(error => { if (/key/.test(error.message)) throw error; }); // some have no list
			assistant.connect(value);
		})}>
			<label>Address<input name="address" required placeholder="https://openrouter.ai/api/v1" autoComplete="off" spellCheck="false" className="is-code" onBlur={event => { try { load(cleanAddress(event.target.value)); } catch { /* it isn't finished */ } }}/></label>
			<label>Key<input name="key" type="password" autoComplete="off" spellCheck="false" className="is-code"/></label>
			{Model({})}
			<button className="main">Connect</button>
		</form>}
		<datalist id="assistant-models">{models.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</datalist>
		<label className="check"><input type="checkbox" checked={is_kept} onChange={event => setKept(event.target.checked)}/>Remember it in this browser</label>
		<button type="button" className="plain" onClick={() => { setProblem(); setModels([]); setOwn(!is_own); }}>{is_own ? "Use OpenRouter" : "Use a key or another address"}</button>
		{problem && <p className="problem" role="alert">{problem}</p>}
	</section>;
}

/** @internal */
export function AssistantInput({ app, assistant }) {
	const { connection, is_running, cost, tokens } = useAssistant(assistant), [text, setText] = useState(""), ref = useRef(null);
	useEffect(() => { if (app.asked) { setText(app.asked); app.asked = undefined; ref.current?.focus(); } });
	if (!connection) return null;
	const send = () => { if (!text.trim() || is_running) return; assistant.send(text.trim()); setText(""); };
	return <form className="assistant-input" onSubmit={event => { event.preventDefault(); send(); }}>
		<textarea ref={ref} aria-label="What should be written?" placeholder="What should be written?" rows={Math.min(8, Math.max(2, text.split("\n").length))} value={text} onChange={event => setText(event.target.value)}
			onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); send(); } }}/>
		<div>
			<span title={`${tokens} tokens`}>{connection.model}{cost > 0 && `, $${cost.toFixed(cost < 0.1 ? 3 : 2)}`}</span>
			<button type="button" className="plain" onClick={() => assistant.disconnect()}>Disconnect</button>
			{is_running ? <button type="button" className="main" onClick={() => assistant.stop()}>Stop</button> : <button className="main" disabled={!text.trim()}>Send</button>}
		</div>
	</form>;
}
