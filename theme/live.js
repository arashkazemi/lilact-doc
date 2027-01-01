/*
	The live examples. Each one runs in its own frame, see live.html, and runs again while its code is changed. As it is a hot reload, the
	components keep their state. The code that is in the page is shown until this is loaded, and also when the page is opened from a disk.
*/

const page = new URL("live.html", import.meta.url).href;
const { imports, sources, name, entry, names, default_name } = /* SETTINGS */; // only these files are given to a frame, whatever it asks for

const settings = { name, entry, default_name, has_libraries: Object.keys(imports).length > 5 };
async function textOf(path, times = 3) { // a connection can fail once
	try {
		const response = await fetch(new URL(path, import.meta.url));
		if (response.ok) return await response.text();
	}
	catch { /* it is told below */ }
	if (times === 1) throw new Error(`${path} can't be loaded.`);
	await new Promise(resolve => setTimeout(resolve, 400));
	return textOf(path, times - 1);
}
let loaded, package_sources;
const loadModules = () => loaded ??= Promise.all(Object.entries(imports).map(async ([x, url]) => [x, { url, text: /^https?:/.test(url) ? undefined : await textOf(url) }])).then(Object.fromEntries).catch(error => { loaded = undefined; throw error; }); // so the next example tries it again
const loadSources = code => entry && (code.includes(name) || names.some(x => code.includes(x))) ? package_sources ??= Promise.all(sources.map(async x => [x, await textOf(`source/${x}`)])).then(Object.fromEntries).catch(error => { package_sources = undefined; throw error; }) : undefined;

/**
 * Makes a frame for an example. Where the page can be edited, the frame is closed: what runs in it can't read what the page keeps, and
 * can't ask the server for anything.
 */
function makeFrame(id, title) {
	const view = Object.assign(document.createElement("iframe"), { title, name: String(id), src: page });
	if (document.documentElement.dataset.edit !== undefined) view.setAttribute("sandbox", "allow-scripts allow-forms allow-modals allow-popups");
	return view;
}
// Safari takes the window whose function is still running for the sender. So nothing can come after "return" here, as such a call ends the function first.
function tell(target, message) { target?.postMessage(message, "*"); }
const showProblem = ({ problem }, text) => { problem.textContent = text; problem.hidden = !text; };
async function run(view, code, is_changed = false, has_console = false) {
	const sources = await loadSources(code);
	tell(view.contentWindow, { scheme: schemeNow(), code, sources, is_changed, has_console });
}

const runIn = (box, is_changed) => { box.log?.replaceChildren(); return run(box.view, box.input.value, is_changed, Boolean(box.log)).catch(error => showProblem(box, error.message)); };

const boxes = new Map;
const schemeNow = () => document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
new MutationObserver(() => { for (const x of boxes.values()) tell(x.view.contentWindow, { scheme: schemeNow() }); }).observe(document.documentElement, { attributeFilter: ["data-theme"] });

addEventListener("message", ({ data, source }) => {
	const box = boxes.get(data?.lilactDoc);
	if (!box || source !== box.view.contentWindow) return;
	if (data.begins) loadModules().then(modules => tell(source, { modules, settings }), error => showProblem(box, error.message));
	if (data.ready) runIn(box);
	if (data.height !== undefined) box.view.style.height = `${Math.min(1200, data.height)}px`;
	if (data.lines) addLines(box, data.lines);
	if (data.error !== undefined) showProblem(box, data.error ? `${data.error.message}${data.error.line !== undefined ? ` (line ${data.error.line + 1})` : ""}` : "");
});

// What an example has written to the console
function addLines({ log }, lines) {
	if (!log) return;
	const is_at_end = log.scrollTop + log.clientHeight > log.scrollHeight - 20;
	for (const { level, text } of lines) {
		if (level === "clear") { log.replaceChildren(); continue; }
		log.append(Object.assign(document.createElement("p"), { className: /^(?:warn|error)$/.test(level) ? `is-${level}` : "", textContent: text }));
	}
	while (log.childElementCount > 200) log.firstChild.remove();
	if (is_at_end) log.scrollTop = log.scrollHeight;
}

const escape = text => text.replace(/[&<>]/g, x => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[x]);
const colored = (code, language) => highlight(code, language).map(({ text, kind }) => kind ? `<span class="${kind}">${escape(text)}</span>` : escape(text)).join("");

