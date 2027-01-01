/*
	The text as a finished page, where one block at a time shows its source.
*/

import Lilact from "lilact";
import { uniqueSlug } from "../doc.js";
import { plainText, parseInline } from "../markdown.js";
import { decorate, htmlOf, linkAt, sourceOffset } from "./decorate.js";
import { kindOf } from "./Editor.js";
import { FormulaTools } from "./Formula.jsx";
import { Tool } from "./icons.jsx";
import { findItems, KINDS_OF_BLOCKS, TAGS, TEMPLATES } from "./insert.js";
import { Menu, pressInMenu } from "./Menu.jsx";
import { toMarkdown } from "./paste.js";
import { offsetAt, offsetOf, pointAt, rangeIn, rectAt, selectionOf, Source } from "./Source.jsx";
import { Table } from "./Table.jsx";
import { addRow, closeItself, findSigns, fromLatex, insertTemplate, isLatex, nextPlace, tableAt } from "./tex.js";

const { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } = Lilact;

const LABELS = { paragraph: "Text", heading: "Heading", list: "List", quote: "Quote", note: "Note", code: "Code", math: "Formula", table: "Table", html: "HTML", rule: "Line", definition: "Definition", tags: "Tags" };
const is_mac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? "");
const keysOf = text => is_mac ? text.replace("Ctrl+", "⌘").replace("Shift+", "⇧").replace("Alt+", "⌥") : text;

const nameOfLink = href => { const url = new URL(href); try { return decodeURI(url.origin === location.origin ? url.pathname.slice(1) + url.hash || "/" : href.replace(/^(?:https?:\/\/|mailto:|tel:)/, "").replace(/\/$/, "")); } catch { return href; } };

// The parts of a line that are formulas, or a name that is being written
const formulaAt = (text, at) => { for (const x of text.matchAll(/(?<![\\$])\$(?![\s$])((?:\\.|[^\\$\n])*?)\$(?!\d)/g)) if (at > x.index && at < x.index + x[0].length) return { begin: x.index + 1, text: x[1] }; };
const formulaIn = (value, at, kind) => {
	if (kind !== "math") return formulaAt(value, at);
	const begin = value.match(/^\s*\$\$/)?.[0].length ?? 0, text = value.slice(begin).replace(/\$\$\s*$/, "");
	return { begin, text };
};

// A block that is finished. Its HTML is only written when it is another one, so what runs in it stays.
const Finished = memo(function Finished({ html, onDrawn }) {
	const ref = useRef(null);
	useLayoutEffect(() => { onDrawn?.(ref.current); }, [html]);
	return <div className="finished" ref={ref} dangerouslySetInnerHTML={{ __html: html }}/>;
});

/**
 * @param {object} props
 * @param {import("./Editor.js").Editor} props.editor
 * @param {(chunk: object, place: { id?: string, notes: string[] }) => string} props.draw - Gives the HTML of a finished block.
 * @param {(formula: string, is_block: boolean) => string} props.drawMath
 * @param {boolean} [props.is_fixed] - Then it can only be read.
 * @param {(file: File) => Promise<string>} [props.onAddFile] - Keeps a picture, and gives its address.
 * @param {Map} [props.names] - What `[[` can lead to.
 * @param {(headings: Array) => void} [props.onHeadings]
 */
