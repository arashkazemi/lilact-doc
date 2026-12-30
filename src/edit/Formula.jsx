import Lilact from "lilact";
import { Tool } from "./icons.jsx";

const { useMemo, useState } = Lilact;

// The caret goes to the first |. If something is selected, it goes there instead.
const PALETTE = {
	Parts: ["\\frac{|}{}", "{}^{|}", "{}_{|}", "\\sqrt{|}", "\\sum_{|}^{}", "\\prod_{|}^{}", "\\int_{|}^{}", "\\lim_{| \\to }", "\\left( | \\right)", "\\begin{pmatrix} | & \\\\ & \\end{pmatrix}", "\\begin{cases} | & \\\\ & \\end{cases}", "\\vec{|}", "\\hat{|}", "\\bar{|}", "\\dot{|}", "\\text{|}", "\\mathbb{|}", "\\ce{|}"],
	Greek: "alpha beta gamma delta epsilon zeta eta theta lambda mu nu xi pi rho sigma tau phi chi psi omega Gamma Delta Theta Lambda Pi Sigma Phi Psi Omega".split(" ").map(x => `\\${x} |`),
	Signs: "times cdot div pm neq approx equiv leq geq ll gg sim propto infty partial nabla in notin subset subseteq cup cap emptyset forall exists neg land lor to mapsto Rightarrow Leftrightarrow langle rangle dots cdots degree".split(" ").map(x => `\\${x} |`),
};
const SHOWN = {
	"\\frac{|}{}": "\\frac{a}{b}", "{}^{|}": "x^{n}", "{}_{|}": "x_{i}", "\\sqrt{|}": "\\sqrt{x}", "\\sum_{|}^{}": "\\textstyle\\sum", "\\prod_{|}^{}": "\\textstyle\\prod", "\\int_{|}^{}": "\\textstyle\\int", "\\lim_{| \\to }": "\\lim", "\\left( | \\right)": "(\\,)",
	"\\begin{pmatrix} | & \\\\ & \\end{pmatrix}": "\\left(\\begin{smallmatrix}a&b\\\\c&d\\end{smallmatrix}\\right)", "\\begin{cases} | & \\\\ & \\end{cases}": "\\left\\{\\begin{smallmatrix}a\\\\b\\end{smallmatrix}\\right.", "\\vec{|}": "\\vec{a}", "\\hat{|}": "\\hat{a}", "\\bar{|}": "\\bar{a}", "\\dot{|}": "\\dot{a}", "\\text{|}": "\\text{text}", "\\mathbb{|}": "\\mathbb{R}", "\\ce{|}": "\\ce{H2O}",
};
const nameOf = x => x.match(/\\(?:begin\{)?([a-zA-Z]+)/)?.[1] ?? (x.includes("^") ? "power" : "index");

/** What `\` offers while it is written. */
export const COMMANDS = Object.values(PALETTE).flat().filter(x => x.startsWith("\\")).map(x => ({ name: nameOf(x), text: x, shown: SHOWN[x] ?? x.replace(" |", "") }));

/** Puts a template into a text, and gives the new selection. */
export function insertTemplate(value, a, b, template) {
	const [before, after] = (template.startsWith("{}") && value.slice(0, a).trim() && !/[\s$({[]$/.test(value.slice(0, a)) ? template.slice(2) : template).split("|");
	const inner = value.slice(a, b);
	const next = inner && after.includes("{}") ? a + before.length + inner.length + after.indexOf("{}") + 1 : a + before.length + inner.length;
	return [value.slice(0, a) + before + inner + after + value.slice(b), next, next];
}

/** The result of a formula, and what can be put into it. */
export function FormulaTools({ formula, is_block, drawMath, onInsert }) {
	const [group, setGroup] = useState("Parts");
	const buttons = useMemo(() => PALETTE[group].map(x => ({ text: x, html: drawMath(SHOWN[x] ?? x.replace(" |", ""), false) })), [group, drawMath]);
	const result = useMemo(() => formula.trim() ? drawMath(formula, is_block) : "", [formula, is_block, drawMath]);
	return <div className="formula-tools">
		{result && <div className="formula-result" dangerouslySetInnerHTML={{ __html: result }}/>}
		<div className="strip" role="toolbar" aria-label="Formula">{Object.keys(PALETTE).map(x => <Tool key={x} label={x} aria-pressed={x === group} onClick={() => setGroup(x)}>{x}</Tool>)}</div>
		<div className="palette">{buttons.map(({ text, html }) => <Tool key={text} label={nameOf(text)} onClick={() => onInsert(text)}><span dangerouslySetInnerHTML={{ __html: html }}/></Tool>)}</div>
	</div>;
}
