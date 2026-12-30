/*
	The connection to a model. The page talks to the provider by itself, so the server of the project never sees the key.

	All of the addresses understand the Chat Completions of OpenAI, as OpenRouter, Ollama and most of the others do.
*/

export const OPENROUTER = "https://openrouter.ai/api/v1";

const NAME = "lilact-doc-assistant";
// These answer to a page only if it says that the key is the own one of the person
const MORE_HEADERS = { "https://api.anthropic.com": { "anthropic-dangerous-direct-browser-access": "true" } };
const headersFor = (address, key) => ({ ...key && { Authorization: `Bearer ${key}` }, ...MORE_HEADERS[new URL(address).origin] });

const read = storage => { try { return JSON.parse(storage().getItem(NAME) ?? "null") ?? undefined; } catch { /* it isn't allowed, or it is something else */ } };

/** The connection: `address`, `key`, `model` and `is_kept`. It is forgotten when the tab is closed, if it shouldn't be kept. */
export const connection = {
	get: () => read(() => sessionStorage) ?? read(() => localStorage),
	set({ is_kept, ...value }) {
		connection.forget();
		try { (is_kept ? localStorage : sessionStorage).setItem(NAME, JSON.stringify({ ...value, is_kept })); } catch { /* then it is only for this page */ }
	},
	forget() { for (const x of [() => sessionStorage, () => localStorage]) try { x().removeItem(NAME); } catch { /* as above */ } },
};

/** Checks an address. A key is never sent without encryption to another computer. */
export function cleanAddress(text) {
	let url;
	try { url = new URL(/^[a-z]+:\/\//i.test(text.trim()) ? text.trim() : `${/^(?:localhost|127\.|\[::1\])/.test(text.trim()) ? "http" : "https"}://${text.trim()}`); } catch { throw new Error("This isn't an address."); }
	if (url.protocol !== "https:" && !(url.protocol === "http:" && /^(?:localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname))) throw new Error("The address should begin with https, as the key and your texts are sent to it. Only this computer can do without it.");
	if (url.username || url.password) throw new Error("The address can't have a password in it.");
	return `${url.origin}${url.pathname.replace(/\/+$/, "").replace(/\/chat\/completions$/, "")}`;
}

/* Connecting to OpenRouter without copying a key: it asks the person, and comes back with a code that only this tab can change into a key */
const encode = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const LOGIN = `${NAME}-login`;

export async function beginLogin({ is_kept, model, from = location.href }) {
	const verifier = encode(crypto.getRandomValues(new Uint8Array(48))), state = encode(crypto.getRandomValues(new Uint8Array(16)));
	const challenge = encode(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
	sessionStorage.setItem(LOGIN, JSON.stringify({ verifier, state, is_kept, model }));
	const back = new URL(from);
	back.hash = "";
	back.search = "";
	const url = new URL("https://openrouter.ai/auth");
	for (const [x, value] of Object.entries({ callback_url: back.href, code_challenge: challenge, code_challenge_method: "S256", key_label: "lilact-doc", state })) url.searchParams.set(x, value);
	location.assign(url);
}

/** Takes the key, if the page is opened by OpenRouter after {@link beginLogin}. */
export async function finishLogin() {
	const query = new URL(location.href).searchParams, code = query.get("code");
	let begun;
	try { begun = JSON.parse(sessionStorage.getItem(LOGIN) ?? "null"); } catch { /* it isn't allowed */ }
	if (!begun) return;
	sessionStorage.removeItem(LOGIN);
	if (!code) return;
	history.replaceState(null, "", location.pathname); // the code shouldn't stay in the history. Without our verifier it is of no use
	if (query.has("state") && query.get("state") !== begun.state) throw new Error("OpenRouter answered to another page, so it isn't connected. Try it again.");
	const response = await fetch(`${OPENROUTER}/auth/keys`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, code_verifier: begun.verifier, code_challenge_method: "S256" }) });
	const { key } = await response.json().catch(() => ({}));
	if (!response.ok || !key) throw new Error("OpenRouter gave no key. Try it again.");
	connection.set({ address: OPENROUTER, key, model: begun.model, is_kept: begun.is_kept });
	return connection.get();
}

