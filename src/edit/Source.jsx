/*
	The source of an open block. What is typed is given to the editor, which draws it again with its look, so the page and the text can't
	become different. Only while a word is being composed, like with the keyboards of phones, the browser writes by itself.
*/

import Lilact from "lilact";

const { useLayoutEffect, useReducer, useRef } = Lilact;

export const selectionOf = element => {
	const root = element.getRootNode();
	return { root, selection: root.getSelection?.() ?? document.getSelection() };
};

// The range of the selection, also in a shadow tree
export function rangeIn(element) {
	const { root, selection } = selectionOf(element);
	if (root !== document && selection.getComposedRanges && !root.getSelection) {
		let range;
		try { [range] = selection.getComposedRanges({ shadowRoots: [root] }); } catch { /* an older form of it */ }
		return range ?? selection.getComposedRanges(root)[0];
	}
	return selection.rangeCount ? selection.getRangeAt(0) : undefined;
}

export function offsetOf(element, node, offset) {
	const range = document.createRange();
	range.setStart(element, 0);
	range.setEnd(node, Math.min(offset, (node.data ?? node.childNodes).length)); // Safari can still give the place from before a redraw
	return range.toString().length;
}

/** The selection in the characters of an element. */
export function readSelection(element) {
	const range = rangeIn(element);
	if (!range || !element.contains(range.startContainer) || !element.contains(range.endContainer)) return;
	return [offsetOf(element, range.startContainer, range.startOffset), offsetOf(element, range.endContainer, range.endOffset)];
}

function placeAt(element, offset) {
	const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	let last;
	for (let x; (x = walker.nextNode()); ) {
		if (offset < x.length || offset === x.length && !x.data.endsWith("\n")) return [x, offset];
		offset -= x.length;
		last = x;
	}
	const line = element.lastElementChild;
	return line && !line.textContent ? [line, 0] : last ? [last, last.data.replace(/\n$/, "").length] : [element, 0];
}

export function rangeAt(element, begin, end = begin) {
	const range = document.createRange();
	range.setStart(...placeAt(element, begin));
	range.setEnd(...placeAt(element, end));
	return range;
}

/** The place of a caret on the screen. An empty line has no rectangle of its own. */
export function rectAt(element, begin, end = begin) {
	const range = rangeAt(element, begin, end);
	const rect = [...range.getClientRects()].find(x => x.height);
	if (rect && begin === end) return rect;
	if (rect) return range.getBoundingClientRect();
	const { startContainer: x } = range, line = (x.nodeType === 1 ? x : x.parentElement).getBoundingClientRect();
	return new DOMRect(line.left, line.top, 0, line.height);
}

/** The node and its offset that are at a place of the screen. */
export function pointAt(element, x, y) {
	const root = element.getRootNode();
	const found = document.caretPositionFromPoint?.(x, y, root === document ? undefined : { shadowRoots: [root] });
	if (found && element.contains(found.offsetNode)) return [found.offsetNode, found.offset];
	const range = (root.caretRangeFromPoint?.bind(root) ?? document.caretRangeFromPoint?.bind(document))?.(x, y);
	if (range && element.contains(range.startContainer)) return [range.startContainer, range.startOffset];
}
/** The same, as an offset in the text of the element. */
export function offsetAt(element, x, y) { const point = pointAt(element, x, y); return point && offsetOf(element, ...point); }

function writeSelection(element, begin, end) {
	const { selection } = selectionOf(element);
	const [from, to] = [placeAt(element, begin), placeAt(element, end)];
	selection.setBaseAndExtent(...from, ...to);
}

const letters = globalThis.Intl?.Segmenter && new Intl.Segmenter(undefined, { granularity: "grapheme" });
const lastLetter = text => letters ? [...letters.segment(text.slice(-40))].at(-1)?.segment.length ?? 0 : [...text].at(-1)?.length ?? 0;
const firstLetter = text => letters ? letters.segment(text.slice(0, 40))[Symbol.iterator]().next().value?.segment.length ?? 0 : [...text][0]?.length ?? 0;

const FORMATS = { formatBold: "**", formatItalic: "*", formatStrikeThrough: "~~" };

/**
 * @param {object} props
 * @param {string} props.value
 * @param {string} props.html - The value with its look, from `htmlOf`.
 * @param {[number, number]} [props.selection] - If it is given, the element has the focus.
 * @param {(value: string, begin: number, end: number) => void} props.onInput
 */
