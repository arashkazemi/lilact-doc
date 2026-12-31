import assert from "node:assert/strict";
import test from "node:test";
import { addColumn, addRow, closeItself, findSigns, fromLatex, insertTemplate, isLatex, mistakeIn, nextPlace, PALETTE } from "../src/edit/tex.js";
import { drawMath } from "../src/math.js";

// `|` is the caret
const read = text => [text.replace("|", ""), text.indexOf("|")];
const show = ([text, at]) => `${text.slice(0, at)}|${text.slice(at)}`;
const mistake = formula => mistakeIn(formula, drawMath(formula, true));

test("all the signs can be drawn, and have a name", () => {
	for (const x of Object.values(PALETTE).flat()) {
		assert.ok(x.name && x.words !== undefined && x.text.split("¦").length === 2, x.text);
		if (!/\\tag/.test(x.text)) assert.equal(mistake(x.text.replace("¦", "").replace(/\{\}/g, "{a}").replace(/^(?=[\^'])/, "a")), undefined, x.text);
		assert.equal(mistake(x.shown), undefined, x.shown);
	}
});

test("signs are found by their name and their meaning", () => {
	const first = (...x) => findSigns(...x)[0]?.text;
	assert.equal(first("less or equal"), "\\leq ¦");
	assert.equal(first("real num"), "\\mathbb{R} ¦");
	assert.equal(first("pythagoras"), "a^2 + b^2 = c^2¦");
	assert.equal(first("fr", true), "\\frac{¦}{}");
	assert.equal(first("G", true), "\\Gamma ¦");
	assert.equal(first("root", true), "\\sqrt{¦}");
	assert.deepEqual([findSigns(""), findSigns("qqqq")], [[], []]);
});

test("what is put into a formula, and the key Tab", () => {
	assert.equal(show(insertTemplate("x", 1, 1, "{}^{¦}")), "x^{|}");
	assert.equal(show(insertTemplate("a + b", 0, 5, "\\frac{¦}{}")), "\\frac{a + b}{|}");
	assert.equal(show(insertTemplate("\\alpha", 6, 6, "x¦")), "\\alpha x|");
	const steps = text => { const list = []; for (let [x, at] = read(text); (at = nextPlace(x, at)) !== undefined && list.length < 9; ) list.push(show([x, at])); return list; };
	assert.deepEqual(steps("\\frac{|}{} + 1"), ["\\frac{}{|} + 1", "\\frac{}{}| + 1"]);
	assert.deepEqual(steps("\\left( \\sum_{i|}^{} \\right)"), ["\\left( \\sum_{i}^{|} \\right)", "\\left( \\sum_{i}^{}| \\right)", "\\left( \\sum_{i}^{} \\right)|"]);
	assert.deepEqual(steps("\\begin{pmatrix} a| &  \\\\  & b \\end{pmatrix}"), ["\\begin{pmatrix} a & | \\\\  & b \\end{pmatrix}", "\\begin{pmatrix} a &  \\\\ | & b \\end{pmatrix}", "\\begin{pmatrix} a &  \\\\  & b \\end{pmatrix}|"]);
	assert.equal(nextPlace("\\frac{}{a}", 8, -1), 6);
});

test("brackets close by themselves", () => {
	const type = (text, letter, is_block) => { const [x, at] = read(text), next = x.slice(0, at) + letter + x.slice(at); return show([closeItself(next, at + 1, x, is_block) ?? next, at + 1]); };
	assert.equal(type("\\frac|", "{"), "\\frac{|}");
	assert.equal(type("x^|2", "{"), "x^{|2");
	assert.equal(type("\\|", "{"), "\\{|");
	assert.equal(type("{a|}", "}"), "{a}|");
	assert.equal(type("{{a}|", "}"), "{{a}}|");
	assert.equal(type("\\begin{cases|}", "}"), "\\begin{cases}|  \\end{cases}");
	assert.equal(type("\\begin{cases|} \\end{cases}", "}"), "\\begin{cases}| \\end{cases}");
	assert.equal(type("\\left|", "("), "\\left(|  \\right)");
	assert.equal(closeItself("x^}", 2, "x^{}"), "x^");
});

test("rows and columns", () => {
	const text = "\\begin{pmatrix} a| & b \\\\ c & d \\end{pmatrix}";
	assert.equal(show(addRow(...read(text))), "\\begin{pmatrix} a & b \\\\ | &  \\\\ c & d \\end{pmatrix}");
	assert.equal(show(addColumn(...read(text))), "\\begin{pmatrix} a & | & b \\\\ c &  & d \\end{pmatrix}");
	assert.equal(show(addRow(...read("\\begin{aligned}\na &= b|\n\\end{aligned}"))), "\\begin{aligned}\na &= b \\\\\n| &= \n\\end{aligned}");
	assert.equal(addRow(...read("a| + b")), undefined);
});

test("mistakes, in plain words", () => {
	for (const [formula, message, fix] of [
		["\\alfa + 1", "\\alfa isn't known.", "\\alpha + 1"], ["a}", "There is a bracket } too many.", "a"], ["\\sqrt{a", "A bracket } is missing.", "\\sqrt{a}"], ["\\begin{pmatrx} a \\end{pmatrx}", "There is no \\begin{pmatrx}.", "\\begin{pmatrix} a \\end{pmatrix}"],
		["\\begin{cases} a", "\\end{cases} is missing.", "\\begin{cases} a \\end{cases}"], ["a & b", /^& is only/, "a \\& b"], ["\\left( a", /^\\left needs/, "\\left( a \\right."], ["x^", /^Something is missing after \^/], ["x^2^3", /^Two powers/], ["\\frac{1}", /^\\frac needs/],
	]) {
		const found = mistake(formula);
		typeof message === "string" ? assert.equal(found.message, message) : assert.match(found.message, message);
		assert.equal(found.fix, fix);
		if (fix) assert.equal(mistake(fix), undefined);
	}
	assert.equal(mistake("\\frac{a}{b} \\le \\ce{H2O}"), undefined);
});

test("formulas from a paper", () => {
	assert.equal(fromLatex("Let \\(x\n+ 1\\) be `\\(a\\)`.\n\\[ a^2 \\]\nEnd"), "Let $x + 1$ be `\\(a\\)`.\n\n$$\na^2\n$$\n\nEnd");
	assert.equal(fromLatex("\\begin{align*} a &= b \\label{x} \\end{align*}"), "$$\n\\begin{aligned}\na &= b\n\\end{aligned}\n$$");
	assert.equal(fromLatex("```\n\\(a\\)\n```"), "```\n\\(a\\)\n```");
	assert.deepEqual(["\\(a\\)", "f(a) [b]", "\\begin{equation} a \\end{equation}"].map(isLatex), [true, false, true]);
});
