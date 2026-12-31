import Lilact from "lilact";
import { Tool } from "./icons.jsx";
import { BRACKETS, around, changeBrackets, partsOf, resize, withMarks, writePart } from "./parts.js";
import { closeItself, findSigns, mistakeIn, PALETTE } from "./tex.js";

const { useEffect, useLayoutEffect, useMemo, useRef, useState } = Lilact;

/**
 * The result of a formula, the fields of its parts, what is wrong in it, and what can be put into it.
 *
 * @param {object} props
 * @param {number} props.at - The caret in the formula.
 * @param {(template: string) => void} props.onInsert
 * @param {(formula: string, at?: number) => void} props.onChange - Gets the whole formula.
 * @param {(begin: number, end: number) => void} props.onCaret - Where the next sign goes, if the caret is in a field.
 * @param {(at: number) => void} props.onLeave - Goes from a field to a place of the source.
 * @param {(is_redo: boolean) => void} props.onUndo
 * @param {{ current: boolean }} props.in_field - Is true while the caret is in a field, so the source doesn't take the focus.
 */
export function FormulaTools({ formula, at, is_block, drawMath, onInsert, onChange, onCaret, onLeave, onUndo, in_field }) {
	const [group, setGroup] = useState("Usual"), [query, setQuery] = useState(""), [settled, setSettled] = useState(formula), good = useRef("");
	const signs = query.trim() ? findSigns(query).slice(0, 40) : PALETTE[group];
	const buttons = useMemo(() => signs.map(x => ({ ...x, html: drawMath(x.shown, false) })), [query, group, drawMath]);
	const result = useMemo(() => formula.trim() ? drawMath(formula, is_block) : "", [formula, is_block, drawMath]);
	const mistake = useMemo(() => result && mistakeIn(formula, result), [formula, result]);
	const marked = useMemo(() => { // with places that can be pressed, if it can be drawn like this
		if (!result || mistake || !drawMath.can_mark) return result;
		const text = withMarks(formula), html = drawMath(text, is_block, true);
		return mistakeIn(text, html) ? result : html;
	}, [formula, result]);
	useEffect(() => { // not in the middle of a word
		const timeout = setTimeout(setSettled, 600, formula);
		return () => clearTimeout(timeout);
	}, [formula]);
	if (!mistake) good.current = marked;
	const is_list = !query.trim() && group === "Examples", is_told = mistake && settled === formula;

	/* The part that is filled in: the one of the field with the caret, or the inner one around the caret of the source */
	const items = useMemo(() => partsOf(formula), [formula]);
	const [held, hold] = useState(), ref = useRef(null), next = useRef();
	const path = around(items, at);
	const item = held && items.find(x => x.begin === held.begin && x.name === held.name) || (path.at(-1) ?? (items.length === 1 ? items[0] : undefined));
	const outer = item ? around(items, item.begin).filter(x => x !== item && x.end >= item.end) : [];
	const fields = () => [...ref.current.querySelectorAll(".formula-field")];

	// Goes to the field of a place in the formula, when it is drawn
	const goTo = (place, wanted) => { next.current = { place, wanted }; hold(wanted && { begin: wanted.begin, name: wanted.name }); };
	useLayoutEffect(() => {
		if (!next.current) return;
		const { place = at, wanted, is_new } = next.current;
		if (is_new) return goTo(place, path.at(-1)); // the fields of what was put in
		next.current = undefined;
		if (!item) return;
		const index = item.parts.findIndex(x => place >= x.begin && place <= x.end), field = fields()[Math.max(0, index)];
		if (!field) return;
		field.focus({ preventScroll: true });
		field.scrollIntoView({ block: "nearest" }); // it keeps its distance to the bars, by the margin in edit.css
		const caret = index < 0 ? field.value.length : place - item.parts[index].begin;
		field.setSelectionRange(caret, caret);
		tellCaret(field, item.parts[Math.max(0, index)]);
	});
	useLayoutEffect(() => {
		for (const x of ref.current.querySelectorAll(".formula-result [data-part]")) x.classList.toggle("is-own", Boolean(item?.parts.some(y => String(y.begin) === x.dataset.part && at >= y.begin && at <= y.end)));
	});

	const tellCaret = (field, part) => onCaret(part.begin + field.selectionStart, part.begin + field.selectionEnd);
	const leave = place => { in_field.current = false; hold(); onLeave(place); };
	const insert = text => {
		setQuery("");
		if (!text.endsWith("¦")) next.current = { is_new: true };
		else if (in_field.current) next.current = { wanted: item };
		onInsert(text);
	};

	function write(part, event) {
		const { value, selectionStart } = event.target;
		let [text, begin] = writePart(formula, part, value.replace(/\n/g, " "));
		const caret = begin + (value ? selectionStart : 0), closed = value.length === part.end - part.begin + 1 ? closeItself(text, caret, formula) : undefined;
		next.current = { place: caret, wanted: item };
		hold({ begin: item.begin, name: item.name });
		onChange(closed ?? text, caret);
	}
	const change = ([text, place]) => { next.current = { place, wanted: item }; hold({ begin: item.begin, name: item.name }); onChange(text, place); };

	function press(event, index) {
		const { key, shiftKey } = event, list = fields(), { width = 1 } = item, has_command = event.ctrlKey || event.metaKey;
		const stop = action => { event.preventDefault(); Lilact.flushSync(action); };
		const go = to => stop(() => { list[to].focus(); list[to].select(); });
		event.stopPropagation();
		if (has_command && /^[zy]$/i.test(key)) return stop(() => onUndo(shiftKey || key.toLowerCase() === "y"));
		if (key === "Escape") return stop(() => leave(item.end));
		if (item.rows && key === "Enter") return list[index + width] ? go(index + width) : stop(() => change(resize(formula, item, { row: item.rows.length - 1, step: 1 })));
		if (item.rows && key === "ArrowDown" && list[index + width]) return go(index + width);
		if (item.rows && key === "ArrowUp" && list[index - width]) return go(index - width);
		if (key === "Tab" && shiftKey && index) return go(index - 1);
		if (key === "Enter" || key === "Tab" && !shiftKey) {
			if (list[index + 1]) return go(index + 1);
			const parent = outer.at(-1), later = parent?.parts.find(x => x.begin >= item.end);
			return stop(() => later ? goTo(later.begin, parent) : leave(item.end));
		}
	}
	const Field = (part, index, label = part.label) => <input key={index} className="formula-field is-code" aria-label={label} value={formula.slice(part.begin, part.end)} size="1" autoComplete="off" autoCapitalize="off" spellCheck="false"
		onFocus={event => { in_field.current = true; hold({ begin: item.begin, name: item.name }); tellCaret(event.target, part); }} onBlur={() => { in_field.current = false; }}
		onSelect={event => tellCaret(event.target, part)} onInput={event => write(part, event)} onKeyDown={event => press(event, index)}/>;

	const Fields = () => {
		const place = item.rows && Math.max(0, item.parts.findIndex(x => at >= x.begin && at <= x.end)), row = item.rows?.findIndex(x => x.includes(item.parts[place])), column = item.rows?.[row]?.indexOf(item.parts[place]);
		const Size = (label, sign, name, options, is_possible = true) => <Tool label={label} disabled={!is_possible} onClick={() => change(resize(formula, item, options))}>{sign} {name}</Tool>;
		const is_whole = item.rows?.every(x => x.length === item.width);
		return <fieldset className="formula-parts">
			<legend>{outer.map(x => <span key={`${x.begin} ${x.name}`}><button type="button" onClick={() => goTo(x.parts[0].begin, x)}>{x.name}</button> › </span>)}{item.name}</legend>
			{!item.rows ? <div>{item.parts.map((x, i) => <label key={i}>{x.label}{Field(x, i)}</label>)}</div> : <>
				{is_whole ? <div className="formula-grid" style={{ gridTemplateColumns: `repeat(${item.width}, minmax(54px, 1fr))` }}>
					{["Cases", "Lines"].includes(item.name) && item.width === 2 && item.rows[0].map(x => <span key={x.label}>{x.label}</span>)}
					{item.parts.map((x, i) => Field(x, i, `Row ${Math.floor(i / item.width) + 1}, column ${i % item.width + 1}`))}
				</div> : <p>Some of the rows are shorter. <button type="button" onClick={() => change(resize(formula, item, { step: 0 }))}>Fill them up</button></p>}
				{is_whole && <div className="strip">
					{Size("Add a row", "+", "Row", { row, step: 1 })}{Size("Add a column", "+", "Column", { column, step: 1, near: row })}
					{Size("Remove this row", "−", "Row", { row, step: -1, near: column }, item.rows.length > 1)}{Size("Remove this column", "−", "Column", { column, step: -1, near: row }, item.width > 1)}
					{BRACKETS[item.command] && <label>Brackets<select value={item.command} onChange={event => change(changeBrackets(formula, item, event.target.value))}>{Object.entries(BRACKETS).map(([x, sign]) => <option key={x} value={x}>{sign}</option>)}</select></label>}
				</div>}
			</>}
		</fieldset>;
	};

	return <div className="formula-tools" ref={ref}>
		{(mistake ? good.current || is_told : result) && <div className={mistake ? "formula-result is-older" : "formula-result"} dangerouslySetInnerHTML={{ __html: mistake ? good.current || result : marked }}
			onClick={event => {
				const place = Number(event.target.closest("[data-part]")?.dataset.part ?? NaN), wanted = items.findLast(x => x.parts.some(y => y.begin === place));
				if (wanted && !mistake) Lilact.flushSync(() => goTo(wanted.parts.find(x => x.begin === place).end, wanted));
			}}/>}
		<p className="formula-mistake" role="status">{is_told && <>{mistake.message}{mistake.fix && <> <Tool label={`Correct it: ${mistake.name}`} onClick={() => onChange(mistake.fix)}>{/^\\/.test(mistake.name) ? <>Use <code>{mistake.name}</code></> : mistake.name}</Tool></>}</>}</p>
		{item ? Fields() : items.length > 0 && drawMath.can_mark && <p className="formula-hint">Press a part of the formula above to change it.</p>}
		<div className="strip" role="toolbar" aria-label="Formula">
			<input type="search" value={query} placeholder="Find a sign: arrow, less or equal…" aria-label="Find a sign by its meaning" autoComplete="off" spellCheck="false" onChange={event => setQuery(event.target.value)}
				onKeyDown={event => {
					event.stopPropagation();
					if (event.key !== "Escape" && (event.key !== "Enter" || !buttons[0])) return;
					event.preventDefault();
					Lilact.flushSync(() => { setQuery(""); event.key === "Enter" ? insert(buttons[0].text) : onChange(formula, at); }); // the next key is for the formula
				}}/>
			{Object.keys(PALETTE).map(x => <Tool key={x} label={x} aria-pressed={!query.trim() && x === group} onClick={() => { setQuery(""); setGroup(x); }}>{x}</Tool>)}
		</div>
		<div className={is_list ? "palette is-list" : "palette"}>
			{buttons.map(x => <Tool key={x.text} label={x.is_whole ? x.words : `${x.words}${/^\\/.test(x.text) ? `  \\${x.name}` : ""}`} onClick={() => insert(x.text)}><span dangerouslySetInnerHTML={{ __html: x.html }}/>{is_list && <small>{x.words}</small>}</Tool>)}
			{!buttons.length && <p>Nothing has this meaning. Most signs also have a name, like <code>\alpha</code>.</p>}
		</div>
	</div>;
}
