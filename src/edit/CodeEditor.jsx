/*
	A small editor for code: a field with the colors behind it. So the caret, the undo and the keyboards of phones are the ones of the browser.
*/

import Lilact from "lilact";
import { highlight } from "../highlight.js";
import { placeIn } from "../write.js";
import { complete, importFor, textOf } from "./complete.js";
import { Menu, pressInMenu } from "./Menu.jsx";

const { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } = Lilact;

const LARGE = 150000; // without colors, it stays quick

const languageOf = path => { const name = path.split("/").at(-1).toLowerCase(), extension = name.split(".").at(-1); return name === "dockerfile" ? "bash" : /^(?:md|markdown)$/.test(extension) ? "" : /^\.[^.]*ignore$/.test(name) ? "bash" : extension; };
const COMMENTS = { js: "//", css: "/*", bash: "#" };
const commentOf = path => /\.(?:[mc]?[jt]sx?|jsonc?|php|java|go|rs|swift|c|cpp|h)$/i.test(path) ? COMMENTS.js : /\.(?:sh|ya?ml|toml|py|rb|env|ini)$|ignore$/i.test(path) ? COMMENTS.bash : undefined;
/** What one step to the right is in a text. */
export function indentIn(text) {
	if (/^\t/m.test(text)) return "\t";
	const widths = [...text.matchAll(/^( +)\S/gm)].slice(0, 400).map(x => x[1].length).filter(x => x > 1);
	return " ".repeat(widths.length ? Math.min(8, Math.min(...widths)) : 2);
}

const write = (field, text) => { if (!document.execCommand("insertText", false, text)) { field.setRangeText(text, field.selectionStart, field.selectionEnd, "end"); field.dispatchEvent(new Event("input", { bubbles: true })); } };
const replaceRange = (field, begin, end, text) => { field.setSelectionRange(begin, end); if (text) write(field, text); else if (begin !== end) document.execCommand("delete"); };

/**
 * @param {object} props
 * @param {string} props.value
 * @param {(text: string) => void} props.onChange
 * @param {string} [props.path] - Its name tells the language.
 * @param {string} [props.label]
 * @param {boolean} [props.readOnly]
 * @param {{ message: string, line?: number }} [props.problem] - Its line is marked. The lines are counted from 0.
 * @param {number} [props.mark] - The line that is meant.
 * @param {() => void} [props.onSave] - Ctrl+S
 * @param {() => void} [props.onEnter]
 * @param {() => void} [props.onLeave]
 * @param {object} [props.known] - What the project has, for what is offered while a name is written. See complete.js.
 * @param {object} [props.editorRef] - Gets `goTo(line, column)`.
 */
