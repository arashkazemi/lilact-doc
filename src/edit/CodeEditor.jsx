/*
	A small editor for code: a field with the colors behind it. So the caret, the undo and the keyboards of phones are the ones of the browser.
*/

import Lilact from "lilact";
import { highlight } from "../highlight.js";
import { placeIn } from "../write.js";

const { useLayoutEffect, useMemo, useRef } = Lilact;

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
 * @param {() => void} [props.onSave] - Ctrl+S
 * @param {() => void} [props.onEnter]
 * @param {() => void} [props.onLeave]
 * @param {object} [props.editorRef] - Gets `goTo(line, column)`.
 */
export function CodeEditor({ value, onChange, path = "code.js", label = "The code", readOnly = false, problem, onSave, onEnter, onLeave, editorRef }) {
	const field = useRef(null), box = useRef(null), is_leaving = useRef(false);
	const language = languageOf(path), lines = useMemo(() => value.split("\n").length, [value]);
	const colored = useMemo(() => value.length > LARGE ? value : highlight(value, language).map(({ text, kind }, i) => kind ? <span key={i} className={kind}>{text}</span> : text), [value, language]);

	// It isn't written while it is the same, so the browser keeps its undo
	useLayoutEffect(() => {
		const { current } = field, { value: older, selectionStart, selectionEnd } = current;
		if (older === value) return;
		const place = placeIn(older, value);
		current.value = value;
		if (document.activeElement === current) current.setSelectionRange(place(selectionStart), place(selectionEnd));
	}, [value]);
	useLayoutEffect(() => { if (editorRef) editorRef.current = { goTo }; });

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

	return <div ref={box} className="code-editor" onPointerDown={event => { if (event.target === event.currentTarget) { event.preventDefault(); field.current.focus(); } }}>
		<pre className="lines" aria-hidden="true">{Array.from({ length: lines }, (_, i) => <span key={i} className={problem?.line === i ? "is-wrong" : undefined}>{i + 1}</span>)}</pre>
		<div className="text">
			<pre aria-hidden="true">{problem?.line !== undefined && <mark style={{ top: `calc(${problem.line} * var(--code-line))` }}/>}<code>{colored}{"\n"}</code></pre>
			<textarea ref={field} defaultValue={value} aria-label={`${label}. Press Escape and then Tab to leave it.`} readOnly={readOnly} wrap="off" spellCheck="false" autoCapitalize="off" autoComplete="off" autoCorrect="off"
				onInput={event => onChange(event.currentTarget.value)} onKeyDown={press} onFocus={onEnter} onBlur={() => { is_leaving.current = false; onLeave?.(); }}/>
		</div>
	</div>;
}
