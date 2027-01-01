/*
	What can come next in a code. It knows the code itself, the names, the components and the files of the project, its packages, and the usual
	names of a page. There are no types behind it, so after a dot it offers what is usual for something with this name.
*/

import { highlight } from "../highlight.js";

const words = text => text.trim().split(/\s+/);
const KEYWORDS = words("as async await break case catch class const continue default delete else export extends false finally for from function if import in instanceof interface let new null of return static switch this throw true try typeof undefined while");
const GLOBALS = words("Array Boolean Date Error Intl JSON Map Math Number Object Promise RegExp Set String Symbol URL URLSearchParams WeakMap AbortController FormData Blob File console document window navigator location history localStorage sessionStorage fetch setTimeout clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame queueMicrotask structuredClone addEventListener removeEventListener matchMedia crypto globalThis process");
const HOOKS = words("useState useEffect useRef useMemo useCallback useContext useReducer useLayoutEffect useId useTransition useDeferredValue useSyncExternalStore useImperativeHandle useActionState useOptimistic use createContext createPortal createRoot memo lazy forwardRef Suspense Fragment Component");
const TAGS = words("div p span a button h1 h2 ul li input img section abbr article aside audio b blockquote br canvas caption code dd details dialog dl dt em fieldset figcaption figure footer form h3 h4 h5 h6 header hr i iframe kbd label legend link main mark meta nav ol optgroup option output path picture pre progress q select small source strong style sub summary sup svg table tbody td template textarea tfoot th thead time title tr u video circle rect line g text");
const EMPTY = new Set(words("area br col hr img input link meta source track wbr"));
const TEXTS = words("className id title href src alt type name placeholder role aria-label aria-labelledby aria-describedby htmlFor target rel lang method action"), FLAGS = words("disabled checked defaultChecked required readOnly autoFocus multiple hidden open selected controls loop muted");
const VALUES = words("style key ref value defaultValue tabIndex width height rows cols min max step maxLength colSpan rowSpan aria-hidden aria-expanded aria-pressed aria-selected aria-current dangerouslySetInnerHTML onClick onChange onInput onSubmit onKeyDown onKeyUp onFocus onBlur onPointerDown onPointerMove onPointerUp onPointerEnter onPointerLeave onScroll onLoad onError onDragOver onDrop onPaste");
const POSSIBLE = { "button type": words("button submit reset"), "input type": words("text number checkbox radio search email password url tel date time range color file hidden"), "a target": ["_blank"] };
const CSS_VALUES = words("auto none inherit initial unset solid dashed transparent currentColor flex grid block inline inline-block inline-flex contents absolute relative fixed sticky center start end space-between stretch baseline row column wrap nowrap hidden visible scroll pointer default bold normal italic uppercase lowercase capitalize ellipsis border-box cover contain no-repeat ease-in-out ease-out linear");
const CSS_FUNCTIONS = words("var calc min max clamp rgb hsl oklch color-mix light-dark url linear-gradient radial-gradient repeat minmax translate scale rotate cubic-bezier");

const isScript = path => /\.(?:[mc]?[jt]sx?)$/i.test(path), isStyle = path => /\.(?:css|scss|less)$/i.test(path), isMarkup = path => /\.[jt]sx$|\.js$/i.test(path);

// The names of the styles, as the browser knows them
let styles;
const stylesOf = () => styles ??= globalThis.document ? [...new Set([...Object.keys(Object.getPrototypeOf(document.documentElement.style)), ...Object.getOwnPropertyNames(document.documentElement.style)])].filter(x => /^[a-z][a-zA-Z]+$/.test(x) && !/^(?:webkit|moz|ms|css[A-Z]|length$|parent|item$|get|set|remove|constructor)/.test(x)) : words("color display margin padding width height background border fontSize gridTemplateColumns");
const toKebab = x => x.replace(/[A-Z]/g, y => `-${y.toLowerCase()}`);