export function CodeEditor({ value, onChange, path = "code.js", label = "The code", readOnly = false, problem, mark, onSave, onEnter, onLeave, known, editorRef }) {
	const field = useRef(null), box = useRef(null), colors = useRef(null), is_leaving = useRef(false), id = useId();
	const language = languageOf(path), lines = useMemo(() => value.split("\n").length, [value]);
	const tokens = useMemo(() => value.length > LARGE ? undefined : highlight(value, language), [value, language]);
	const colored = useMemo(() => tokens?.map(({ text, kind }, i) => kind ? <span key={i} className={kind}>{text}</span> : text) ?? value, [tokens ?? value]);

	// It isn't written while it is the same, so the browser keeps its undo
	useLayoutEffect(() => {
		const { current } = field, { value: older, selectionStart, selectionEnd } = current;
		if (older === value) return;
		const place = placeIn(older, value);
		current.value = value;
		if (document.activeElement === current) current.setSelectionRange(place(selectionStart), place(selectionEnd));
	}, [value]);
	useLayoutEffect(() => { if (editorRef) editorRef.current = { goTo }; });

	/* What can come next. It is looked for after the code is drawn, as the list stands at the name. */
	const [offer, drawOffer] = useState(), now = useRef(), is_wanted = useRef(false), is_open = offer !== undefined;
	const setOffer = next => { now.current = next; drawOffer(next); }; // the next key can come before it is drawn
	const close = () => { is_wanted.current = false; setOffer(); };
	useLayoutEffect(() => { if (is_wanted.current) look(); }, [value]);
	useEffect(() => { // the list goes with its name
		if (!is_open) return;
		const move = () => { const x = now.current, at = x && placeOf(x.from); setOffer(at && { ...x, at }); }, { current } = box;
		current.addEventListener("scroll", move, { passive: true });
		addEventListener("resize", move);
		return () => { current.removeEventListener("scroll", move); removeEventListener("resize", move); };
	}, [is_open]);

	const latest = useRef();
	latest.current = look;
	function look(is_asked = false) {
		is_wanted.current = false;
		const { value, selectionStart: a, selectionEnd: b } = field.current, found = !readOnly && a === b && tokens && complete(value, a, { path, tokens, is_asked, known }), at = found && placeOf(found.from);
		setOffer(at ? { ...found, at, chosen: 0 } : undefined);
	}
	// Where a place of the code is on the screen, if it can be seen
	function placeOf(index) {
		const before = field.current.value.slice(0, index), begin = before.lastIndexOf("\n") + 1, code = colors.current, range = document.createRange(), view = box.current.getBoundingClientRect();
		const find = (place, set) => { const nodes = document.createTreeWalker(code, NodeFilter.SHOW_TEXT); for (let node; node = nodes.nextNode(); place -= node.length) if (place <= node.length) return set(node, place); };
		find(begin, (x, y) => range.setStart(x, y));
		find(index, (x, y) => range.setEnd(x, y));
		const height = parseFloat(getComputedStyle(field.current).lineHeight), top = code.parentNode.getBoundingClientRect().top + parseFloat(getComputedStyle(code.parentNode).paddingTop) + (before.split("\n").length - 1) * height;
		const left = begin === index ? code.parentNode.getBoundingClientRect().left : [...range.getClientRects()].at(-1)?.right;
		return left >= view.left && left <= view.right && top + height > view.top && top < view.bottom ? { left, top, bottom: top + height } : undefined;
	}
	function pick(item) {
		const { current } = field, { selectionStart: at, value } = current, { from } = now.current, { text, back } = textOf(item, value.slice(at)), { scrollTop, scrollLeft } = box.current;
		current.focus({ preventScroll: true });
		replaceRange(current, from, at, text);
		close();
		let caret = current.selectionStart - back, lines = 0;
		const added = item.add && importFor(current.value, item.add);
		if (added) {
			replaceRange(current, added.at, added.at, added.text);
			close();
			if (added.at <= caret) { caret += added.text.length; lines = added.text.split("\n").length - 1; }
			box.current.scrollTo({ top: scrollTop + lines * parseFloat(getComputedStyle(current).lineHeight), left: scrollLeft, behavior: "instant" });
		}
		current.setSelectionRange(caret, caret);
		if (back) requestAnimationFrame(() => field.current && latest.current()); // the value of an attribute
	}
	const takeInput = ({ inputType, data }) => {
		is_wanted.current = /^insert(?:Composition)?Text$/.test(inputType) && /(?:^.?|\w)[\w$.<\/"'@-]$/.test(data ?? "") || now.current && inputType === "deleteContentBackward";
		if (!is_wanted.current) close();
	};
	const menuOf = x => x && { items: x.items, chosen: x.chosen, onChoose: chosen => now.current && setOffer({ ...now.current, chosen, is_moved: true }), onPick: pick, onClose: close };

	function goTo(line, column = 0) {
		const { current } = field, begin = current.value.split("\n").slice(0, line).reduce((sum, x) => sum + x.length + 1, 0);
		current.focus({ preventScroll: true });
		current.setSelectionRange(begin + column, begin + column);
		const height = parseFloat(getComputedStyle(current).lineHeight);
		box.current.scrollTo({ top: Math.max(0, line * height - box.current.clientHeight / 3), left: 0 });
	}

	function press(event) {
		const { key, shiftKey, altKey, isComposing } = event, is_command = event.ctrlKey || event.metaKey, { current } = field, { value, selectionStart: a, selectionEnd: b } = current;
		const stop = action => { event.preventDefault(); action(); };
		if (is_command && !altKey && key.toLowerCase() === "s") return stop(() => { event.stopPropagation(); onSave?.(); });
		if (is_command && key === " " && !readOnly) return stop(() => look(true));
		const offer = now.current;
		if (offer && !is_command && !altKey && !isComposing) {
			// Enter stays a new line, unless it is clear that one of the list is meant
			const is_meant = value.slice(offer.from, a) === offer.text && (offer.is_moved || offer.is_sure || key === "Tab" && !offer.is_known);
			if (!(shiftKey && key === "Tab") && (!/^(?:Enter|Tab)$/.test(key) || is_meant) && pressInMenu(event, menuOf(offer))) return;
			if (/^(?:Enter|Tab|Arrow|Home|End|Page)/.test(key)) close();
		}
		if (key === "Escape") { is_leaving.current = true; return; }
		if (readOnly || isComposing) return;
		const from = value.lastIndexOf("\n", a - 1) + 1, end = value.indexOf("\n", b > a && value[b - 1] === "\n" ? b - 1 : b), to = end < 0 ? value.length : end;
		const changeLines = change => { const older = value.slice(from, to), next = older.split("\n").map(change).join("\n"); if (next === older) return; replaceRange(current, from, to, next); if (a === b) { const at = Math.max(from, a + next.length - older.length); current.setSelectionRange(at, at); } else current.setSelectionRange(from, from + next.length); };
		if (key === "Tab" && !is_command && !altKey && !is_leaving.current) return stop(() => {
			const step = indentIn(value);
			if (shiftKey) changeLines(x => x.startsWith(step) ? x.slice(step.length) : x.replace(/^[ \t]/, ""));
			else if (value.slice(a, b).includes("\n")) changeLines(x => x && step + x);
			else write(current, step);
		});
		if (key === "Enter" && !is_command && !altKey) return stop(() => {
			const line = value.slice(from, a), space = line.match(/^[ \t]*/)[0], opens = /[({[>]\s*$/.test(line) && !/=>\s*$|\/>\s*$/.test(line), step = opens ? indentIn(value) : "";
			const closes = opens && /^[)}\]]|^<\//.test(value.slice(b));
			write(current, `\n${space}${step}${closes ? `\n${space}` : ""}`);
			if (closes) current.setSelectionRange(a + 1 + space.length + step.length, a + 1 + space.length + step.length);
		});
		if (is_command && key === "/") { const mark = commentOf(path); if (mark) return stop(() => { const own = value.slice(from, to).split("\n").filter(x => x.trim()), is_on = own.length > 0 && own.every(x => x.trimStart().startsWith(mark)); changeLines(x => !x.trim() ? x : is_on ? x.replace(new RegExp(`${mark} ?`), "") : x.replace(/^[ \t]*/, y => `${y}${mark} `)); }); }
		if (key !== "Shift") is_leaving.current = false;
	}

	return <><div ref={box} className="code-editor" onPointerDown={event => { if (event.target === event.currentTarget) { event.preventDefault(); field.current.focus(); } }}>
		<pre className="lines" aria-hidden="true">{Array.from({ length: lines }, (_, i) => <span key={i} className={problem?.line === i ? "is-wrong" : undefined}>{i + 1}</span>)}</pre>
		<div className="text">
			<pre aria-hidden="true">{mark !== undefined && <mark className="is-here" style={{ top: `calc(${mark} * var(--code-line))` }}/>}{problem?.line !== undefined && <mark style={{ top: `calc(${problem.line} * var(--code-line))` }}/>}<code ref={colors}>{colored}{"\n"}</code></pre>
			<textarea ref={field} defaultValue={value} aria-label={`${label}. Press Escape and then Tab to leave it.`} readOnly={readOnly} wrap="off" spellCheck="false" autoCapitalize="off" autoComplete="off" autoCorrect="off"
				aria-autocomplete={readOnly ? undefined : "list"} aria-controls={offer && id} aria-activedescendant={offer && `${id}-${offer.chosen}`}
				onInput={event => { takeInput(event.nativeEvent ?? event); onChange(event.currentTarget.value); }} onKeyDown={press} onFocus={onEnter} onBlur={() => { is_leaving.current = false; close(); onLeave?.(); }}/>
		</div>
	</div>
	{offer && <Menu {...menuOf(offer)} id={id} at={offer.at} label="What can come next"/>}</>;
}
