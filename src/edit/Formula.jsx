import Lilact from "lilact";
import { Tool } from "./icons.jsx";
import { addColumn, addRow, findSigns, mistakeIn, PALETTE, tableAt } from "./tex.js";

const { useEffect, useMemo, useRef, useState } = Lilact;

/**
 * The result of a formula, what is wrong in it, and what can be put into it.
 *
 * @param {object} props
 * @param {number} props.at - The caret in the formula.
 * @param {(template: string) => void} props.onInsert
 * @param {(formula: string, at?: number) => void} props.onChange - Gets the whole formula.
 */
export function FormulaTools({ formula, at, is_block, drawMath, onInsert, onChange }) {
	const [group, setGroup] = useState("Usual"), [query, setQuery] = useState(""), [settled, setSettled] = useState(formula), good = useRef("");
	const signs = query.trim() ? findSigns(query).slice(0, 40) : PALETTE[group];
	const buttons = useMemo(() => signs.map(x => ({ ...x, html: drawMath(x.shown, false) })), [query, group, drawMath]);
	const result = useMemo(() => formula.trim() ? drawMath(formula, is_block) : "", [formula, is_block, drawMath]);
	const mistake = useMemo(() => result && mistakeIn(formula, result), [formula, result]);
	useEffect(() => { // not in the middle of a word
		const timeout = setTimeout(setSettled, 600, formula);
		return () => clearTimeout(timeout);
	}, [formula]);
	if (!mistake) good.current = result;
	const is_list = !query.trim() && group === "Examples";
	const is_told = mistake && settled === formula, table = tableAt(formula, at);

	return <div className="formula-tools">
		{(mistake ? good.current || is_told : result) && <div className={mistake ? "formula-result is-older" : "formula-result"} dangerouslySetInnerHTML={{ __html: mistake ? good.current || result : result }}/>}
		<p className="formula-mistake" role="status">{is_told && <>{mistake.message}{mistake.fix && <> <Tool label={`Correct it: ${mistake.name}`} onClick={() => onChange(mistake.fix)}>{/^\\/.test(mistake.name) ? <>Use <code>{mistake.name}</code></> : mistake.name}</Tool></>}</>}</p>
		<div className="strip" role="toolbar" aria-label="Formula">
			<input type="search" value={query} placeholder="Find a sign: arrow, less or equal…" aria-label="Find a sign by its meaning" autoComplete="off" spellCheck="false" onChange={event => setQuery(event.target.value)}
				onKeyDown={event => {
					event.stopPropagation();
					if (event.key !== "Escape" && (event.key !== "Enter" || !buttons[0])) return;
					event.preventDefault();
					Lilact.flushSync(() => { setQuery(""); event.key === "Enter" ? onInsert(buttons[0].text) : onChange(formula, at); }); // the next key is for the formula
				}}/>
			{table && <><Tool label="Add a row" keys={is_block ? "Enter" : undefined} onClick={() => onChange(...addRow(formula, at))}>+ Row</Tool><Tool label="Add a column" onClick={() => onChange(...addColumn(formula, at))}>+ Column</Tool></>}
			{Object.keys(PALETTE).map(x => <Tool key={x} label={x} aria-pressed={!query.trim() && x === group} onClick={() => { setQuery(""); setGroup(x); }}>{x}</Tool>)}
		</div>
		<div className={is_list ? "palette is-list" : "palette"}>
			{buttons.map(x => <Tool key={x.text} label={x.is_whole ? x.words : `${x.words}${/^\\/.test(x.text) ? `  \\${x.name}` : ""}`} onClick={() => { setQuery(""); onInsert(x.text); }}><span dangerouslySetInnerHTML={{ __html: x.html }}/>{is_list && <small>{x.words}</small>}</Tool>)}
			{!buttons.length && <p>Nothing has this meaning. Most signs also have a name, like <code>\alpha</code>.</p>}
		</div>
	</div>;
}