function start(element) {
	const id = boxes.size + 1;
	const { language, options = "" } = element.dataset;
	const own_code = element.querySelector(".code");
	const shown = own_code.querySelector("pre code");
	const code = shown.textContent.replace(/\n$/, "");

	const view = makeFrame(id, "The result of the example");
	const problem = Object.assign(document.createElement("p"), { className: "problem", hidden: true });
	problem.setAttribute("role", "status");
	const input = Object.assign(document.createElement("textarea"), { value: code, rows: 1, spellcheck: false, autocapitalize: "off", autocomplete: "off", readOnly: options.includes("fixed") });
	input.setAttribute("aria-label", "The code of the example. Press Escape and then Tab to leave it.");
	const box = { view, input, problem };
	boxes.set(id, box);

	element.prepend(view);
	element.append(problem);
	if (options.includes("console")) {
		box.log = Object.assign(document.createElement("div"), { className: "console", tabIndex: 0 });
		box.log.setAttribute("role", "log");
		box.log.setAttribute("aria-label", "The console of the example");
		view.after(box.log);
	}
	element.classList.add("is-running");
	if (options.includes("hide")) { own_code.hidden = true; return; }
	if (input.readOnly) return;

	own_code.classList.add("editable");
	own_code.querySelector("pre").append(input);
	let timeout, is_leaving = false;
	input.addEventListener("input", () => {
		shown.innerHTML = `${colored(input.value, language)}\n`;
		clearTimeout(timeout);
		timeout = setTimeout(() => runIn(box), 250);
	});
	input.addEventListener("keydown", event => {
		if (event.key === "Escape") { is_leaving = true; return; }
		if (event.key === "Tab" && !event.shiftKey && !is_leaving && !event.ctrlKey && !event.altKey) { event.preventDefault(); document.execCommand("insertText", false, "  "); }
		else if (event.key === "Enter" && !event.isComposing) {
			event.preventDefault();
			const line = input.value.slice(0, input.selectionStart).split("\n").at(-1);
			document.execCommand("insertText", false, `\n${line.match(/^\s*/)[0]}${/[({[>]$/.test(line.trimEnd()) && /[({[]$/.test(line.trimEnd()) ? "  " : ""}`);
		}
		else if (event.key !== "Shift") is_leaving = false;
	});
	input.addEventListener("blur", () => { is_leaving = false; });
}

const observer = new IntersectionObserver(entries => {
	for (const x of entries) if (x.isIntersecting) { observer.unobserve(x.target); start(x.target); }
}, { rootMargin: "400px" });
const watch = from => { for (const x of from.querySelectorAll("[data-live]:not(.is-running)")) observer.observe(x); };
watch(document);

/**
 * Runs an example without showing it, for the editor. Gives its text, or what is wrong.
 *
 * The example can come from an assistant, so it can't send anything away: its frame loads only what the options `imports` have, and as
 * it is inside of a second frame, whose policy allows only live.html, it can't leave for another address either.
 */
function tryExample(code, { signal, time = 15000 } = {}) {
	return new Promise(resolve => {
		const from = [...new Set(Object.values(imports).filter(x => /^https?:/.test(x)).map(x => new URL(x).origin))];
		const outer = Object.assign(document.createElement("iframe"), { title: "", tabIndex: -1, srcdoc: `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src ${page.replace(/[;,"'&<\s]/g, encodeURIComponent)}">` });
		Object.assign(outer.style, { position: "fixed", left: "-2000px", top: 0, width: "800px", height: "600px", border: 0, visibility: "hidden" });
		outer.setAttribute("aria-hidden", "true");
		let view;
		const finish = result => { clearTimeout(timeout); outer.remove(); resolve(result); };
		const listen = ({ data, source }) => {
			if (!view || source !== view.contentWindow || !data) return;
			if (data.begins) loadModules().then(modules => tell(source, { modules, settings }), error => finish({ error: { message: error.message } }));
			if (data.ready) run(view, code).catch(error => finish({ error: { message: error.message } }));
			if (data.error) finish({ error: { message: String(data.error.message).slice(0, 500), line: Number.isInteger(data.error.line) ? data.error.line : undefined } });
			else if (data.error === null) setTimeout(finish, 150, { text: String(data.text ?? "") }); // an effect can still fail
		};
		const timeout = setTimeout(finish, time, { error: { message: "It didn't finish." } });
		signal?.addEventListener("abort", () => finish({ error: { message: "It was stopped." } }));
		outer.addEventListener("load", () => {
			if (view) return;
			outer.contentWindow.addEventListener("message", listen);
			view = outer.contentDocument.createElement("iframe");
			view.setAttribute("sandbox", "allow-scripts");
			Object.assign(view, { name: `try-${crypto.randomUUID()}`, width: 800, height: 600, src: `${page}#${encodeURIComponent(JSON.stringify({ from }))}` });
			outer.contentDocument.body.append(view);
		});
		document.body.append(outer);
	});
}
/** Runs the examples again with the changed code of the package. The components keep their state, if their hooks are the same. */
function refresh() {
	package_sources = undefined;
	for (const box of boxes.values()) if (box.view.isConnected) runIn(box, true);
}
globalThis.lilactDocLive = { watch, tryExample, refresh }; // for the editor