// What something global has, like Math or console. Nothing is called.
function membersOf(value) {
	const found = new Set;
	for (let x = value, i = 0; x && i < 6 && x !== Object.prototype && x !== Function.prototype; x = Object.getPrototypeOf(x), i++) for (const name of Object.getOwnPropertyNames(x)) if (/^[a-zA-Z][\w$]*$/.test(name) && !/^(?:constructor|prototype|length|name|caller|arguments)$/.test(name)) found.add(name);
	return [...found];
}
const usual = {};
const USUAL = { array: () => [...membersOf([]), "length"], text: () => [...membersOf(""), "length"], promise: () => membersOf(Promise.prototype), event: () => words("target currentTarget key code preventDefault stopPropagation clientX clientY pointerType shiftKey ctrlKey metaKey altKey type detail button dataTransfer clipboardData nativeEvent"), element: () => words("current value checked focus blur click scrollIntoView getBoundingClientRect classList dataset style textContent innerHTML children parentElement querySelector querySelectorAll closest append prepend remove setAttribute getAttribute toggleAttribute addEventListener removeEventListener"), map: () => membersOf(Map.prototype), object: () => [] };
const usualOf = x => usual[x] ??= USUAL[x]();

/** How well a name is matched by what is written: smaller is better. */
export function rankOf(name, text) {
	if (!text) return 2;
	if (name.startsWith(text)) return 0;
	const [a, b] = [name.toLowerCase(), text.toLowerCase()];
	if (a.startsWith(b)) return 1;
	const begins = name.replace(/(?:^|[^a-zA-Z\d])([a-z])|([A-Z\d])|[^]/g, "$1$2").toLowerCase(); // useState by us
	if (b.length > 1 && begins.startsWith(b)) return 2;
	return b.length > 2 && a.includes(b) ? 3 : undefined;
}

/**
 * @param {string} code
 * @param {number} at - The place of the caret.
 * @param {object} options
 * @param {string} options.path - The path of the file.
 * @param {Array<{ text: string, kind?: string }>} [options.tokens] - The parts of the code, if they are there already.
 * @param {boolean} [options.is_asked] - Whether it is asked for by a key. Then something is offered also if nothing of a name is written.
 * @param {object} [options.known] - What the project has: `names` with `{ name, kind, path, is_default, props }`, `files` and `packages`.
 * @returns {{ from: number, text: string, items: object[], is_known: boolean, is_sure: boolean } | undefined} The items take the place of what is
 * from `from` to the caret. `is_known` tells that what is written is a name already, and `is_sure` that the first one is likely to be meant.
 */