export function Source(props) {
	const { value, html, selection, as: Tag = "div", className = "", label, placeholder, is_single = false } = props;
	const ref = useRef(null), latest = useRef(props), state = useRef({ is_composing: false });
	const [, redraw] = useReducer(x => x + 1, 0);
	latest.current = props;

	useLayoutEffect(() => {
		const element = ref.current, now = state.current;
		if (now.is_composing) return;
		const is_same = now.html === html && !now.is_dirty, { at } = now;
		if (!is_same) { element.innerHTML = html; now.html = html; now.is_dirty = false; }
		now.at = selection;
		if (!selection || document.activeElement?.matches("[data-keep-open] :is(input, textarea)")) return; // someone writes at the side
		if (element.getRootNode().activeElement !== element) element.focus({ preventScroll: true });
		else if (is_same && at?.[0] === selection[0] && at[1] === selection[1]) return; // the caret can be newer, and the news about it are on their way
		const current = readSelection(element);
		if (current?.[0] === selection[0] && current[1] === selection[1]) return;
		writeSelection(element, ...selection);
		const { top, bottom } = rectAt(element, selection[1]);
		if (top < 80) scrollBy({ top: top - 120 });
		else if (bottom > innerHeight - 90) scrollBy({ top: bottom - innerHeight + 160 });
	});

	useLayoutEffect(() => { // the next key can come at once
		const element = ref.current, now = state.current;
		const signal = new AbortController, on = (name, listener, target = element) => target.addEventListener(name, event => Lilact.flushSync(() => listener(event)), { signal: signal.signal }); // the next key needs what this one has done
		const read = () => readSelection(element) ?? latest.current.selection ?? [0, 0];
		const replace = (a, b, text) => { const { value } = latest.current; latest.current.onInput(value.slice(0, a) + text + value.slice(b), a + text.length, a + text.length); };
		// Takes what the browser has written
		const take = () => { now.is_dirty = true; latest.current.onInput(element.textContent, ...read()); };

		on("compositionstart", () => { now.is_composing = true; });
		on("compositionend", () => { now.is_composing = false; take(); redraw(); });
		on("input", event => { take(); if (!now.is_composing && !event.isComposing) redraw(); });

		on("beforeinput", event => {
			const { inputType: type, data } = event;
			const { value, onEnter, onBackspace, onDelete, onWrap, onUndo } = latest.current;
			const is_enter = type === "insertParagraph" || type === "insertLineBreak";
			if (!is_enter && (event.isComposing || /Composition/.test(type))) return;
			event.preventDefault();
			if (is_enter) {
				if (now.is_composing) { now.is_composing = false; take(); }
				latest.current.onCaret?.(...read());
				return onEnter?.(type === "insertLineBreak");
			}
			if (type === "historyUndo" || type === "historyRedo") return onUndo?.(type === "historyRedo");
			if (FORMATS[type]) return onWrap?.(FORMATS[type]);

			let [a, b] = read();
			const [target] = event.getTargetRanges?.() ?? [];
			const is_far = !/^delete(?:Content|ByCut)/.test(type) && target && element.contains(target.startContainer) && element.contains(target.endContainer);
			const [from, to] = is_far ? [offsetOf(element, target.startContainer, target.startOffset), offsetOf(element, target.endContainer, target.endOffset)] : [a, b];

			if (type.startsWith("delete")) {
				if (a === b && /Backward/.test(type) && onBackspace?.()) return;
				if (a === b && /Forward/.test(type) && onDelete?.()) return;
				if (is_far && from < to) return replace(from, to, "");
				if (a === b && type.endsWith("Backward")) a -= lastLetter(value.slice(0, a));
				else if (a === b && type.endsWith("Forward")) b += firstLetter(value.slice(b));
				return replace(a, b, "");
			}
			const text = (data ?? event.dataTransfer?.getData("text/plain") ?? "").replace(/\r\n?/g, "\n");
			if (!text) return;
			if (a < b && /^[*_~`$]$/.test(text) && onWrap) return onWrap(text === "~" ? "~~" : text);
			replace(from, to, is_single ? text.replace(/\n/g, " ") : text);
		});

		on("copy", event => {
			const [a, b] = read();
			if (a === b) return;
			event.preventDefault();
			event.stopPropagation();
			event.clipboardData.setData("text/plain", latest.current.value.slice(a, b));
		});
		on("cut", event => {
			const [a, b] = read();
			event.preventDefault();
			event.stopPropagation();
			if (a === b) return;
			event.clipboardData.setData("text/plain", latest.current.value.slice(a, b));
			replace(a, b, "");
		});
		on("paste", event => {
			event.preventDefault();
			event.stopPropagation();
			latest.current.onCaret?.(...read());
			latest.current.onPaste?.(event.clipboardData, now.is_shifted);
		});
		on("keydown", event => { now.is_shifted = event.shiftKey; if (!event.isComposing && event.keyCode !== 229) latest.current.onKeyDown?.(event, element); });
		on("selectionchange", () => {
			if (now.is_composing || element.getRootNode().activeElement !== element) return;
			const range = readSelection(element);
			if (range && element.textContent === latest.current.value) latest.current.onCaret?.(...range);
		}, document);
		return () => signal.abort();
	}, []);

	return <Tag ref={ref} className={`source-text ${className}`} contentEditable="true" suppressContentEditableWarning role="textbox" aria-multiline={!is_single} aria-label={label}
		data-placeholder={value ? undefined : placeholder} spellCheck={props.spellCheck} autoCapitalize={props.spellCheck === false ? "off" : "sentences"} onFocus={props.onFocus} onBlur={props.onBlur}/>;
}
