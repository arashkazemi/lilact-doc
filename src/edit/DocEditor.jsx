/*
	The editor as a component, for any page. It lives in a shadow tree, so its style and the one of the page don't touch each other. The
	variables of the style, like --accent, can be given from outside.
*/

import Lilact from "lilact";
import own from "virtual:theme";
import { readDoc } from "../doc.js";
import { drawMath as drawWithKaTeX } from "../math.js";
import { makeDrawer } from "../site.js";
import { makeDraw } from "./drawing.js";
import { Editor } from "./Editor.js";
import { Surface } from "./Surface.jsx";

const { useImperativeHandle, useLayoutEffect, useMemo, useRef } = Lilact;

const FACES = /@font-face\s*\{[^}]*\}/g;
const drawers = new WeakMap;

/** Gives a drawer with the templates that come with the package, or with yours. It is kept, as reading the templates takes a while. */
export function drawerOf(doc, theme, options, assetOf) {
	const kept = drawers.get(doc);
	if (kept && kept.theme === theme) return kept.drawer;
	const drawer = makeDrawer(doc, { theme, base: x => own[x] }, options, assetOf);
	drawers.set(doc, { theme, drawer });
	return drawer;
}

// The style of the site, for a shadow tree
let shadow_style;
const styleOf = () => shadow_style ??= [own["style.css"], own["katex.css"], own["edit.css"]].join("\n").replace(FACES, "")
	.replace(/:root\[data-theme="?(\w+)"?\]/g, ":host([data-theme=\"$1\"])").replace(/:root\b/g, ":host").replace(/(^|\})body\s*\{/gm, "$1.page{").replace(/(^|\})html[^{}]*\{[^}]*\}/gm, "$1") + ".page{background:none}.after{min-height:3em}";

// Fonts can only be given to the whole page
function addFonts(assets) {
	if (document.getElementById("lilact-doc-fonts")) return;
	const faces = [...own["style.css"].match(FACES).map(x => x.replace(/url\("?(?=fonts)/g, x => `${x}${assets}theme/`)), ...own["katex.css"].match(FACES).map(x => x.replace(/url\((?=fonts)/g, x => `${x}${assets}dist/katex/`))];
	document.head.append(Object.assign(document.createElement("style"), { id: "lilact-doc-fonts", textContent: faces.join("\n") }));
}

/**
 * Edits a Markdown text in its finished look.
 *
 * @param {object} props
 * @param {string} [props.value] - The text. If it is changed from outside, the editor takes it, and it can be undone.
 * @param {string} [props.defaultValue] - Or only the first text.
 * @param {(text: string) => void} [props.onChange] - After every change.
 * @param {(text: string) => void} [props.onSave] - With Ctrl+S, and when the text is left after changes.
 * @param {string} [props.path] - The path of the text in its project. The links and the pictures begin from it.
 * @param {object} [props.doc] - From `readDoc`. Then the names of the code can be linked with `[[`.
 * @param {(file: File) => Promise<string>} [props.onAddFile] - Keeps a picture that is dropped or pasted, and gives its address.
 * @param {(path: string) => string} [props.assetOf] - Gives the address of a picture of the project, by its path.
 * @param {(path: string) => string | undefined} [props.theme] - Gives the source of a template of your own, like "Code.jsx" or "style.css".
 * @param {"light" | "dark"} [props.colors] - The ones of the system are used if it isn't given.
 * @param {boolean} [props.math]
 * @param {boolean} [props.readOnly]
 * @param {boolean} [props.autoFocus]
 * @param {string} [props.placeholder]
 * @param {(headings: Array<{ id: string, text: string, level: number }>) => void} [props.onHeadings]
 * @param {string} [props.assets] - The address of the folder of lilact-doc, for its fonts. It is needed with some bundlers.
 */
export function DocEditor(props) {
	const { value, defaultValue = "", path = "text.md", doc, theme, assetOf, math = true, colors, readOnly = false, assets = new URL("../", import.meta.url).href, className, style, editorRef } = props;
	const host = useRef(null), root = useRef(null), latest = useRef(props), told = useRef(value);
	latest.current = props;

	const editor = useMemo(() => new Editor(value ?? defaultValue, { math, onChange: text => { told.current = text; latest.current.onChange?.(text); } }), [path, math]);
	const own_doc = useMemo(() => doc ?? readDoc({ resolver: () => undefined, name: path, math }), [doc, math]);
	const drawer = useMemo(() => drawerOf(own_doc, theme ?? noTheme, { math }, assetOf ? x => assetOf(x) : (x => x)), [own_doc, theme]);
	const draw = useMemo(() => makeDraw(drawer, editor, { path }), [drawer, editor, path]);
	useImperativeHandle(editorRef, () => editor, [editor]);

	useLayoutEffect(() => {
		if (value === undefined || value === told.current) return;
		told.current = value;
		editor.replace(value);
	}, [value, editor]);

	const saved = useRef(editor.text);
	const save = is_asked => { if (!is_asked && editor.text === saved.current) return; saved.current = editor.text; latest.current.onSave?.(editor.text); };

	useLayoutEffect(() => {
		addFonts(assets);
		const shadow = host.current.shadowRoot ?? host.current.attachShadow({ mode: "open" });
		shadow.innerHTML = "<style></style><div class=\"page\"></div>";
		root.current = Lilact.createRoot(shadow.lastChild);
		return () => { const old = root.current; root.current = null; queueMicrotask(() => old.unmount()); };
	}, []);
	useLayoutEffect(() => {
		const shadow = host.current.shadowRoot;
		const css = `${styleOf()}\n${theme?.("style.css") ?? ""}`;
		if (shadow.firstChild.textContent !== css) shadow.firstChild.textContent = css;
		root.current.render(<div className="text"><Surface key={path} editor={editor} draw={draw} drawMath={drawWithKaTeX} is_fixed={readOnly} onAddFile={props.onAddFile} onOpenLink={props.onOpenLink} onSave={() => save(true)} onLeave={() => save(false)}
			names={own_doc.names} onHeadings={props.onHeadings} placeholder={props.placeholder} autoFocus={props.autoFocus}/></div>);
	});

	return <div ref={host} className={className} style={{ display: "block", ...style }} data-theme={colors}/>;
}
const noTheme = () => undefined;

/** The same, only for reading. */
export const DocView = props => <DocEditor {...props} readOnly/>;
