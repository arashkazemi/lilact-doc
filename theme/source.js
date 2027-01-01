/* Shows the source of something beside its page. It is loaded at the first click. The editor has a panel of its own for it. */

const { own, raw } = /* SETTINGS */; // where the files are: beside the pages, in the files of the editor, or in the repository
const root = new URL(document.documentElement.dataset.root || "./", location.href).href, html = document.documentElement;

let files;
async function read(path) {
	if (own === "editor") return (files ??= await (await fetch(`${root}assets/edit-files.json`)).json()).files[path];
	const response = await fetch((own ? `${root}assets/code/` : raw) + encodeURI(path), { cache: "no-cache" });
	return response.ok ? response.text() : undefined;
}

const make = (name, values = {}, ...children) => {
	const element = Object.assign(document.createElement(name), values);
	element.append(...children);
	return element;
};
const icon = d => { const box = make("template"); box.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`; return box.content; };

const addStyle = () => new Promise(resolve => {
	const href = `${root}assets/edit.css`;
	if ([...document.styleSheets].some(x => x.href === href)) return resolve();
	const link = make("link", { rel: "stylesheet", href });
	link.onload = link.onerror = resolve;
	document.head.append(link);
});

let panel, opener;
function close() {
	panel?.remove();
	panel = undefined;
	html.classList.remove("has-code");
	opener?.focus({ preventScroll: true });
}
addEventListener("keydown", event => { if (event.key === "Escape" && panel && !document.querySelector("dialog[open]")) close(); });

/** `place` is a path and a line, like `src/Button.tsx:12`. It tells whether the file is found. */
export async function showSource(place, link) {
	const [, path, line] = place.match(/^(.*):(\d+)$/);
	let code;
	try { [code] = await Promise.all([read(path), addStyle()]); } catch { /* there is no connection */ }
	if (code === undefined) return false;

	const parts = path.split("/"), name = parts.pop(), is_first = !panel;
	const button = make("button", { type: "button", className: "round", onclick: close }, icon("M6 6l12 12M18 6L6 18"));
	button.setAttribute("aria-label", "Close");
	const header = make("header", {}, make("h2", { title: path }, `${name} `, make("small", {}, parts.join("/"))));
	if (link.href) {
		const outside = make("a", { className: "round", href: link.href, rel: "noopener", title: "Open it in the repository" }, icon("M8 5h11v11M19 5L6 18"));
		outside.setAttribute("aria-label", "Open it in the repository");
		header.append(outside);
	}
	header.append(button);

	const colored = make("code");
	for (const { text, kind } of highlight(code, name.split(".").at(-1).toLowerCase())) colored.append(kind ? make("span", { className: kind }, text) : text);
	const here = make("mark", { className: "is-here" });
	here.style.top = `calc(${line - 1} * var(--code-line))`;
	const numbers = make("pre", { className: "lines" }, ...Array.from({ length: code.split("\n").length }, (_, i) => make("span", {}, String(i + 1))));
	numbers.setAttribute("aria-hidden", "true");
	const box = make("div", { className: "code-editor is-read", tabIndex: 0 }, numbers, make("div", { className: "text" }, make("pre", {}, here, colored)));

	panel?.remove();
	panel = make("aside", { className: `edit-panel code-panel${is_first ? " is-coming" : ""}` }, header, box);
	panel.setAttribute("aria-label", `The source of ${name}`);
	document.body.append(panel);
	html.classList.add("has-code");
	opener = link;
	box.scrollTop = Math.max(0, here.offsetTop - box.clientHeight / 3);
	box.focus({ preventScroll: true });
	link.scrollIntoView({ block: "nearest" }); // the page has another width now
	return true;
}
