import assert from "node:assert/strict";
import test from "node:test";
import { around, changeBrackets, partsOf, resize, withMarks, writePart } from "../src/edit/parts.js";
import { mistakeIn, PALETTE } from "../src/edit/tex.js";
import { drawMath } from "../src/math.js";

const show = text => partsOf(text).map(x => `${x.name}: ${x.parts.map(y => `${y.label}=${y.sign ? "?" : text.slice(y.begin, y.end)}`).join(", ")}`);

test("the parts of a formula", () => {
	for (const [text, ...wanted] of [
		["\\frac{a}{}", "Fraction: Top=a, Bottom="], ["\\frac12", "Fraction: Top=1, Bottom=2"], ["\\sqrt[3]{x}", "Root: Which root=3, Inside=x"], ["x^2_{i}", "Power and index: Index=i, Power=2"],
		["\\sum_{i}", "Sum: From=i, To=?"], ["\\int f", "Integral: From=?, To=?"], ["\\lim_{x \\to 0} f", "Limit: When=x \\to 0"], ["\\left( a \\right)", "Brackets: Inside=a"], ["\\overbrace{a}^{n}", "Brace: Text=n", "Brace: Inside=a"],
		["\\begin{cases} 1 & a \\\\ 2 & \\end{cases}", "Cases: Value=1, If=a, Value=2, If="], ["\\begin{pmatrix} a \\\\ \\end{pmatrix}", "Matrix: Row 1, column 1=a, Row 2, column 1="],
		["\\begin{array}{c|c} a & b \\\\ \\hline c & d \\end{array}", "Table: Row 1, column 1=a, Row 1, column 2=b, Row 2, column 1=c, Row 2, column 2=d"], ["a + b"], ["\\{a\\}"], ["\\text{a^b}", "Text: Words=a^b", "Power and index: Power=b"],
	]) assert.deepEqual(show(text), wanted, text);
	const text = "\\frac{\\sqrt{x}}{2}";
	assert.deepEqual(around(partsOf(text), 12).map(x => x.name), ["Fraction", "Root"]);
});

test("a part gets another text", () => {
	const write = (text, index, value) => writePart(text, partsOf(text)[0].parts[index], value)[0];
	assert.equal(write("\\frac{a}{b}", 1, "c+d"), "\\frac{a}{c+d}");
	assert.equal(write("\\frac12", 0, "x+1"), "\\frac{x+1}2");
	assert.equal(write("x^2", 0, "10"), "x^{10}");
	assert.equal(write("\\sum_{i} x", 1, "n"), "\\sum_{i}^{n} x");
	assert.equal(write("\\sum_{i} x", 1, ""), "\\sum_{i} x");
	assert.equal(write("\\begin{pmatrix}  &  \\end{pmatrix}", 1, "a"), "\\begin{pmatrix}  & a \\end{pmatrix}");
});

test("rows, columns and brackets", () => {
	const text = "\\begin{pmatrix} a & b \\\\ c \\end{pmatrix}", change = options => { const [next, at] = resize(text, partsOf(text)[0], options); return `${next.slice(0, at)}|${next.slice(at)}`; };
	assert.equal(change({ step: 0 }), "\\begin{pmatrix} |a & b \\\\ c &  \\end{pmatrix}");
	assert.equal(change({ row: 0, step: 1 }), "\\begin{pmatrix} a & b \\\\ | &  \\\\ c &  \\end{pmatrix}");
	assert.equal(change({ row: 0, step: -1 }), "\\begin{pmatrix} |c &  \\end{pmatrix}");
	assert.equal(change({ column: 0, step: 1, near: 1 }), "\\begin{pmatrix} a &  & b \\\\ c & | &  \\end{pmatrix}");
	assert.equal(change({ column: 1, step: -1 }), "\\begin{pmatrix} |a \\\\ c \\end{pmatrix}");
	assert.equal(changeBrackets(text, partsOf(text)[0], "bmatrix")[0], "\\begin{bmatrix} a & b \\\\ c \\end{bmatrix}");
});

test("the marks change nothing else", () => {
	const plain = html => html.replace(/<annotation[^]*?<\/annotation>/g, "");
	for (const x of Object.values(PALETTE).flat()) for (const text of [x.text.replace("¦", ""), x.text.replace("¦", "a").replace(/\{\}/g, "{b}"), x.shown]) {
		const marked = withMarks(text);
		if (!mistakeIn(text, drawMath(text, true))) assert.ok(!mistakeIn(marked, drawMath(marked, true, true)), marked);
		assert.equal(marked.replace(/\{?\\htmlData\{part=\d+,empty=1\}\{\\square\}\}?/g, "").length <= marked.length, true);
	}
	assert.match(plain(drawMath(withMarks("\\frac{a}{}"), true, true)), /data-part="6"[^]*|data-empty/);
	assert.doesNotMatch(plain(drawMath("\\htmlData{part=1}{a}", true)), /data-part/); // only for the editor
});

test("whatever is written, it ends", () => {
	const signs = ["\\frac", "{", "}", "^", "_", "&", "\\\\", "\\begin{pmatrix}", "\\end{pmatrix}", "\\left(", "\\right)", "\\sqrt", "[", "]", "x", " ", "\\sum", "\\text", "\\", "\\begin{", "\\hline", "\\int"];
	let seed = 3;
	const random = n => (seed = seed * 48271 % 2147483647) % n;
	for (let i = 0; i < 20000; i++) {
		const text = Array.from({ length: random(12) }, () => signs[random(signs.length)]).join("");
		for (const x of partsOf(text)) {
			assert.ok(x.begin >= 0 && x.end <= text.length && x.parts.every(y => y.begin <= y.end && y.begin >= x.begin && y.end <= x.end), text);
			for (const y of x.parts) writePart(text, y, "a");
			if (x.rows) resize(text, x, { row: 0, step: 1 });
		}
		withMarks(text);
	}
});