export function complete(code, at, { path, tokens = highlight(code, path.split(".").at(-1).toLowerCase()), is_asked = false, known = {} }) {
	if (!isScript(path) && !isStyle(path) || code.length > 300000) return;
	const { names = [], files = [], packages = [] } = known, before = code.slice(0, at), line = before.slice(before.lastIndexOf("\n") + 1);
	if (/[\w$-]/.test(code[at] ?? "") && !is_asked) return; // in the middle of a name

	const finish = (text, list, { least = 1 } = {}) => {
		if (!is_asked && text.length < least) return;
		const seen = new Set, items = [];
		for (const x of list) {
			const rank = rankOf(x.title, text);
			if (rank === undefined || seen.has(x.title)) continue;
			seen.add(x.title);
			items.push([rank, x]);
		}
		items.sort(([a, x], [b, y]) => (y.title === text) - (x.title === text) || a - b);
		const is_known = seen.has(text) && !items[0][1].add, found = items.slice(0, 40).map(([, x]) => x).filter(x => x.title !== text || x.insert !== undefined && x.insert !== text || x.add);
		return found.length ? { from: at - text.length, text, items: found.map(x => ({ id: x.title, insert: x.title, ...x, hint: x.add?.from ?? x.hint })), is_known, is_sure: !is_known && (items[0][0] < 2 || found.length === 1) } : undefined;
	};
	const asItems = (list, hint, more = {}) => list.map(title => ({ title, hint, ...more }));

	// The path of an import
	const [, quoted] = line.match(/(?:\bfrom|\bimport)\s*\(?\s*["']([^"'\n]*)$/) ?? [];
	if (quoted !== undefined) return finish(quoted, [...quoted.startsWith(".") ? [] : asItems([...new Set([...packages, ...packages.includes("react") || packages.includes("lilact") ? [] : ["react"]])], "package"), ...files.filter(x => x !== path && /\.(?:[mc]?[jt]sx?|css|json|svg|png)$/i.test(x) && !/\.d\.ts$|config\./.test(x)).map(x => ({ title: pathTo(path, x, code), hint: "file" })).sort((a, b) => a.title.length - b.title.length)], { least: 0 });

	let end = 0, token;
	const own = new Map; // the names in the code, and how often they are there
	for (const x of tokens) {
		const begin = end;
		end += x.text.length;
		if (begin < at && end >= at) token = x;
		if (/^(?:comment|string|regex|number|content)$/.test(x.kind) && !/\$\{/.test(x.text)) continue;
		for (const { 0: name, index } of x.text.matchAll(isStyle(path) ? /--[\w-]+|[a-zA-Z][\w-]{2,}/g : /[a-zA-Z_$][\w$]{2,}/g)) if (begin + index + name.length !== at) own.set(name, (own.get(name) ?? 0) + 1);
	}
	if (isStyle(path)) return token?.kind === "comment" ? undefined : completeStyle();
	// The value of an attribute, if only some are possible
	const { 1: own_attribute, 2: value, index } = isMarkup(path) && token?.kind === "string" && before.match(/([\w-]+)=["']([^"'\n]*)$/) || {}, around = own_attribute && tagAround(code, index);
	if (around) {
		const type = names.find(x => x.name === around.name)?.props?.find(x => x.name === own_attribute)?.type, values = type ? [...type.matchAll(/(["'])(.*?)\1/g)].map(x => x[2]) : POSSIBLE[`${around.name} ${own_attribute}`];
		return values && finish(value, asItems(values), { least: 0 });
	}
	if (/^(?:comment|string|regex|number)$/.test(token?.kind)) return;
	if (token?.kind === "content" && !/<[\w./]*$/.test(line)) return; // the text of a page

	// The name or the end of a tag
	const [, slash, tag] = isMarkup(path) && before.match(/^(?:tag|content)$/.test(token?.kind) ? /<(\/?)([a-zA-Z][\w.]*|)$/ : /(?:<(?=\/)|(?<![\w)\]$])<)(\/?)([a-zA-Z][\w.]*|)$/) || [];
	if (tag !== undefined) {
		if (slash) { const open = openTag(tokens, at - tag.length - 2); return open !== undefined ? finish(tag, [{ title: open || ">", insert: `${open}>` }], { least: 0 }) : undefined; }
		const imported = [...code.matchAll(/import\s+([^"';]+?)\s+from\b/g)].flatMap(([, x]) => x.match(/\b[A-Z][\w$]*/g) ?? []), here = [...code.matchAll(/(?:function|class|const|let)\s+([A-Z][\w$]*)/g)].map(x => x[1]);
		return finish(tag, [...asItems([...new Set([...here, ...imported])], "component"), ...names.filter(x => x.kind === "component").map(addOf), ...asItems(["Suspense", "Fragment"], "component").map(x => ({ ...x, ...hookOf(x.title) })), ...asItems(TAGS, "element")]);
	}

	// An attribute
	const [, text] = line.match(/([\w-]*)$/), opened = isMarkup(path) && tagAround(code, at - text.length);
	if (opened) {
		const given = new Set([...opened.text.matchAll(/([\w-]+)(?==|\s|$)/g)].map(x => x[1])), component = names.find(x => x.name === opened.name && x.props);
		const attribute = (title, type = "", hint) => {
			const is_text = TEXTS.includes(title) && !type || /^(?:string|"[^"]*")(?:\s*\||$)/.test(type), is_flag = FLAGS.includes(title) && !type || /^boolean$/.test(type);
			return { title, hint, insert: is_flag ? title : `${title}=${is_text ? "\"\"" : title === "style" ? "{{}}" : "{}"}`, back: is_flag ? 0 : title === "style" ? 2 : 1 };
		};
		const usual = /^[a-z]/.test(opened.name) ? [...TEXTS, ...VALUES, ...FLAGS] : ["key", "ref", "className", "style"];
		return finish(text, [...(component?.props ?? []).map(x => attribute(x.name, x.type, x.type?.slice(0, 28) ?? "prop")), ...usual.map(x => attribute(x))].filter(x => !given.has(x.title) || x.title === text));
	}
	if (/(?:^|[^.])\.\.\.[\w$]*$/.test(line) || /\d\.\w*$/.test(line)) return finish(line.match(/[\w$]*$/)[0], ownNames());

	// A style in the code
	const [, style] = before.match(/style=\{\{((?:[^{}]|\{[^{}]*\})*)$/) ?? [], [, property] = style?.match(/(?:^|,)\s*([a-zA-Z]*)$/) ?? [];
	if (property !== undefined) return finish(property, stylesOf().map(title => ({ title, hint: "style", insert: `${title}: ` })));

	// What something has
	const [, object, member] = line.match(/([\w$]+|[)\]"'`}])\s*\??\.([\w$]*)$/) ?? [];
	if (member !== undefined) {
		const seen = new Map, count = x => seen.set(x, (seen.get(x) ?? 0) + 1);
		for (const { 1: y, 2: name, index } of code.matchAll(/([\w$]+|[)\]])\??\.([a-zA-Z_$][\w$]*)/g)) if (index + y.length + 1 + name.length !== at && y === object) count(name);
		const value = /^(?:[A-Z]|console$|document$|window$|navigator$|location$|history$|localStorage$|sessionStorage$|crypto$|globalThis$)/.test(object) && GLOBALS.includes(object) ? globalThis[object] : undefined;
		if (value !== undefined) return finish(member, asItems(membersOf(value), object), { least: 0 });
		const kinds = /^(?:e|event|ev)$/i.test(object) ? ["event"] : /ref$/i.test(object) ? ["element"] : /^(?:current|element|target|node|button|input|field|dialog)$|Element$/.test(object) ? ["element"] : /(?:s|list|items|rows|\])$/i.test(object) ? ["array", "text"] : /[\"'`]|(?:text|name|title|path|code|string)$/i.test(object) ? ["text"] : /^(?:map|cache)$/i.test(object) ? ["map"] : object === ")" ? ["array", "promise", "text"] : object === "props" || object === "this" ? [] : ["array", "text"];
		const component = object === "props" ? names.filter(x => x.path === path && x.props).flatMap(x => x.props.map(y => y.name)) : [];
		const likely = [...component, ...[...seen].sort((a, b) => b[1] - a[1]).map(x => x[0])];
		return finish(member, [...asItems(likely, undefined), ...asItems([...new Set(kinds.flatMap(usualOf))], undefined)], { least: likely.length || kinds.length ? 0 : 1 });
	}

	const [name] = line.match(/(?<![\w$])[a-zA-Z_$][\w$]*$/) ?? [""];
	if (/\b(?:const|let|var|function|class|interface|enum)\s+[\w$]*$/.test(line)) return; // it gets a new name
	if (/(?:^|[{,])\s*[\w$]+$/.test(line) && /\bimport\b[^"']*$/.test(line)) { // what a module gives
		const [, from] = code.slice(at).match(/^[^"';]*\bfrom\s*["']([^"']+)["']/) ?? [];
		const given = from && (/^(?:react|lilact)$/.test(from) ? asItems(HOOKS, from) : names.filter(x => isSameFile(from, path, x.path)).map(x => ({ title: x.name, hint: x.kind })));
		if (given) return finish(name, given);
	}
	return finish(name, [...ownNames(), ...names.filter(x => x.path !== path).map(addOf), ...HOOKS.map(title => ({ title, hint: "hook", ...hookOf(title) })), ...asItems(KEYWORDS), ...asItems(GLOBALS)], { least: 2 });

	function ownNames() { return asItems([...own].sort((a, b) => b[1] - a[1]).map(x => x[0]).filter(x => !KEYWORDS.includes(x))); }
	// What isn't imported yet comes with its import
	function addOf({ name, kind, path: from, is_default }) { return { title: name, hint: kind, ...from !== path && !isNamed(code, name) && { add: { name, from: pathTo(path, from, code), is_default } } }; }
	function hookOf(name) {
		if (isNamed(code, name)) return {};
		const from = code.match(/\bfrom\s*["'](react|lilact)["']/)?.[1] ?? (packages.includes("lilact") ? "lilact" : "react");
		return { add: { name, from } };
	}

	function completeStyle() {
		const [, variable] = line.match(/var\(\s*(--[\w-]*|)$/) ?? [];
		if (variable !== undefined) return finish(variable, asItems([...own.keys()].filter(x => x.startsWith("--"))), { least: 0 });
		const inner = before.slice(Math.max(before.lastIndexOf("{"), before.lastIndexOf("}"), before.lastIndexOf(";")) + 1).replace(/\/\*[^]*?\*\//g, ""), is_inside = count(before, "{") > count(before, "}");
		const [, property] = is_inside && inner.match(/^\s*(-{0,2}[a-zA-Z][\w-]*|)$/) || [];
		if (property !== undefined) return finish(property, [...asItems([...own.keys()].filter(x => x.startsWith("--"))), ...stylesOf().map(x => ({ title: toKebab(x), insert: `${toKebab(x)}: ` }))]);
		const [value] = line.match(/(?<![\w-])[a-zA-Z-][\w-]*$/) ?? [""];
		if (is_inside && inner.includes(":")) return finish(value, [...asItems(CSS_VALUES), ...CSS_FUNCTIONS.map(x => ({ title: x, insert: `${x}()`, back: 1 })), ...asItems([...own.keys()].filter(x => !x.startsWith("--")))]);
	}
}

const count = (text, x) => text.split(x).length - 1;
// Whether the code has a name from an import, or of its own
const isNamed = (code, name) => new RegExp(`\\bimport\\b[^"';]*(?<![\\w$])${name}(?![\\w$])[^"';]*\\bfrom\\b|\\b(?:function|class|const|let|var)\\s+${name}(?![\\w$])`).test(code);

/** The path of a file as it is imported from another one. The ending is left out, unless the code writes them. */
export function pathTo(from, to, code = "") {
	const up = from.split("/").slice(0, -1), down = to.split("/");
	while (up.length && down.length > 1 && up[0] === down[0]) { up.shift(); down.shift(); }
	const path = `${up.length ? "../".repeat(up.length) : "./"}${down.join("/")}`;
	if (!/\.[mc]?[jt]sx?$/.test(path)) return path;
	const own = [...code.matchAll(/\bfrom\s*["'](\.[^"']*)["']/g)].map(x => x[1]), written = own.find(x => /\.[mc]?[jt]sx?$/.test(x));
	if (written) return /\.js$/.test(written) && !own.some(x => /\.tsx?$/.test(x)) ? path.replace(/\.tsx?$/, ".js") : path;
	return path.replace(/(?:(?<=\/[^/]+)\/index)?\.[mc]?[jt]sx?$/, "");
}
function isSameFile(written, from, file) { const plain = x => x.replace(/(?:\/index)?(?:\.[mc]?[jt]sx?)?$/, ""); return plain(pathTo(from, file)) === plain(written); }

// The tag whose attributes are written at this place
function tagAround(code, at) {
	if (!/\s/.test(code[at - 1] ?? "")) return;
	for (let i = at - 1, depth = 0; i >= 0 && at - i < 4000; i--) {
		const x = code[i];
		if (x === "\"" || x === "'" || x === "`") { const begin = code.lastIndexOf(x, i - 1); if (begin < 0) return; i = begin; continue; }
		if (x === "}") depth++;
		else if (x === "{") { if (!depth--) return; }
		else if (depth) continue;
		else if (x === ">" || x === ";" || x === "(" || x === ")") return;
		else if (x === "<") {
			const [all, name] = code.slice(i, at).match(/^<([a-zA-Z][\w.]*)(?=\s)/) ?? [];
			return name && !/[\w)\]$]/.test(code[i - 1] ?? "") ? { name, text: code.slice(i + all.length, at) } : undefined;
		}
	}
}

// The last tag that isn't closed before a place
function openTag(tokens, at) {
	const open = [];
	let place = 0, before;
	const close = name => { const i = open.lastIndexOf(name); if (i >= 0) open.length = i; };
	for (const { text, kind } of tokens) {
		if (place >= at) break;
		place += text.length;
		if (kind === "tag") before === "</" ? close(text) : open.push(text);
		for (const x of kind === "mark" ? text.match(/<\/|\/>|[<>]|[^<>/]+|\//g) : [text]) {
			if (kind !== "mark") { /* only the marks end a tag */ }
			else if (x === "/>") open.pop();
			else if (x === ">") before === "<" ? open.push("") : before === "</" ? close("") : EMPTY.has(open.at(-1)) && open.pop();
			before = x;
		}
	}
	return open.at(-1);
}

/** What an item writes at its place, and how many characters the caret goes back. What follows already isn't written again. */
export function textOf({ title, insert, back = 0 }, after) {
	if (insert.startsWith(title) && insert !== title) {
		const rest = insert.slice(title.length);
		if (after.trimStart().startsWith(rest.trim()[0])) return { text: title, back: 0 };
	}
	return { text: insert, back };
}

/** Where an import has to be put, and what: into the one of the same module, or after the last one. @returns {{ at: number, text: string } | undefined} */
export function importFor(code, { name, from, is_default = false }) {
	const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), found = [...code.matchAll(new RegExp(`^import\\s+(?!type\\b)([^"';]+?)\\s+from\\s*(["'])${escaped}\\2`, "gm"))].find(x => !/\*\s+as\b/.test(x[1]) && (!is_default || /^\{/.test(x[1])));
	if (found) {
		const [all, list] = found, begin = found.index + all.indexOf(list);
		if (is_default) return { at: begin, text: `${name}, ` };
		if (!list.includes("{")) return { at: begin + list.length, text: `, { ${name} }` };
		const inner = list.slice(list.indexOf("{") + 1, list.lastIndexOf("}")), last = begin + list.indexOf("{") + 1 + inner.trimEnd().length;
		return { at: last, text: !inner.trim() ? ` ${name}${/\s$/.test(inner) ? "" : " "}` : `${/,\s*$/.test(inner) ? "" : ","} ${name}` };
	}
	const all = [...code.matchAll(/^import\b[^;"']*["'][^"'\n]*["'][^\n]*$/gm)], quote = all[0]?.[0].includes("'") ? "'" : "\"", end = all.length && !/;\s*$/.test(all[0][0]) ? "" : ";";
	const text = `import ${is_default ? name : `{ ${name} }`} from ${quote}${from}${quote}${end}`;
	if (all.length) return { at: all.at(-1).index + all.at(-1)[0].length, text: `\n${text}` };
	const at = code.match(/^(?:#![^\n]*\n)?(?:\s*\/\*(?!\*)[^]*?\*\/[ \t]*\n+|\s*["']use \w+["'];?[ \t]*\n+)*/)[0].length; // after the license
	return { at, text: `${text}\n${code.slice(at).startsWith("\n") ? "" : "\n"}` };
}
