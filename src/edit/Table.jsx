import Lilact from "lilact";
import { decorate, htmlOf } from "./decorate.js";
import { Tool } from "./icons.jsx";
import { Source } from "./Source.jsx";
import { cellText, changeTable, readTable, writeTable } from "./table.js";

const { useLayoutEffect, useRef, useState } = Lilact;

/** A table whose cells are edited in their places. */
export function Table({ source, first = [0, 0], onInput, onLeave, onKeyDown, onUndo, math }) {
	const table = readTable(source);
	const [[row, column], setCell] = useState(first);
	const [caret, setCaret] = useState(() => Array(2).fill(table.rows[first[0]]?.[first[1]]?.length ?? 0));
	const draft = useRef(""); // the spaces at the end of a cell aren't in the source, but they are needed while writing
	const written = table.rows[row]?.[column] ?? "", cell = draft.current.trim() === written ? draft.current : written;
	const latest = useRef();
	latest.current = { row, column };

	const go = (row, column, at = table.rows[row]?.[column]?.length ?? 0) => { draft.current = ""; setCell([row, column]); setCaret([at, at]); };
	const change = next => onInput(writeTable(next));
	const input = (text, a, b) => {
		const written = cellText(text), more = written.length - text.length;
		draft.current = written;
		change({ ...table, rows: table.rows.with(row, table.rows[row].with(column, written.trim())) });
		setCaret([a + more, b + more]);
	};
	const last = table.rows.length - 1, width = table.align.length;

	function wrap(mark) {
		const [a, b] = caret;
		input(cell.slice(0, a) + mark + cell.slice(a, b) + mark + cell.slice(b), a + mark.length, b + mark.length);
	}
	function press(event) {
		const { key, shiftKey } = event, [a, b] = caret;
		const stop = action => { event.preventDefault(); event.stopPropagation(); action(); };
		if (key === "Tab") return stop(() => {
			const next = row * width + column + (shiftKey ? -1 : 1);
			if (next < 0) return onLeave(-1);
			if (next >= width * (last + 1)) change(changeTable.addRow(table, last + 1));
			setCell([Math.floor(next / width), next % width]);
			const text = table.rows[Math.floor(next / width)]?.[next % width] ?? "";
			setCaret([0, text.length]);
		});
		if (key === "ArrowUp") return stop(() => row ? go(row - 1, column) : onLeave(-1));
		if (key === "ArrowDown") return stop(() => row < last ? go(row + 1, column) : onLeave(1));
		if (key === "ArrowLeft" && !shiftKey && a === b && a === 0) return stop(() => column ? go(row, column - 1) : row ? go(row - 1, width - 1) : onLeave(-1));
		if (key === "ArrowRight" && !shiftKey && a === b && a === cell.length) return stop(() => column < width - 1 ? go(row, column + 1, 0) : row < last ? go(row + 1, 0, 0) : onLeave(1));
		onKeyDown?.(event);
	}
	const enter = () => {
		if (row === last) change(changeTable.addRow(table, last + 1));
		setCell([row + 1, column]);
		setCaret([0, table.rows[row + 1]?.[column].length ?? 0]);
	};
	const remove = next => { change(next); setCell([Math.min(row, next.rows.length - 1), Math.min(column, next.align.length - 1)]); setCaret([0, 0]); };

	const draw = (text, i, j) => {
		const is_open = i === row && j === column, Cell = i ? "td" : "th";
		return <Cell key={j} style={{ textAlign: table.align[j] }} className={is_open ? "is-open" : undefined} onPointerDown={is_open ? undefined : event => { event.preventDefault(); go(i, j); }}>
			{is_open ? <Source value={cell} html={htmlOf(decorate(cell, "paragraph", { math }))} selection={caret} is_single label={`${i ? `Row ${i}` : "Title"}, column ${j + 1}`} onInput={input} onEnter={enter} onWrap={wrap} onUndo={onUndo}
				onCaret={(a, b) => { if (latest.current.row === i && latest.current.column === j && (a !== caret[0] || b !== caret[1])) setCaret([a, b]); }}
				onBackspace={() => !text && i > 0 && table.rows[i].every(x => !x) && (remove(changeTable.removeRow(table, i)), true)}
				onPaste={data => paste(data)} onKeyDown={press}/> : <div dangerouslySetInnerHTML={{ __html: htmlOf(decorate(text, "paragraph", { math })) }}/>}
		</Cell>;
	};

	// A part of a spreadsheet goes into several cells
	function paste(data) {
		const text = data.getData("text/plain").replace(/\r\n?/g, "\n").replace(/\n$/, ""), [a, b] = caret;
		if (!/\t/.test(text)) return input(cell.slice(0, a) + text + cell.slice(b), a + text.length, a + text.length);
		let next = table;
		for (const [i, line] of text.split("\n").entries()) for (const [j, x] of line.split("\t").entries()) {
			while (next.rows.length <= row + i) next = changeTable.addRow(next, next.rows.length);
			while (next.align.length <= column + j) next = changeTable.addColumn(next, next.align.length);
			next = { ...next, rows: next.rows.with(row + i, next.rows[row + i].with(column + j, cellText(x.trim()))) };
		}
		change(next);
	}

	const box = useRef(null);
	useLayoutEffect(() => { box.current.querySelector(".is-open")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [row, column]);

	return <div className="table-editor">
		<div className="strip" role="toolbar" aria-label="Table">
			<Tool icon="plus" label="Add a row below" onClick={() => { change(changeTable.addRow(table, row + 1)); go(row + 1, column, 0); }}>Row</Tool>
			<Tool icon="plus" label="Add a column after this one" onClick={() => { change(changeTable.addColumn(table, column + 1)); go(row, column + 1, 0); }}>Column</Tool>
			<Tool icon="align" label={`Alignment of the column: ${table.align[column] ?? "as usual"}`} onClick={() => change(changeTable.alignColumn(table, column))}/>
			<Tool icon="remove" label="Remove the row" disabled={!row} onClick={() => remove(changeTable.removeRow(table, row))}>Row</Tool>
			<Tool icon="remove" label="Remove the column" disabled={width < 2} onClick={() => remove(changeTable.removeColumn(table, column))}>Column</Tool>
		</div>
		<div className="table" ref={box}><table>
			<thead><tr>{table.rows[0].map((x, j) => draw(x, 0, j))}</tr></thead>
			<tbody>{table.rows.slice(1).map((cells, i) => <tr key={i}>{cells.map((x, j) => draw(x, i + 1, j))}</tr>)}</tbody>
		</table></div>
	</div>;
}