/** The names of the models that can use tools, as far as the provider tells it. */
export async function listModels({ address, key }) {
	const response = await fetch(`${address}/models`, { headers: headersFor(address, key), credentials: "omit", referrerPolicy: "no-referrer" });
	if (!response.ok) throw new Error(await problemOf(response));
	const { data } = await response.json();
	return (data ?? []).filter(x => !x.supported_parameters || x.supported_parameters.includes("tools")).map(x => ({ id: String(x.id), name: x.name ? String(x.name) : undefined })).sort((a, b) => a.id.localeCompare(b.id));
}

async function problemOf(response) {
	const text = await response.text().catch(() => "");
	let message;
	try { const x = JSON.parse(text); message = x.error?.message ?? x.error ?? x.message; } catch { /* it isn't JSON */ }
	const own = { 401: "The key isn't accepted.", 402: "There is no credit left at the provider.", 403: "The provider refuses this.", 404: "The provider doesn't know this model or address.", 429: "The provider has too many requests now." }[response.status] ?? `The provider answers with the error ${response.status}.`;
	return `${own}${typeof message === "string" ? ` It says: ${message.slice(0, 300)}` : ""}`;
}

const wait = (time, signal) => new Promise((resolve, reject) => {
	const timeout = setTimeout(resolve, time);
	signal?.addEventListener("abort", () => { clearTimeout(timeout); reject(signal.reason); }, { once: true });
});

/**
 * Asks the model once.
 *
 * @returns {Promise<{ message: object, usage?: object }>} The message of the model, with its text and its `tool_calls`.
 */
export async function ask({ address, key, model }, { messages, tools, signal, onText = () => {} }) {
	const body = JSON.stringify({ model, messages, stream: true, ...tools?.length && { tools: tools.map(({ name, description, parameters }) => ({ type: "function", function: { name, description, parameters } })) } });
	let response;
	for (let i = 0; ; i++) {
		try {
			response = await fetch(`${address}/chat/completions`, { method: "POST", signal, credentials: "omit", referrerPolicy: "no-referrer", headers: { "Content-Type": "application/json", ...headersFor(address, key) }, body });
		}
		catch (error) {
			if (signal?.aborted) throw error;
			throw new Error(navigator.onLine === false ? "There is no connection." : `${new URL(address).host} can't be reached from this page. Either it is away, or it doesn't accept requests from a page. A small proxy on this computer helps then, see the README.`);
		}
		if (response.ok) break;
		if (![408, 429, 500, 502, 503, 504].includes(response.status) || i >= 3) throw new Error(await problemOf(response));
		await wait(Math.min(30000, Number(response.headers.get("retry-after")) * 1000 || 1500 * 2 ** i), signal);
	}

	const message = { role: "assistant", content: "" }, calls = [];
	let usage;
	const take = data => {
		if (data.error) throw new Error(`The provider stopped: ${String(data.error.message ?? data.error).slice(0, 300)}`);
		usage = data.usage ?? usage;
		const [choice] = data.choices ?? [];
		if (choice?.error) throw new Error(`The provider stopped: ${String(choice.error.message ?? "").slice(0, 300)}`);
		const part = choice?.delta ?? choice?.message;
		if (!part) return;
		if (typeof part.content === "string" && part.content) { message.content += part.content; onText(message.content); }
		for (const [i, x] of (part.tool_calls ?? []).entries()) {
			const call = calls[x.index ?? i] ??= { id: "", type: "function", function: { name: "", arguments: "" } };
			if (x.id) call.id = x.id;
			if (x.function?.name) call.function.name += x.function.name;
			if (x.function?.arguments) call.function.arguments += typeof x.function.arguments === "string" ? x.function.arguments : JSON.stringify(x.function.arguments);
		}
	};

	if (/json/.test(response.headers.get("content-type") ?? "")) take(await response.json()); // without a stream, as some proxies do
	else {
		const reader = response.body.pipeThrough(new TextDecoderStream).getReader();
		let rest = "";
		for (;;) {
			const { value, done } = await reader.read();
			rest += value ?? "";
			const lines = rest.split(/\r?\n/);
			rest = done ? "" : lines.pop();
			for (const x of lines) {
				const data = x.match(/^data:\s?(.*)$/)?.[1];
				if (data && data !== "[DONE]") take(JSON.parse(data));
			}
			if (done) break;
		}
	}
	const list = calls.filter(x => x?.function.name).map((x, i) => ({ ...x, id: x.id || `call-${Date.now()}-${i}` }));
	if (list.length) message.tool_calls = list;
	return { message, usage };
}
