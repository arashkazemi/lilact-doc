/*
	A table as its cells, so it can be edited as a table.
*/

const cellsOf = line => {
	const cells = line.trim().replace(/^\|/, "").split(/(?<!\\)\|/).map(x => x.trim());
	if (/(?<!\\)\|\s*$/.test(line.trim().replace(/^\|/, ""))) cells.pop();
	return cells;
};

/** @returns {{ align: Array<string | undefined>, rows: string[][], is_padded: boolean }} The first row is the head. */
export function readTable(source) {
	const lines = source.split("\n");
	const align = cellsOf(lines[1] ?? "").map(x => /^:.*:$/.test(x) ? "center" : /:$/.test(x) ? "right" : /^:/.test(x) ? "left" : undefined);
	const rows = [lines[0], ...lines.slice(2)].map(cellsOf).map(row => align.map((_, i) => row[i] ?? ""));
	return { align, rows, is_padded: new Set(lines.map(x => x.trimEnd().length)).size === 1 };
}

const widthOf = text => [...text].reduce((sum, x) => sum + (/[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\u{1f300}-\u{1faff}]/u.test(x) ? 2 : 1), 0);

export function writeTable({ align, rows, is_padded = true }) {
	const widths = align.map((_, i) => is_padded ? Math.max(3, ...rows.map(x => widthOf(x[i]))) : 0);
	const line = cells => `| ${cells.map((x, i) => {
		const space = Math.max(0, widths[i] - widthOf(x));
		return align[i] === "right" ? " ".repeat(space) + x : x + " ".repeat(space);
	}).join(" | ")} |`;
	const mark = (x, i) => { const inner = "-".repeat(Math.max(3, widths[i]) - (x === "center" ? 2 : x ? 1 : 0)); return `${x === "left" || x === "center" ? ":" : ""}${inner}${x === "right" || x === "center" ? ":" : ""}`; };
	return [line(rows[0]), `| ${align.map(mark).join(" | ")} |`, ...rows.slice(1).map(line)].join("\n");
}

/** What is written into a cell can't end it. */
export const cellText = text => text.replace(/\s*\n\s*/g, " ").replace(/(?<!\\)\|/g, "\\|");

export const changeTable = {
	addRow: (x, at) => ({ ...x, rows: x.rows.toSpliced(at, 0, x.align.map(() => "")) }),
	removeRow: (x, at) => ({ ...x, rows: x.rows.toSpliced(at, 1) }),
	addColumn: (x, at) => ({ ...x, align: x.align.toSpliced(at, 0, undefined), rows: x.rows.map(row => row.toSpliced(at, 0, "")) }),
	removeColumn: (x, at) => ({ ...x, align: x.align.toSpliced(at, 1), rows: x.rows.map(row => row.toSpliced(at, 1)) }),
	alignColumn: (x, at) => ({ ...x, align: x.align.with(at, { undefined: "center", left: "center", center: "right", right: undefined }[x.align[at]]) }),
};