export function Surface({ editor, draw, drawMath, is_fixed = false, onAddFile, onSave, onLeave, onDrawn, onOpenLink, onHeadings, names, placeholder = "Write here, or press / for more", shift = 0, autoFocus = false, is_page = true, params = [], onAsk }) {
	useSyncExternalStore(editor.subscribe, () => editor.version, () => editor.version);
	const { active, chunks, parsed, options } = editor;
	const ref = useRef(null), latest = useRef({}), file_input = useRef(null);
	const [menu, setMenu] = useState(null); // { type, at, chosen, query }
	const [chosen, setChosen] = useState([]); // blocks that are selected together
	const [hovered, setHovered] = useState(), [drop, setDrop] = useState(), [bubble, setBubble] = useState(), [message, setMessage] = useState();
	const aim = useRef(null), first_cell = useRef(undefined);
	const kind = active && kindOf(active.value, options);
	const is_table = kind?.kind === "table" && !active.is_source;

	// The finished blocks, which are drawn again only if something in them can be different
	const drawn = useRef(new Map), elements = useRef(new Map);
	const definitions = useMemo(() => JSON.stringify([[...parsed.links], [...parsed.notes.keys()]]), [parsed]);
	const headings = [], blocks = [];
	const next_drawn = new Map, slugs = new Map, notes = [];
	for (const x of chunks) {
		const is_open = x.id === active?.id, own = is_open ? kind : x;
		let id;
		if (own.kind === "heading" && own.block) {
			const text = plainText(parseInline(own.block.text, parsed));
			id = uniqueSlug(text, slugs);
			headings.push({ id, text, level: own.block.level + shift, chunk: x.id });
		}
		if (!is_open || is_fixed) {
			const [first] = [notes.length];
			for (const [, name] of x.kind === "definition" || x.kind === "code" ? [] : x.source.matchAll(/\[\^([^\]\s]+)\]/g)) if (parsed.notes.has(name.toLowerCase()) && !notes.includes(name.toLowerCase())) notes.push(name.toLowerCase());
			const key = `${x.kind}\0${id ?? ""}\0${/\[/.test(x.source) ? `${definitions}\0${notes.slice(0, first + 20)}` : ""}\0${x.source}`;
			let html = drawn.current.get(key);
			if (html === undefined) try { html = draw(x, { id, notes }); } catch (error) { html = `<p class="problem">${error.message.replace(/</g, "&lt;")}</p>`; }
			next_drawn.set(key, html);
			blocks.push([x, html, id]);
		}
		else blocks.push([x, undefined, id]);
	}
	useLayoutEffect(() => { drawn.current = next_drawn; });
	const outline = JSON.stringify(headings);
	useLayoutEffect(() => { onHeadings?.(headings); }, [outline]);

	const source = () => ref.current?.querySelector(".is-open .source-text[contenteditable]");
	const open = (id, ...selection) => { setMenu(null); setChosen([]); editor.open(id, ...selection); };
	latest.current = { chosen, onSave, onLeave, menu };

	// Where the caret should be after going to another block with the arrows
	useLayoutEffect(() => {
		const element = source();
		if (!aim.current || !element) return;
		const { x, is_bottom } = aim.current, { top, bottom } = element.getBoundingClientRect(), height = parseFloat(getComputedStyle(element).lineHeight) || 24;
		aim.current = null;
		const at = offsetAt(element, x, is_bottom ? bottom - height / 2 : top + height / 2);
		if (at !== undefined) editor.select(at);
	});

	// Leaving the editor closes the block
	useEffect(() => {
		if (is_fixed) return;
		if (autoFocus && !editor.active) editor.chunks.length ? editor.open(editor.chunks[0].id, 0) : editor.insertAfter(undefined, "");
		const press = event => {
			if (event.composedPath().includes(ref.current) || event.composedPath().some(x => x.dataset?.keepOpen !== undefined)) return;
			setChosen([]);
			setMenu(null);
			setBubble();
			if (editor.active) { editor.close(); latest.current.onLeave?.(); }
		};
		document.addEventListener("pointerdown", press);
		return () => document.removeEventListener("pointerdown", press);
	}, [editor, is_fixed]);

	// The tools of the selection
	const [begin, end] = active?.selection ?? [0, 0];
	const has_marks = kind && !["code", "math", "html", "table", "rule", "definition"].includes(kind.kind);
	const [selected, setSelected] = useState([0, 0]);
	const onCaret = (a, b) => { editor.caret(a, b); setSelected([a, b]); };
	useLayoutEffect(() => {
		const element = source();
		if (!element || !has_marks || is_table || begin === end) return void (bubble && setBubble());
		const place = () => {
			const { left, top, width } = rectAt(element, ...editor.active?.selection ?? [0, 0]), box = ref.current.getBoundingClientRect();
			setBubble({ left: Math.max(150, Math.min(box.width - 150, left + width / 2 - box.left)), top: top - box.top });
		};
		if (!is_pressed.current) place();
		else addEventListener("pointerup", place, { once: true });
	}, [active?.id, begin, end, selected, editor.version]);
	const is_pressed = useRef(false), pressed = useRef(), clicked_at = useRef(-Infinity);
	const in_field = useRef(false); // whether the person writes into a field of a formula, and not into its source

	const wrap = (mark, after = mark, empty) => { editor.wrap(mark, after, empty); };
	function link() {
		const { value, selection: [a, b] } = editor.active, text = value.slice(a, b);
		if (/^https?:\S+$/.test(text)) editor.input(`${value.slice(0, a)}[](${text})${value.slice(b)}`, a + 1);
		else editor.input(`${value.slice(0, a)}[${text}]()${value.slice(b)}`, text ? b + 3 : a + 1);
	}

	/* The links. A click is for writing, so they are opened with Ctrl, or with the bar that shows where they lead. */
	const [shown_link, setShownLink] = useState(), leaving = useRef();
	const showLink = (href, rect, is_hovered) => { const { left, top } = ref.current.getBoundingClientRect(); setShownLink({ href, is_hovered, left: Math.max(0, rect.left - left), top: rect.bottom - top }); };
	const hoverLink = event => {
		const a = !is_fixed && event.pointerType === "mouse" && event.target.closest(".finished a[href]:not(.anchor)");
		clearTimeout(leaving.current);
		if (event.target.closest(".link-bar")) return;
		if (a && URL.canParse(a.href)) { const rect = [...a.getClientRects()].find(x => event.clientY <= x.bottom + 2) ?? a.getBoundingClientRect(); leaving.current = setTimeout(() => showLink(a.href, rect, true), 250); }
		else leaving.current = setTimeout(setShownLink, 350, x => x?.is_hovered ? undefined : x);
	};
	useEffect(() => {
		if (is_fixed) return;
		const signal = new AbortController, show = event => ref.current?.toggleAttribute("data-command", event.ctrlKey || event.metaKey || false); // the pointer tells what a click does
		for (const x of ["keydown", "keyup", "blur"]) addEventListener(x, show, { signal: signal.signal });
		return () => { signal.abort(); clearTimeout(leaving.current); };
	}, [is_fixed]);
	function openLink(href) {
		setShownLink();
		if (!/^(?:https?|mailto|tel):/.test(href)) return;
		if (onOpenLink) onOpenLink(href); else window.open(href, "_blank", "noopener");
	}
	// In the text that is open, only its source is there. So the link is drawn alone.
	function hrefAt(at) {
		const link = has_marks && !is_table && linkAt(active.value, at);
		if (!link) return;
		const box = document.createElement("template");
		try { box.innerHTML = draw({ source: link.text, kind: "paragraph" }, { notes: [] }); } catch { return; }
		const a = document.importNode(box.content, true).querySelector("a[href]:not(.anchor)");
		return a && URL.canParse(a.href) ? { href: a.href, ...link } : undefined; // it can be half written
	}
	useLayoutEffect(() => {
		const link = active && begin === end && !menu && source() && hrefAt(begin);
		if (link) showLink(link.href, rectAt(source(), link.begin, link.end)); else if (shown_link) setShownLink();
	}, [active?.id, active?.value, begin, end, menu]);

	/* The menus */
	const items = !menu ? [] : menu.type === "block" ? [
		...active ? KINDS_OF_BLOCKS.filter(x => !/^note (?!note)/.test(x.id)).map(x => ({ ...x, hint: undefined, run: () => editor.turnInto(x.id) })) : [],
		{ id: "duplicate", title: "Duplicate", icon: "copy", is_first: true, run: () => editor.duplicate(menu.id) },
		{ id: "up", title: "Move up", icon: "up", hint: keysOf("Alt+↑"), run: () => editor.shift(menu.id, -1) },
		{ id: "down", title: "Move down", icon: "down", hint: keysOf("Alt+↓"), run: () => editor.shift(menu.id, 1) },
		{ id: "remove", title: "Remove", icon: "remove", run: () => editor.remove(menu.id) },
	] : menu.type === "turn" ? KINDS_OF_BLOCKS.map(x => ({ ...x, run: () => editor.turnInto(x.id) }))
		: menu.type === "name" ? [...names ?? []].filter(([x]) => x.toLowerCase().includes(menu.query.toLowerCase())).sort(([a], [b]) => a.toLowerCase().indexOf(menu.query.toLowerCase()) - b.toLowerCase().indexOf(menu.query.toLowerCase()) || a.length - b.length).slice(0, 8).map(([x, { kind }]) => ({ id: x, title: x, hint: kind, run: () => complete(`${x}]]`) }))
		: menu.type === "command" ? findSigns(menu.query, true).slice(0, 8).map(x => ({ id: x.text, title: x.name, hint: x.words.split(" ").slice(0, 3).join(" "), html: drawMath(x.shown, false), run: () => template(x.text, menu.query.length + 1) }))
		: findItems([...options.tags ? [...params.map(x => ({ id: `@param ${x} - `, title: `Describe ${x}`, icon: "tag", is_tag: true })), ...TAGS] : [], ...KINDS_OF_BLOCKS, ...TEMPLATES.filter(x => !x.is_file || onAddFile)], menu.query);
	const pick = item => Lilact.flushSync(() => { const now = menu; setMenu(null); item.run ? item.run() : insert(item, now); });
	const choose = index => setMenu({ ...menu, chosen: index });
	const menu_state = { items, chosen: Math.min(menu?.chosen ?? 0, items.length - 1), onChoose: choose, onPick: pick, onClose: () => setMenu(null) };

	const replaceBefore = (count, text, back = 0) => { const { value, selection: [a, b] } = editor.active; editor.input(value.slice(0, a - count) + text + value.slice(b), a - count + text.length - back); };
	const complete = text => replaceBefore(menu.query.length, text);
	function template(text, count = 0) {
		const { value, selection: [a, b] } = editor.active;
		editor.input(...insertTemplate(value.slice(0, a - count) + value.slice(a), a - count, b - count, text));
	}

	const formula = kind && !is_table && options.math && (kind.kind === "math" || has_marks) ? formulaIn(active.value, begin, kind.kind) : undefined;
	const changeFormula = (text, at = text.trimEnd().length) => { const { value } = editor.active; editor.input(value.slice(0, formula.begin) + text + value.slice(formula.begin + formula.text.length), formula.begin + at); };

	// Puts something at the place of `/`, or after a block
	function insert(item, { query, after }) {
		if (after === undefined) replaceBefore(query.length + 1, "");
		const { active } = editor, is_empty = active && !active.value.trim();
		const place = after ?? active.id;
		const add = (text, ...selection) => { if (is_empty && after === undefined) { editor.input(text, ...selection); } else editor.insertAfter(place, text, ...selection); };

		if (item.is_tag) {
			const tags = editor.chunks.find(x => x.kind === "tags");
			if (is_empty) editor.close();
			if (!tags) return editor.insertAfter(editor.chunks.at(-1)?.id, item.id);
			const own = editor.chunks.find(x => x.kind === "tags");
			editor.open(own.id, -1);
			const { value } = editor.active;
			return editor.input(`${value}\n${item.id}`);
		}
		if (item.is_file) return file_input.current.click();
		if (item.id === "footnote") return footnote();
		if (item.id === "formula" && after === undefined && !is_empty && active.value.slice(0, active.selection[0]).trim() && has_marks) { const [a, b] = active.selection; return editor.input(`${active.value.slice(0, a)}$x$${active.value.slice(b)}`, a + 1, a + 2); }
		if (item.text !== undefined) {
			const at = item.text.indexOf("|") >= 0 && item.id !== "table" ? item.text.indexOf("|") : 0;
			add(item.id === "table" ? item.text : item.text.replace("|", ""), at);
			if (item.is_closed) editor.insertAfter(editor.active.id, "");
			return;
		}
		if (after !== undefined) editor.insertAfter(after, "");
		else if (!is_empty && item.id !== "paragraph" && active.value.includes("\n") === false && !/^paragraph$/.test(kindOf(active.value, options).kind)) editor.insertAfter(active.id, "");
		editor.turnInto(item.id);
	}
	function footnote() {
		let number = 1;
		while (editor.parsed.notes.has(String(number)) || editor.source.includes(`[^${number}]`)) number++;
		if (!editor.active) return;
		const { id } = editor.active;
		replaceBefore(0, `[^${number}]`);
		editor.close();
		editor.insertAfter(editor.chunks.findLast(x => x.kind !== "tags")?.id ?? id, `[^${number}]: `);
	}

	async function addFiles(files) {
		const id = editor.active?.id;
		for (const file of files) {
			if (!/^(?:image|video)\//.test(file.type)) { setMessage(`${file.name} isn't a picture.`); continue; }
			try {
				const address = await onAddFile(file), name = file.name.replace(/\.\w+$/, "").replace(/[-_]+/g, " ");
				const text = `![${/^(?:image|screenshot|img|pasted)\b/i.test(name) ? "" : name}](${/[\s()]/.test(address) ? `<${address}>` : address})`;
				if (editor.active && editor.active.value && has_marks) replaceBefore(0, text);
				else if (editor.active && !editor.active.value) editor.input(text);
				else editor.insertAfter(id ?? editor.chunks.at(-1)?.id, text);
			}
			catch (error) { setMessage(`${file.name} can't be added: ${error.message}`); }
		}
	}

	function paste(data, is_plain) {
		if (data.files.length && onAddFile && !data.getData("text/plain")) return void addFiles([...data.files]);
		const text = data.getData("text/plain"), html = data.getData("text/html"), { value, selection: [a, b] } = editor.active;
		if (has_marks && a < b && /^https?:\/\/\S+$/.test(text.trim())) return editor.input(`${value.slice(0, a)}[${value.slice(a, b)}](${text.trim()})${value.slice(b)}`, b + text.trim().length + 4);
		if (kind.kind === "math") return editor.paste(text.trim().replace(/^(?:\$\$|\\\[)([^]*?)(?:\$\$|\\\])$/, (_, x) => x.trim()));
		if (!is_plain && has_marks && options.math && isLatex(text)) return editor.paste(fromLatex(text));
		editor.paste(!is_plain && has_marks && html && toMarkdown(html) || text);
	}

	/* The keys */
	function leave(step, at) {
		const { id } = editor.active, index = editor.indexOf(id), next = editor.chunks[index + step];
		if (next) {
			aim.current = at === undefined ? null : { x: at, is_bottom: step < 0 };
			first_cell.current = undefined;
			return open(next.id, step < 0 ? -1 : 0);
		}
		if (step > 0 && (/^(?:code|math|table|html|note|quote|tags)$/.test(kind.kind))) return kind.kind === "tags" ? undefined : editor.insertAfter(id, "");
	}

	function press(event, element) {
		if (menu && pressInMenu(event, menu_state)) return;
		const { key, shiftKey, altKey } = event, has_command = event.ctrlKey || event.metaKey;
		const stop = action => { event.preventDefault(); event.stopPropagation(); action(); };
		const letter = key.toLowerCase();

		if (has_command && !altKey) {
			if (letter === "z") return stop(() => { shiftKey ? editor.redo() : editor.undo(); });
			if (letter === "y") return stop(() => { editor.redo(); });
			if (letter === "s") return stop(() => { onSave?.(editor.text); });
			if (key === "Enter") return stop(() => editor.insertAfter(active.id, ""));
			if (has_marks || is_table) {
				const mark = { b: "**", i: "*", e: "`", m: "$" }[letter];
				if (mark && !is_table) return stop(() => wrap(mark, mark, mark === "$" ? "x" : undefined));
				if (letter === "x" && shiftKey) return stop(() => wrap("~~"));
				if (letter === "k" && !is_table) return stop(link);
			}
			if (letter === "a" && element && active.selection[0] === 0 && active.selection[1] === active.value.length) return stop(chooseAll);
			return;
		}
		if (has_command && altKey && /^Digit[0-6]$/.test(event.code) && has_marks) return stop(() => editor.turnInto(event.code === "Digit0" ? "paragraph" : `heading ${event.code[5]}`));
		if (key === "Escape") return stop(() => { const { id } = active; editor.close(); setBubble(); if (is_page && editor.chunk(id)) { setChosen([id]); ref.current.focus({ preventScroll: true }); } onLeave?.(); });
		if (altKey && key === "Enter" && shown_link) return stop(() => openLink(shown_link.href));
		if (altKey && (key === "ArrowUp" || key === "ArrowDown")) return stop(() => editor.shift(active.id, key === "ArrowUp" ? -1 : 1));
		if (key === "Tab" && !altKey && element && formula) { // to the next empty place, and then out of the formula
			const at = active.selection[0] - formula.begin, next = nextPlace(formula.text, at, shiftKey ? -1 : 1);
			if (next !== undefined || !shiftKey && has_marks) return stop(() => editor.select(formula.begin + (next ?? formula.text.length + 1)));
		}
		if (key === "Tab" && !altKey) { if (/^(?:list|code|math)$/.test(kind.kind) && editor.indent(shiftKey)) stop(() => {}); return; }
		if (!element || altKey) return;

		const [a, b] = editor.active.selection;
		if (shiftKey) {
			if (key === "ArrowUp" && a === 0 || key === "ArrowDown" && b === active.value.length) stop(() => { const { id } = active; editor.close(); if (editor.chunk(id)) { setChosen([id]); ref.current.focus({ preventScroll: true }); } });
			return;
		}
		if (a !== b) return;
		if (key === "ArrowLeft" && a === 0) return stop(() => leave(-1));
		if (key === "ArrowRight" && a === active.value.length) return stop(() => leave(1));
		if (key === "ArrowUp" || key === "ArrowDown") {
			const rect = rectAt(element, a), box = element.getBoundingClientRect(), style = getComputedStyle(element);
			const is_edge = key === "ArrowUp" ? rect.top - box.top - parseFloat(style.paddingTop) < rect.height * .7 : box.bottom - parseFloat(style.paddingBottom) - rect.bottom < rect.height * .7;
			if (is_edge) stop(() => leave(key === "ArrowUp" ? -1 : 1, rect.left));
		}
	}

	function chooseAll() { editor.close(); setBubble(); setChosen(editor.chunks.map(x => x.id)); ref.current.focus({ preventScroll: true }); }
	const chosenText = () => editor.chunks.filter(x => chosen.includes(x.id)).map((x, i, list) => x.source + (i < list.length - 1 ? "\n\n" : "\n")).join("");

	// The keys when no block is open
	function pressOutside(event) {
		if (event.target !== ref.current || is_fixed) return;
		const { key, shiftKey } = event, has_command = event.ctrlKey || event.metaKey, letter = key.toLowerCase();
		const stop = action => { event.preventDefault(); event.stopPropagation(); action(); };
		if (has_command && letter === "z") return stop(() => { shiftKey ? editor.redo() : editor.undo(); });
		if (has_command && letter === "s") return stop(() => onSave?.(editor.text));
		if (has_command && letter === "a") return stop(chooseAll);
		if (has_command) return;
		if (!chosen.length) { if (key === "Enter") stop(() => editor.chunks.length ? open(editor.chunks[0].id, 0) : editor.insertAfter(undefined, "")); return; }

		const first = editor.indexOf(chosen[0]), last = editor.indexOf(chosen.at(-1));
		if (key === "Backspace" || key === "Delete") return stop(() => { editor.remove(...chosen); const next = editor.chunks[Math.min(first, editor.chunks.length - 1)]; setChosen(next ? [next.id] : []); });
		if (key === "Escape") return stop(() => setChosen([]));
		if (key === "Enter") return stop(() => open(chosen.at(-1), -1));
		if (key === "ArrowUp" || key === "ArrowDown") return stop(() => {
			const step = key === "ArrowUp" ? -1 : 1;
			if (event.altKey) { if (chosen.length === 1) { editor.shift(chosen[0], step); setChosen([editor.chunks[Math.max(0, Math.min(editor.chunks.length - 1, first + step))].id]); } return; }
			const next = editor.chunks[step < 0 ? first - 1 : last + 1];
			if (next) setChosen(shiftKey ? step < 0 ? [next.id, ...chosen] : [...chosen, next.id] : [next.id]);
		});
		if (key === "/") return stop(() => openMenu({ type: "insert", after: chosen.at(-1), query: "" }, chosen.at(-1)));
	}

	/* The menu that comes while writing */
	function type(value, a, b) {
		const before = editor.active?.value;
		const written = options.math && a === b && formulaIn(value, a, kindOf(value, options).kind);
		if (written && before) { // brackets close by themselves
			const { begin, text } = written, closed = closeItself(text, a - begin, before.slice(begin, begin + text.length + before.length - value.length), /\n/.test(text));
			if (closed !== undefined) value = value.slice(0, begin) + closed + value.slice(begin + text.length);
			if (closed?.startsWith("\n\n\\end", a - begin)) a = b = a + 1; // the line between \begin and \end
		}
		editor.input(value, a, b);
		setSelected([a, b]);
		if (a !== b) return setMenu(null);
		const line = value.slice(0, a), is_written = value.length > (before?.length ?? 0);
		const { kind } = kindOf(value, options);
		const command = (kind === "math" || formulaAt(value, a)) && line.match(/\\([a-zA-Z]{1,12})$/);
		if (command) return follow({ type: "command", query: command[1] }, a);
		if (["code", "math", "html"].includes(kind)) return setMenu(null);
		const name = names?.size && line.match(/\[\[([\w$.]{0,40})$/);
		if (name) return follow({ type: "name", query: name[1] }, a);
		const slash = line.match(/(?:^|\s)\/([\w ]{0,20})$/);
		if (slash && (menu?.type === "insert" || is_written && !slash[1])) return follow({ type: "insert", query: slash[1] }, a);
		setMenu(null);
	}
	const [pending, setPending] = useState();
	const follow = (next, at) => setPending({ ...next, at });
	useLayoutEffect(() => { // after the text is drawn, as the menu is beside it
		if (!pending || !source()) return;
		setPending();
		setMenu(now => ({ ...pending, chosen: now?.query === pending.query ? now.chosen : 0, at: now?.type === pending.type && now.after === undefined ? now.at : rectAt(source(), pending.at) }));
	}, [pending]);
	const is_menu_shown = menu && items.length > 0;

	const blockOf = id => ref.current.querySelector(`[data-block="${id}"]`);
	function openMenu(next, id) { const { left, top, bottom } = blockOf(id).getBoundingClientRect(); setMenu({ chosen: 0, query: "", at: { left, top, bottom: Math.min(bottom, top + 40) }, is_focused: true, ...next }); }

	/* The mouse and the fingers */
	const blockAt = node => (node?.nodeType === 1 ? node : node?.parentElement)?.closest("[data-block]");
	function click(event) {
		const { target } = event, is_command = event.ctrlKey || event.metaKey;
		if (is_command && !is_fixed && target.closest(".source-text")) { const at = offsetAt(source(), event.clientX, event.clientY), link = at !== undefined && hrefAt(at); if (link) openLink(link.href); return; }
		if (is_fixed || event.button || target.closest(".source-text, .menu, .handle, .strip, .formula-tools, .bar, .table-editor, button, iframe, input:not([type=checkbox]), summary")) return;
		const a = target.closest("a[href]");
		if (a) event.preventDefault();
		if (a && is_command) return openLink(a.href);

		const block = blockAt(target);
		if (!block) { if (target === ref.current || target.closest(".after")) after(); return; }
		const id = Number(block.dataset.block), chunk = editor.chunk(id);
		if (!chunk || id === active?.id) return;

		const task = target.closest("li.task");
		if (task && event.clientX < task.getBoundingClientRect().left + 24) return editor.toggleTask(id, [...block.querySelectorAll("li.task")].indexOf(task));

		const range = rangeIn(ref.current);
		if (range && !range.collapsed && blockAt(range.startContainer) !== blockAt(range.endContainer)) return;
		const finished = block.querySelector(".finished");
		const place = (node, offset) => {
			const shown = document.createRange();
			shown.setStart(finished, 0);
			shown.setEnd(node, offset);
			const copy = shown.cloneContents();
			for (const x of copy.querySelectorAll(".anchor, .katex-mathml, button, .note > strong:first-child")) x.remove();
			return sourceOffset(chunk.source, chunk.kind, copy.textContent, options);
		};
		if (range && finished.contains(range.startContainer) && finished.contains(range.endContainer) && !/^(?:table|math|html|rule)$/.test(chunk.kind)) {
			const at = place(range.startContainer, range.startOffset);
			return open(id, at, range.collapsed ? at : place(range.endContainer, range.endOffset));
		}
		const point = a && !/^(?:table|html)$/.test(chunk.kind) && pointAt(finished, event.clientX, event.clientY); // a link takes no caret
		if (point) return open(id, place(...point));
		const cell = target.closest("td, th");
		first_cell.current = cell && chunk.kind === "table" ? [cell.parentElement.rowIndex, cell.cellIndex] : undefined;
		open(id, /^(?:code|math)$/.test(chunk.kind) ? chunk.source.indexOf("\n") + 1 : -1);
	}
	// If the text is changed somewhere else while it is pressed, the browsers have no click for it
	function clickAgain({ button, clientX, clientY, ctrlKey, metaKey, timeStamp }) {
		if (is_fixed || button || !pressed.current || pressed.current.isConnected) return;
		clicked_at.current = timeStamp;
		const target = ref.current.getRootNode().elementFromPoint(clientX, clientY);
		if (ref.current.contains(target)) Lilact.flushSync(() => click({ target, button, clientX, clientY, ctrlKey, metaKey, preventDefault() {} }));
	}
	// Blocks that are selected by dragging over them
	function release() {
		is_pressed.current = false;
		if (is_fixed) return;
		const range = rangeIn(ref.current);
		if (!range || range.collapsed) return;
		const { startContainer, endContainer, endOffset } = range;
		let [first, last] = [blockAt(startContainer), blockAt(endContainer)];
		if (!first || !last || first === last || !ref.current.contains(first)) return;
		if (endOffset === 0 && offsetOf(last, endContainer, endOffset) === 0) last = last.previousElementSibling;
		if (first === last) return;
		const list = [...ref.current.querySelectorAll("[data-block]")], ids = list.slice(list.indexOf(first), list.indexOf(last) + 1).map(x => Number(x.dataset.block));
		selectionOf(ref.current).selection.removeAllRanges();
		editor.close();
		setChosen(ids.filter(x => editor.chunk(x)));
		ref.current.focus({ preventScroll: true });
	}
	function after() {
		const last = editor.chunks.at(-1);
		if (last && active?.id === last.id && !active.value.trim()) return;
		if (last && last.kind === "paragraph" && !last.source.trim()) return open(last.id, 0);
		editor.insertAfter((options.tags ? editor.chunks.findLast(x => x.kind !== "tags") : last)?.id, "");
	}
	function drag(event, id) {
		if (event.button) return;
		event.preventDefault();
		const { clientX, clientY, currentTarget, pointerId } = event;
		let is_moving = false, target;
		currentTarget.setPointerCapture(pointerId);
		const signal = new AbortController;
		const on = (name, listener) => currentTarget.addEventListener(name, listener, { signal: signal.signal });
		on("pointermove", now => {
			if (!is_moving && Math.hypot(now.clientX - clientX, now.clientY - clientY) < 5) return;
			is_moving = true;
			const list = [...ref.current.querySelectorAll("[data-block]")];
			target = list.find(x => { const { top, height } = x.getBoundingClientRect(); return now.clientY < top + height / 2; });
			setDrop({ id, before: target ? Number(target.dataset.block) : null });
			if (now.clientY < 100) scrollBy(0, -12);
			else if (now.clientY > innerHeight - 60) scrollBy(0, 12);
		});
		on("pointerup", () => {
			signal.abort();
			setDrop();
			if (is_moving) return editor.move(id, target ? Number(target.dataset.block) : undefined);
			if (editor.active?.id !== id) editor.open(id, -1);
			openMenu({ type: "block", id }, editor.active?.id ?? id);
		});
		on("pointercancel", () => { signal.abort(); setDrop(); });
	}

	/* What is shown */
	const SourceOf = () => {
		const { value, selection } = active, { block } = kind;
		if (is_table) return <Table key={active.id} source={value} first={first_cell.current} math={options.math} onInput={x => { editor.input(x); }} onLeave={leave} onKeyDown={press} onUndo={is_redo => { is_redo ? editor.redo() : editor.undo(); }}/>;

		const is_mono = ["code", "math", "html", "table"].includes(kind.kind);
		const tag = kind.kind === "heading" ? `h${Math.min(6, (block?.level ?? 1) + shift)}` : kind.kind === "paragraph" ? "p" : kind.kind === "quote" ? "blockquote" : "div";
		return <>
			<Source key={`${active.id} ${tag}`} as={tag} value={value} html={htmlOf(decorate(value, kind.kind, options))} selection={menu?.is_focused || in_field.current ? undefined : selection} label={LABELS[kind.kind]} spellCheck={is_mono ? false : undefined}
				className={`${kind.kind}-source${is_mono ? " is-mono" : ""}${kind.kind === "note" ? ` note ${block?.kind ?? ""}` : ""}`} placeholder={chunks.length < 2 ? placeholder : "Write, or press / for more"}
				onInput={type} onCaret={onCaret} onEnter={is_soft => {
					const at = editor.active.selection[0] - (formula?.begin ?? 0); // the caret can be newer than what is drawn
					if (!is_soft && kind.kind === "math" && tableAt(formula.text, at) && /^\s*(?:\\\\|\\end\b)/.test(formula.text.slice(at))) return changeFormula(...addRow(formula.text, at));
					editor.enter(is_soft);
				}} onBackspace={() => editor.backspace()} onDelete={() => editor.deleteForward()}
				onWrap={has_marks ? wrap : undefined} onUndo={is_redo => { is_redo ? editor.redo() : editor.undo(); }} onPaste={paste} onKeyDown={press}/>
			{formula && <FormulaTools formula={formula.text} at={begin - formula.begin} is_block={kind.kind === "math"} drawMath={drawMath} onInsert={x => template(x)} onChange={changeFormula} onCaret={(a, b) => editor.caret(formula.begin + a, formula.begin + b)}
				onLeave={x => editor.select(formula.begin + x)} onUndo={is_redo => { is_redo ? editor.redo() : editor.undo(); }} in_field={in_field}/>}
		</>;
	};
	const Handle = ({ id }) => <div className="handle">
		<Tool icon="plus" label="Add below" onClick={() => { if (editor.active) editor.close(); if (editor.chunk(id)) openMenu({ type: "insert", after: id }, id); }}/>
		<button type="button" className="grip" aria-label="Move, or press for more" title="Drag to move, or press for more" onPointerDown={event => drag(event, id)}><Icon6/></button>
	</div>;

	return <div ref={ref} className={`surface${is_fixed ? "" : " can-edit"}${is_page ? " is-page" : ""}${drop ? " is-dragging" : ""}`} tabIndex={is_fixed ? undefined : -1} onClick={event => { if (event.timeStamp - clicked_at.current > 200) Lilact.flushSync(() => click(event)); }} onKeyDown={event => Lilact.flushSync(() => pressOutside(event))}
		onPointerDown={event => { is_pressed.current = true; pressed.current = event.target; if (chosen.length && !event.target.closest(".menu")) setChosen([]); }} onPointerUp={event => { release(); clickAgain(event); }}
		onPointerOver={is_fixed ? undefined : event => { if (event.pointerType === "mouse") { const id = Number(blockAt(event.target)?.dataset.block); if (id && id !== hovered) setHovered(id); hoverLink(event); } }} onPointerLeave={event => { setHovered(); hoverLink(event); }}
		onCopy={event => { if (chosen.length) { event.preventDefault(); event.clipboardData.setData("text/plain", chosenText()); } }}
		onCut={event => { if (chosen.length) { event.preventDefault(); event.clipboardData.setData("text/plain", chosenText()); editor.remove(...chosen); setChosen([]); } }}
		onPaste={event => { if (chosen.length) { event.preventDefault(); const text = event.clipboardData.getData("text/plain").trim(); editor.insertAfter(chosen.at(-1), text); setChosen([]); } }}
		onDragOver={event => { if (onAddFile && event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
		onDrop={event => { if (onAddFile && event.dataTransfer.files.length) { event.preventDefault(); const id = Number(blockAt(event.target)?.dataset.block); if (id && id !== editor.active?.id) editor.open(id, -1); addFiles([...event.dataTransfer.files]); } }}>
		{blocks.map(([x, html, id]) => {
			const is_open = html === undefined, has_handle = !is_fixed && is_page && (hovered === x.id || is_open);
			const name = `block${is_open ? " is-open" : ""}${x.kind === "definition" ? " is-definition" : ""}${chosen.includes(x.id) ? " is-chosen" : ""}${drop?.id === x.id ? " is-moving" : ""}${drop?.before === x.id ? " is-target" : ""}`;
			const old = elements.current.get(x.id);
			if (!is_open && !has_handle && old?.html === html && old.name === name) return old.element; // nothing has to be compared
			const element = <div key={x.id} data-block={x.id} id={is_open ? id : undefined} className={name}>
				{is_open ? SourceOf() : <Finished html={html} onDrawn={onDrawn}/>}
				{has_handle && Handle(x)}
				{is_open && kind.kind === "code" && editor.is_live !== undefined && <div className="live-bar">
					{editor.is_live && [["Code", "Show the code to the readers", !editor.hasLiveOption("hide"), x => editor.setLiveOption("hide", !x)], ["Console", "Show what it writes to the console", editor.hasLiveOption("console"), x => editor.setLiveOption("console", x)]].map(([title, label, is_on, set]) =>
						<Tool key={title} className="live-option" role="checkbox" aria-checked={is_on} label={label} onClick={() => set(!is_on)}>{title}</Tool>)}
					<Tool className="live-switch" icon="live" label={editor.is_live ? "Show it as a usual code" : "Run it in the page, as a live example"} aria-pressed={editor.is_live} onClick={() => editor.setLive(!editor.is_live)}>Live</Tool></div>}
			</div>;
			if (is_open || has_handle) elements.current.delete(x.id); else elements.current.set(x.id, { html, name, element });
			return element;
		})}
		{!is_fixed && <div className={`after${drop?.before === null ? " is-target" : ""}`} data-empty={blocks.length ? undefined : placeholder}/>}
		{bubble && has_marks && begin !== end && !menu && <div className="bar bubble" role="toolbar" aria-label="Selection" style={bubble}>{Marks({})}</div>}
		{shown_link && !menu && <div className="bar link-bar" role="toolbar" aria-label="Link" style={{ left: shown_link.left, top: shown_link.top }}><span>{nameOfLink(shown_link.href)}</span><Tool icon="outside" label="Open the link" keys={keysOf(shown_link.is_hovered ? "Ctrl+click" : "Alt+Enter")} onClick={() => openLink(shown_link.href)}>Open</Tool></div>}
		{is_menu_shown && <Menu key={menu.type} {...menu_state} at={menu.at} is_focused={menu.is_focused} label="Insert"/>}
		{active && <div className="bar phone-bar" role="toolbar" aria-label="Edit">
			<Tool icon="plus" label="Add below" onClick={() => openMenu({ type: "insert", after: active.id, is_focused: false }, active.id)}/>
			<Tool icon="turn" label="Turn into" onClick={() => openMenu({ type: "turn", is_focused: false }, active.id)}/>
			{has_marks && Marks({ is_short: true })}
			<Tool icon="up" label="Move up" onClick={() => editor.shift(active.id, -1)}/>
			<Tool icon="down" label="Move down" onClick={() => editor.shift(active.id, 1)}/>
			<Tool icon="undo" label="Undo" disabled={!editor.can_undo} onClick={() => editor.undo()}/>
			<Tool icon="redo" label="Redo" disabled={!editor.can_redo} onClick={() => editor.redo()}/>
			<Tool icon="remove" label="Remove" onClick={() => editor.remove(active.id)}/>
			<Tool icon="done" label="Done" onClick={() => { editor.close(); onLeave?.(); }}/>
		</div>}
		{message && <p className="message" role="alert">{message}<Tool icon="close" label="Close" onClick={() => setMessage()}/></p>}
		{onAddFile && <input ref={file_input} type="file" accept="image/*,video/*" multiple hidden onChange={event => { addFiles([...event.target.files]); event.target.value = ""; }}/>}
	</div>;

	function Marks({ is_short }) {
		return <>
			<Tool icon="bold" label="Bold" keys={keysOf("Ctrl+B")} onClick={() => wrap("**")}/>
			<Tool icon="italic" label="Italic" keys={keysOf("Ctrl+I")} onClick={() => wrap("*")}/>
			{!is_short && <Tool icon="strike" label="Crossed out" keys={keysOf("Ctrl+Shift+X")} onClick={() => wrap("~~")}/>}
			<Tool icon="code" label="Code" keys={keysOf("Ctrl+E")} onClick={() => wrap("`")}/>
			<Tool icon="link" label="Link" keys={keysOf("Ctrl+K")} onClick={link}/>
			{options.math && <Tool icon="formula" label="Formula" keys={keysOf("Ctrl+M")} onClick={() => wrap("$", "$", "x")}/>}
			{!is_short && onAsk && <Tool icon="assistant" label="Ask the assistant" onClick={() => { const { value, selection: [a, b] } = editor.active; onAsk(value.slice(a, b)); }}/>}
			{!is_short && <Tool icon="turn" label="Turn into" onClick={() => openMenu({ type: "turn", is_focused: false, at: rectAt(source(), ...editor.active.selection) }, active.id)}/>}
		</>;
	}
}

const Icon6 = () => <svg className="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{[6, 12, 18].flatMap(y => [9, 15].map(x => <circle key={`${x}${y}`} cx={x} cy={y} r="1.6"/>))}</svg>;
