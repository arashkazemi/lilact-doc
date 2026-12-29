/*
	The live examples. Each one runs in its own frame, with Lilact, and runs again while its code is changed. As it is a hot reload, the
	components keep their state. The code that is in the page is shown until this is loaded, and also when the page is opened from a disk.
*/

const settings = { name: "", entry: "", libraries: {} };
/* SETTINGS */

const root = new URL("..", import.meta.url).href;
const lilact = `${root}assets/lilact/lilact.min.js`, react = `${root}assets/lilact/lilact.react.min.js`;
const imports = { lilact, react, "react-dom": react, "react-dom/client": react, "react/jsx-runtime": react, ...Object.fromEntries(Object.entries(settings.libraries).map(([name, x]) => [name, new URL(x, root).href])) };

const frame = id => `<!doctype html><meta charset="utf-8"><style>:root { color-scheme: light dark; font: 16px/1.5 system-ui, sans-serif } body { margin: 0; padding: 20px }</style>
<script type="importmap">${JSON.stringify({ imports })}</script><div id="root"></div><script type="module">
import Lilact from "lilact";
const send = message => parent.postMessage({ lilactDoc: ${id}, ...message }, "*");
const describe = error => ({ message: String(error?.message ?? error).split("\\n")[0], line: error?.fileName === "example.tsx" ? error.lineNumber : undefined });
const { name, entry } = ${JSON.stringify(settings)}, root = Lilact.createRoot("#root");
let code = "", failure;

Lilact.debug = false;
globalThis.render = element => { root.render(element); };
Lilact.resolver = path => path === "example.tsx" ? code : undefined;
addEventListener("error", event => { event.preventDefault(); send({ error: failure = describe(event.error ?? event.message) }); });
addEventListener("unhandledrejection", event => { event.preventDefault(); send({ error: failure = describe(event.reason) }); });
new ResizeObserver(() => send({ height: document.documentElement.offsetHeight })).observe(document.documentElement);

let turn = 0;
addEventListener("message", async ({ data, source }) => {
	if (source !== parent) return;
	if (data.scheme) document.documentElement.style.colorScheme = data.scheme;
	if (data.code === undefined) return;
	const own = ++turn;
	try {
		if (entry && name !== "lilact" && !Lilact.importObjectPaths[name] && data.code.includes(name)) { // the package that is documented
			const path = ${JSON.stringify(`${root}assets/source/`)} + entry;
			await Lilact.require(path, { isLazy: true });
			Lilact.importObjectPaths[name] = Lilact.require(path);
		}
		if (own !== turn) return;
		code = data.code;
		failure = undefined;
		const value = await Lilact.require("example.tsx", { isLazy: true, forceReload: true });
		if (own !== turn) return;
		if (typeof value === "function") root.render(Lilact.createElement(value));
		else if (value !== undefined && value !== null && typeof value !== "object" || value?.entity || value?.$$typeof || Array.isArray(value)) root.render(value);
		await Lilact.act(() => {});
		if (!failure) send({ error: null });
	}
	catch (error) { if (own === turn) send({ error: describe(error) }); }
});
send({ ready: true });
</script>`;

const boxes = new Map;
const schemeNow = () => document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
new MutationObserver(() => { for (const x of boxes.values()) x.view.contentWindow?.postMessage({ scheme: schemeNow() }, "*"); }).observe(document.documentElement, { attributeFilter: ["data-theme"] });

addEventListener("message", ({ data, source }) => {
	const box = boxes.get(data?.lilactDoc);
	if (!box || source !== box.view.contentWindow) return;
	if (data.ready) { source.postMessage({ scheme: schemeNow(), code: box.input.value }, "*"); }
	if (data.height !== undefined) box.view.style.height = `${Math.min(1200, data.height)}px`;
	if (data.error !== undefined) {
		box.problem.textContent = data.error ? `${data.error.message}${data.error.line !== undefined ? ` (line ${data.error.line + 1})` : ""}` : "";
		box.problem.hidden = !data.error;
	}
});

const escape = text => text.replace(/[&<>]/g, x => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[x]);
const colored = (code, language) => highlight(code, language).map(({ text, kind }) => kind ? `<span class="${kind}">${escape(text)}</span>` : escape(text)).join("");

function start(element) {
	const id = boxes.size + 1;
	const { language, options = "" } = element.dataset;
	const own_code = element.querySelector(".code");
	const shown = own_code.querySelector("pre code");
	const code = shown.textContent.replace(/\n$/, "");

	const view = Object.assign(document.createElement("iframe"), { title: "The result of the example", srcdoc: frame(id) });
	const problem = Object.assign(document.createElement("p"), { className: "problem", hidden: true });
	problem.setAttribute("role", "status");
	const input = Object.assign(document.createElement("textarea"), { value: code, rows: 1, spellcheck: false, autocapitalize: "off", autocomplete: "off", readOnly: options.includes("fixed") });
	input.setAttribute("aria-label", "The code of the example. Press Escape and then Tab to leave it.");
	boxes.set(id, { view, input, problem });

	element.prepend(view);
	element.append(problem);
	element.classList.add("is-running");
	if (options.includes("hide")) { own_code.hidden = true; return; }
	if (input.readOnly) return;

	own_code.classList.add("editable");
	own_code.querySelector("pre").append(input);
	let timeout, is_leaving = false;
	input.addEventListener("input", () => {
		shown.innerHTML = `${colored(input.value, language)}\n`;
		clearTimeout(timeout);
		timeout = setTimeout(() => view.contentWindow.postMessage({ code: input.value }, "*"), 250);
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
for (const x of document.querySelectorAll("[data-live]")) observer.observe(x);
