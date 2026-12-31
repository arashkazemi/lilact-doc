/*
	What helps with writing a formula, without knowing how it is shown: the signs and their meanings, the empty places, what closes by itself,
	and the mistakes in plain words. The formulas are in the language of LaTeX.
*/

// Each line: what is written, then the words to find it by, and how it looks on its button if it isn't the same. The caret goes to ¦,
// and a selected text too.
const GROUPS = {
	Parts: `
\\frac{¦}{} :: fraction divide over :: \\frac{a}{b}
{}^{¦} :: power superscript exponent square :: x^{n}
{}_{¦} :: index subscript below :: x_{i}
{}_{¦}^{} :: index and power :: x_{i}^{n}
\\sqrt{¦} :: root square :: \\sqrt{x}
\\sqrt[¦]{} :: root cube nth :: \\sqrt[n]{x}
\\binom{¦}{} :: binomial choose combinations :: \\binom{n}{k}
\\left( ¦ \\right) :: brackets parentheses round large :: (\\,)
\\left[ ¦ \\right] :: brackets square large :: [\\,]
\\left\\{ ¦ \\right\\} :: braces curly set large :: \\{\\,\\}
\\left| ¦ \\right| :: absolute value bars :: |x|
\\left\\| ¦ \\right\\| :: norm length double bars :: \\|x\\|
\\lfloor ¦ \\rfloor :: floor round down :: \\lfloor x\\rfloor
\\lceil ¦ \\rceil :: ceiling round up :: \\lceil x\\rceil
\\overline{¦} :: line above conjugate mean :: \\overline{ab}
\\underline{¦} :: line below :: \\underline{ab}
\\overbrace{¦}^{} :: brace above note :: \\overbrace{a}^{n}
\\underbrace{¦}_{} :: brace below note :: \\underbrace{a}_{n}
\\text{¦} :: words plain writing :: \\text{text}
\\boxed{¦} :: box frame result :: \\boxed{x}
\\cancel{¦} :: cross out strike :: \\cancel{x}
\\tag{¦} :: number of the equation label :: (1)`,
	Calculus: `
\\sum_{¦}^{} :: sum total sigma series :: \\textstyle\\sum
\\prod_{¦}^{} :: product multiply :: \\textstyle\\prod
\\int_{¦}^{} :: integral area :: \\textstyle\\int
\\iint_{¦} :: double integral surface :: \\textstyle\\iint
\\oint_{¦} :: closed integral contour circle :: \\textstyle\\oint
\\lim_{¦ \\to } :: limit :: \\lim
\\frac{d¦}{dx} :: derivative differentiate :: \\frac{df}{dx}
\\frac{\\partial ¦}{\\partial x} :: partial derivative :: \\frac{\\partial f}{\\partial x}
\\,dx¦ :: differential :: dx
\\partial ¦ :: partial
\\nabla ¦ :: gradient del divergence curl
\\Delta ¦ :: laplace difference change
\\infty ¦ :: infinity endless
\\Big|_{¦}^{} :: evaluated at bar :: \\big|_a^b
\\max_{¦} :: maximum largest :: \\max
\\min_{¦} :: minimum smallest :: \\min
\\sup_{¦} :: supremum :: \\sup
\\inf_{¦} :: infimum :: \\inf`,
	Functions: `
\\sin ¦ :: sine
\\cos ¦ :: cosine
\\tan ¦ :: tangent
\\cot ¦ :: cotangent
\\arcsin ¦ :: inverse sine
\\arccos ¦ :: inverse cosine
\\arctan ¦ :: inverse tangent
\\sinh ¦ :: hyperbolic sine
\\cosh ¦ :: hyperbolic cosine
\\tanh ¦ :: hyperbolic tangent
\\exp ¦ :: exponential
\\ln ¦ :: natural logarithm
\\log ¦ :: logarithm
\\log_{¦} :: logarithm base :: \\log_b
\\det ¦ :: determinant
\\dim ¦ :: dimension
\\ker ¦ :: kernel
\\gcd ¦ :: greatest common divisor
\\arg ¦ :: argument angle
\\Pr ¦ :: probability
\\operatorname{¦} :: own function name :: \\operatorname{f}
\\bmod ¦ :: modulo remainder :: a\\bmod b
\\pmod{¦} :: modulo congruent :: (\\text{mod }n)`,
	Greek: `alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega`
		.split(" ").map(x => `\\${x} ¦ :: greek${/^[A-Z]/.test(x) ? " capital" : ""}`).join("\n"),
	Relations: `
= ¦ :: equal
\\neq ¦ :: not equal different unequal
\\approx ¦ :: approximately almost about equal
\\equiv ¦ :: identical congruent equivalent
\\cong ¦ :: congruent isomorphic
\\sim ¦ :: similar distributed
\\simeq ¦ :: similar equal
\\propto ¦ :: proportional
\\coloneqq ¦ :: defined as definition assign
\\leq ¦ :: less or equal smaller at most
\\geq ¦ :: greater or equal larger at least
\\ll ¦ :: much less smaller
\\gg ¦ :: much greater larger
\\prec ¦ :: precedes before
\\succ ¦ :: succeeds after
\\perp ¦ :: perpendicular orthogonal
\\parallel ¦ :: parallel
\\mid ¦ :: divides such that bar
\\nmid ¦ :: does not divide
\\doteq ¦ :: approaches the limit`,
	Operators: `
\\times ¦ :: multiply cross product
\\cdot ¦ :: multiply dot product
\\div ¦ :: divide
\\pm ¦ :: plus minus
\\mp ¦ :: minus plus
\\ast ¦ :: star convolution
\\star ¦ :: star
\\circ ¦ :: composition ring degree
\\bullet ¦ :: dot
\\oplus ¦ :: direct sum xor plus circle
\\otimes ¦ :: tensor product circle
\\odot ¦ :: elementwise hadamard circle
\\wedge ¦ :: wedge exterior and
\\vee ¦ :: join or
\\dagger ¦ :: adjoint conjugate transpose
^{\\top} ¦ :: transpose matrix :: A^{\\top}
^{-1} ¦ :: inverse :: A^{-1}
' ¦ :: prime derivative :: f'
! ¦ :: factorial :: n!
\\degree ¦ :: degree angle temperature
\\angle ¦ :: angle
\\triangle ¦ :: triangle
\\dots ¦ :: dots and so on
\\cdots ¦ :: dots middle
\\vdots ¦ :: dots vertical down
\\ddots ¦ :: dots diagonal
\\quad ¦ :: space gap wide :: \\text{space}
\\, ¦ :: space thin small :: \\text{thin}`,
	Arrows: `
\\to ¦ :: arrow right goes to tends
\\gets ¦ :: arrow left
\\leftrightarrow ¦ :: arrow both
\\mapsto ¦ :: maps to function
\\Rightarrow ¦ :: implies then arrow double
\\Leftarrow ¦ :: follows from arrow double
\\Leftrightarrow ¦ :: if and only if equivalent
\\implies ¦ :: implies long arrow
\\iff ¦ :: if and only if long
\\longrightarrow ¦ :: arrow long right
\\uparrow ¦ :: arrow up
\\downarrow ¦ :: arrow down
\\nearrow ¦ :: arrow up right rises
\\searrow ¦ :: arrow down right falls
\\hookrightarrow ¦ :: arrow inclusion embedding
\\twoheadrightarrow ¦ :: arrow surjection onto
\\rightharpoonup ¦ :: arrow half vector weak
\\rightleftharpoons ¦ :: equilibrium reversible
\\xrightarrow{¦} :: arrow with a text above :: \\xrightarrow{f}`,
	Sets: `
\\in ¦ :: element of in member belongs
\\notin ¦ :: not an element of
\\ni ¦ :: contains owns
\\subset ¦ :: subset inside
\\subseteq ¦ :: subset or equal
\\supset ¦ :: superset
\\supseteq ¦ :: superset or equal
\\cup ¦ :: union or
\\cap ¦ :: intersection and
\\bigcup_{¦} :: union of many :: \\textstyle\\bigcup
\\bigcap_{¦} :: intersection of many :: \\textstyle\\bigcap
\\setminus ¦ :: without difference minus
\\emptyset ¦ :: empty set nothing
\\{ ¦ \\mid \\} :: set builder such that :: \\{x\\mid\\}
\\forall ¦ :: for all every logic
\\exists ¦ :: there exists logic
\\nexists ¦ :: there is no logic
\\neg ¦ :: not logic
\\land ¦ :: and logic
\\lor ¦ :: or logic
\\therefore ¦ :: therefore so
\\because ¦ :: because since
\\top ¦ :: true top
\\bot ¦ :: false bottom contradiction
\\vdash ¦ :: proves
\\models ¦ :: entails satisfies
\\square ¦ :: end of proof qed box`,
	Letters: `
\\mathbb{¦} :: blackboard double numbers :: \\mathbb{A}
\\mathbb{R} ¦ :: real numbers
\\mathbb{N} ¦ :: natural numbers
\\mathbb{Z} ¦ :: integers whole numbers
\\mathbb{Q} ¦ :: rational numbers
\\mathbb{C} ¦ :: complex numbers
\\mathbb{E} ¦ :: expected value mean
\\mathcal{¦} :: script calligraphic :: \\mathcal{L}
\\mathfrak{¦} :: gothic fraktur :: \\mathfrak{g}
\\mathbf{¦} :: bold vector matrix :: \\mathbf{A}
\\boldsymbol{¦} :: bold greek :: \\boldsymbol{\\beta}
\\mathrm{¦} :: upright roman unit :: \\mathrm{kg}
\\vec{¦} :: vector arrow :: \\vec{a}
\\hat{¦} :: hat estimate unit vector :: \\hat{a}
\\bar{¦} :: bar mean average :: \\bar{a}
\\tilde{¦} :: tilde wave :: \\tilde{a}
\\dot{¦} :: dot time derivative speed :: \\dot{a}
\\ddot{¦} :: two dots acceleration :: \\ddot{a}
\\ell ¦ :: small l length
\\hbar ¦ :: planck constant
\\Re ¦ :: real part
\\Im ¦ :: imaginary part
\\aleph ¦ :: infinite cardinal`,
	Tables: `
\\begin{pmatrix} ¦ &  \\\\  &  \\end{pmatrix} :: matrix round brackets :: \\left(\\begin{smallmatrix}a&b\\\\c&d\\end{smallmatrix}\\right)
\\begin{bmatrix} ¦ &  \\\\  &  \\end{bmatrix} :: matrix square brackets :: \\left[\\begin{smallmatrix}a&b\\\\c&d\\end{smallmatrix}\\right]
\\begin{vmatrix} ¦ &  \\\\  &  \\end{vmatrix} :: determinant matrix bars :: \\left|\\begin{smallmatrix}a&b\\\\c&d\\end{smallmatrix}\\right|
\\begin{pmatrix} ¦ \\\\  \\end{pmatrix} :: column vector matrix :: \\left(\\begin{smallmatrix}a\\\\b\\end{smallmatrix}\\right)
\\begin{cases} ¦ &  \\\\  &  \\end{cases} :: cases if otherwise piecewise :: \\left\\{\\begin{smallmatrix}a\\\\b\\end{smallmatrix}\\right.
\\begin{aligned} ¦ &=  \\\\  &=  \\end{aligned} :: several lines steps aligned equations system :: \\begin{smallmatrix}a&=b\\\\&=c\\end{smallmatrix}
\\begin{array}{c|c} ¦ &  \\\\ \\hline  &  \\end{array} :: table lines array :: \\begin{array}{c|c}\\tiny a&\\tiny b\\\\\\hline\\tiny c&\\tiny d\\end{array}`,
	Chemistry: `
\\ce{¦} :: chemistry formula reaction :: \\ce{H2O}
\\ce{¦ -> } :: reaction arrow :: \\ce{A -> B}
\\ce{¦ <=> } :: equilibrium reaction reversible :: \\ce{A <=> B}
\\ce{¦ ->[] } :: reaction with a condition catalyst :: \\ce{A ->[t] B}
\\ce{¦^{2+}} :: ion charge :: \\ce{Ca^{2+}}
\\ce{^{¦}_{}} :: isotope nucleus :: \\ce{^{14}_{6}C}
\\pu{¦} :: unit quantity number :: \\pu{5 m//s}`,
};

/** Whole formulas to begin with. The meaning is their name. */
const EXAMPLES = `
x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a} :: quadratic equation roots
a^2 + b^2 = c^2 :: Pythagoras triangle
f'(x) = \\lim_{h \\to 0} \\frac{f(x + h) - f(x)}{h} :: derivative definition limit
\\int_a^b f(x)\\,dx = F(b) - F(a) :: definite integral area
f(x) = \\sum_{n=0}^{\\infty} \\frac{f^{(n)}(a)}{n!} (x - a)^n :: Taylor series
\\bar{x} = \\frac{1}{n} \\sum_{i=1}^{n} x_i :: mean average statistics
\\sigma = \\sqrt{\\frac{1}{n} \\sum_{i=1}^{n} (x_i - \\mu)^2} :: standard deviation statistics
f(x) = \\frac{1}{\\sigma\\sqrt{2\\pi}} e^{-\\frac{(x - \\mu)^2}{2\\sigma^2}} :: normal distribution gauss
P(A \\mid B) = \\frac{P(B \\mid A)\\,P(A)}{P(B)} :: Bayes probability
\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix} \\begin{pmatrix} x \\\\ y \\end{pmatrix} = \\begin{pmatrix} ax + by \\\\ cx + dy \\end{pmatrix} :: matrix and vector product
|x| = \\begin{cases} x & \\text{if } x \\geq 0 \\\\ -x & \\text{otherwise} \\end{cases} :: cases piecewise function
\\begin{aligned} (a + b)^2 &= (a + b)(a + b) \\\\ &= a^2 + 2ab + b^2 \\end{aligned} :: steps under each other
e^{i\\pi} + 1 = 0 :: Euler complex
\\ce{CH4 + 2 O2 -> CO2 + 2 H2O} :: chemical reaction
`;

const read = (text, group) => text.trim().split("\n").map(line => {
	const [template, words = "", shown] = line.split(" :: ");
	const is_whole = group === "Examples";
	return { words: group === "Tables" ? `${words} begin` : words, text: is_whole ? `${template}¦` : template, name: is_whole ? words : nameOf(template), shown: shown ?? template.replace(" ¦", ""), group, is_whole };
});
const nameOf = x => x.match(/^\\(?:begin\{|left\\?)?([a-zA-Z]+)/)?.[1] ?? { "{}^{¦}": "power", "{}_{¦}": "index", "{}_{¦}^{}": "index and power" }[x] ?? undefined;

const ALL_GROUPS = Object.fromEntries([...Object.entries(GROUPS), ["Examples", EXAMPLES]].map(([group, x]) => [group, read(x, group)]));
const ALL = Object.values(ALL_GROUPS).flat();
for (const x of ALL) x.name ??= x.words;
const USUAL = "frac{¦}{} sqrt{¦} sum_{¦}^{} int_{¦}^{} lim_{¦ pi alpha times cdot pm neq approx leq geq infty in to Rightarrow partial left( begin{pmatrix} begin{cases} vec{¦} hat{¦} bar{¦} text{¦} mathbb{¦} ce{¦}".split(" ").map(x => ALL.find(y => y.text.startsWith(`\\${x}`) && !/[a-z]/i.test(/[a-z]$/.test(x) ? y.text[x.length + 1] : "")));
/** The groups of the palette, with `{ text, name, words, shown }`. */
export const PALETTE = { Usual: [USUAL[0], ...ALL.slice(1, 3), ...USUAL.slice(1)], ...ALL_GROUPS };
const NAMES = [...new Set([...ALL.flatMap(x => [...x.text.matchAll(/\\([a-zA-Z]+)/g)].map(y => y[1])), ..."dfrac tfrac mathsf mathit mathscr widehat widetilde bigl bigr Bigl Bigr left right begin end limits displaystyle textstyle textbf textit coprod iiint ne le ge lt gt colon land wp nsubseteq subsetneq rangle langle varnothing hline qquad color textcolor phantom stackrel overset underset substack ".trim().split(" ")])];
const ENVIRONMENTS = "matrix pmatrix bmatrix Bmatrix vmatrix Vmatrix smallmatrix cases rcases aligned align alignat alignedat gathered gather split array equation".split(" ");

/**
 * The signs for a name or a meaning, the best first.
 *
 * @param {boolean} [is_command] - Whether it is written after `\`.
 */
export function findSigns(query, is_command = false) {
	const text = query.trim().replace(/^\\/, ""), low = text.toLowerCase(), parts = low.split(/\s+/);
	if (!low) return [];
	const rank = ({ name, words, text: template, is_whole }) => {
		if (is_command && (is_whole || !template.startsWith("\\"))) return 9;
		if (!is_whole && template.startsWith("\\")) {
			if (name === text) return 0;
			if (name.startsWith(text)) return 1;
			if (name.toLowerCase().startsWith(low)) return 2;
		}
		if (is_command && low.length < 3) return 9;
		const all = `${words} ${name}`.toLowerCase().split(/\s+/);
		return parts.every(x => all.includes(x)) ? 3 : parts.every(x => all.some(y => y.startsWith(x))) ? 4 : 9;
	};
	return ALL.map(x => [rank(x), x]).filter(([x]) => x < 9).sort(([a, x], [b, y]) => a - b || Number(x.is_whole) - Number(y.is_whole) || (a < 3 ? x.name.length - y.name.length : 0)).map(([, x]) => x);
}

/** Puts a template into a text, and gives the new selection. */
export function insertTemplate(value, a, b, template) {
	const head = value.slice(0, a), has_base = head.trim() && !/[\s$({[&]$/.test(head);
	const [before, after] = (template.startsWith("{}") && has_base ? template.slice(2) : template).split("¦");
	const inner = value.slice(a, b);
	const lead = /\\[a-zA-Z]+$/.test(head) && /^[a-zA-Z]/.test(before) ? " " : ""; // \alpha and then x
	const next = a + lead.length + before.length + inner.length;
	const text = head + lead + before + inner + after + value.slice(b);
	const at = inner && after ? nextPlace(text, next, 1, next + after.length) ?? next : next;
	return [text, at, at];
}

// What is empty and waits for something: {}, [] and the cells of a matrix
function* placesOf(text) {
	for (const x of text.matchAll(/(?<!\\)(?:\{\}|\[\])/g)) yield x.index + 1;
	for (const x of text.matchAll(/(?:(?<!\\)&=?|\\\\|\\hline|\\begin\{(?:array|alignedat|alignat)\}\{[^}]*\}|\\begin\{\w+\*?\}(?!\{))([ \t]*\n?[ \t]*)(?=(?<!\\)&|\\\\|\\end\b|\\hline)/g)) {
		if (x[0].startsWith("\\\\") && /^\\hline/.test(text.slice(x.index + x[0].length))) continue;
		yield x.index + x[0].length - x[1].length + Math.min(1, x[1].length);
	}
}

/**
 * Where the key Tab goes: to the next empty place, or out of the brackets that are around the caret. Nothing, if there is no such place.
 *
 * @param {1 | -1} step
 */
export function nextPlace(text, at, step = 1, end = text.length) {
	const places = [...new Set(placesOf(text))].sort((a, b) => a - b);
	if (step < 0) return places.findLast(x => x < at);
	const next = places.find(x => x > at && x <= end);
	let depth = 0;
	for (let i = at; i < end; i++) {
		if (next !== undefined && i >= next) return next;
		if (text[i] === "\\") {
			const [all, , name] = text.slice(i).match(/^(\\(begin|end|left|right)(?![a-zA-Z])\s*(?:\{\w+\*?\}|\\?[^a-zA-Z\s]|\\[a-zA-Z]+)|\\[^])/) ?? [""];
			if (/^(?:begin|left)$/.test(name)) depth++;
			else if (name && --depth < 0) return i + all.length;
			i += Math.max(1, all.length - 1);
			continue;
		}
		if (/[{[]/.test(text[i])) depth++;
		else if (/[}\]]/.test(text[i]) && --depth < 0) return i + 1 + (text.slice(i + 1, end).match(/^[\^_]?[{[]/)?.[0].length ?? 0); // or into the brackets that follow
	}
	return next;
}

const countOf = (text, regex) => text.match(regex)?.length ?? 0;

/**
 * Closes what was just opened: `{`, `\left(` and `\begin{…}`. Returns the text, with the caret where it was, or nothing if nothing is to be done.
 *
 * @param {string} text - The formula, with what was typed.
 * @param {number} at - The caret in it.
 * @param {string} before - The formula before that.
 */
export function closeItself(text, at, before, is_block = false) {
	const head = text.slice(0, at), tail = text.slice(at);
	if (text.length === before.length - 1) return before[at] === "{" && before[at + 1] === "}" && tail[0] === "}" && !/\\$/.test(head) ? head + tail.slice(1) : undefined; // {} is removed together
	if (text.length !== before.length + 1) return;
	const opened = countOf(text, /(?<!\\)\{/g), closed = countOf(text, /(?<!\\)\}/g);
	let result = text, own = tail;
	if (head.endsWith("}") && tail[0] === "}" && closed > opened) result = head + (own = tail.slice(1)); // it was already there
	const [, name] = head.match(/\\begin\{([a-zA-Z]+\*?)\}$/) ?? [];
	if (name) {
		const quoted = name.replace("*", "\\*");
		if (countOf(result, new RegExp(`\\\\begin\\{${quoted}\\}`, "g")) > countOf(result, new RegExp(`\\\\end\\{${quoted}\\}`, "g"))) return `${head}${is_block ? "\n\n" : "  "}\\end{${name}}${own}`;
	}
	if (result !== text) return result;
	if (/(?<!\\)\{$/.test(head) && opened > closed && !/^[\w\\{]/.test(tail)) return `${head}}${tail}`;
	const [, sign] = head.match(/\\left\s*(\(|\[|\||\\\{|\\\|)$/) ?? [];
	if (sign && countOf(text, /\\left\b/g) > countOf(text, /\\right\b/g)) return `${head}  \\right${{ "(": ")", "[": "]", "\\{": "\\}" }[sign] ?? sign}${tail}`;
}

/** The matrix, or something like it, around a place: where its inside begins and ends. */
export function tableAt(text, at) {
	const open = [];
	for (const x of text.matchAll(/\\(begin|end)\{([a-zA-Z]+\*?)\}(?:(?<=\\begin\{(?:array|alignat|alignedat)\})\{[^}]*\})?/g)) {
		if (x[1] === "begin") { open.push({ name: x[2], begin: x.index + x[0].length }); continue; }
		const table = open.pop();
		if (table && table.begin <= at && x.index >= at) return /^(?:equation|gather)/.test(table.name) ? undefined : { ...table, end: x.index };
	}
}
// The rows of a table, without looking into another one that is inside of it
function rowsOf(inside) {
	const rows = [[0]];
	let depth = 0;
	for (const x of inside.matchAll(/\\begin\b|\\end\b|(?<!\\)[{}]|\\\\|(?<!\\)&/g)) {
		if (x[0] === "{" || x[0] === "\\begin") depth++;
		else if (x[0] === "}" || x[0] === "\\end") depth--;
		else if (!depth && x[0] === "&") rows.at(-1).push(x.index + 1);
		else if (!depth) { rows.at(-1).end = x.index; rows.push([x.index + 2]); }
	}
	rows.at(-1).end = inside.length;
	return rows;
}

/** A new row after the one of the caret. Returns the text and the caret. */
export function addRow(text, at) {
	const table = tableAt(text, at);
	if (!table) return;
	const rows = rowsOf(text.slice(table.begin, table.end)), row = rows.findLast(x => x[0] <= at - table.begin);
	const place = table.begin + row.end, has_lines = /\n/.test(text.slice(table.begin, table.end)), is_last = row === rows.at(-1);
	const head = text.slice(0, place).trimEnd(), tail = text.slice(place);
	const cells = (/^align/.test(table.name) ? " &= " : " & ").repeat(row.length - 1) || " ", begin = ` \\\\${has_lines ? "\n" : " "}`;
	const next = head + begin + (cells.trim() ? cells : "") + (is_last ? has_lines ? "\n" : " " : " ") + tail.trimStart();
	return [next, head.length + begin.length];
}
/** A new column after the one of the caret. */
export function addColumn(text, at) {
	const table = tableAt(text, at);
	if (!table) return;
	const inside = text.slice(table.begin, table.end), rows = rowsOf(inside), row = rows.findLast(x => x[0] <= at - table.begin), column = row.findLastIndex(x => x <= at - table.begin);
	let next = "", from = 0, caret = at;
	for (const x of rows) {
		const end = column + 1 < x.length ? x[column + 1] - 1 : x.end, cell = inside.slice(from, end), trimmed = cell.trimEnd();
		if (x.length <= column || !inside.slice(x[0], x.end).trim() && rows.length > 1 && x === rows.at(-1)) { next += inside.slice(from, x.end); from = x.end; continue; }
		next += `${trimmed} & ${column + 1 < x.length ? " " : cell.slice(trimmed.length) || " "}`;
		if (x === row) caret = table.begin + next.length - (column + 1 < x.length ? 1 : (cell.slice(trimmed.length) || " ").length);
		from = end;
	}
	return [text.slice(0, table.begin) + next + inside.slice(from) + text.slice(table.end), caret];
}

const distance = (a, b) => {
	let row = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) row = row.reduce((next, _, j) => (next.push(j ? Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])) : i), next), []);
	return row.at(-1);
};
const nearest = (name, list) => list.map(x => [distance(name.toLowerCase(), x.toLowerCase()) + (x[0] === name[0] ? 0 : .5), x]).filter(([x]) => x <= Math.max(1, name.length / 2)).sort(([a], [b]) => a - b)[0]?.[1];
const plain = text => text.replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&amp;/g, "&");

/**
 * What is wrong in a formula, in plain words: `{ message, fix }`, or nothing. `fix` is the whole formula without the mistake, if it is sure
 * enough. It reads what KaTeX has drawn, so another library has no such messages.
 *
 * @param {string} html - From `drawMath`.
 */
export function mistakeIn(formula, html) {
	const drawn = html.replace(/<annotation[^]*?<\/annotation>/g, "");
	const error = drawn.match(/class="katex-error"[^>]*title="([^"]*)"/)?.[1];
	if (error === undefined) {
		const [, name] = drawn.match(/color:[^"]*"[^>]*>\\([a-zA-Z]+)</) ?? [];
		if (!name || !new RegExp(`\\\\${name}(?![a-zA-Z])`).test(formula)) return;
		const other = nearest(name, NAMES);
		return { message: `\\${name} isn't known.`, fix: other && formula.replace(new RegExp(`\\\\${name}(?![a-zA-Z])`, "g"), () => `\\${other}`), name: other && `\\${other}` };
	}
	const text = plain(error).replace(/^ParseError: KaTeX parse error: /, "").replace(/ at (?:position \d+|end of input):[^]*$/, ""), at = Number(error.match(/at position (\d+):/)?.[1] ?? 0) - 1;
	const without = (length = 1) => at >= 0 && formula.slice(0, at) + formula.slice(at + length);
	const missing = countOf(formula, /(?<!\\)\{/g) - countOf(formula, /(?<!\\)\}/g);
	let found;
	if (/^Mismatch/.test(text)) { found = text.match(/\\begin\{(.+?)\} matched by \\end\{(.+?)\}/); return { message: `\\begin{${found?.[1]}} is closed by \\end{${found?.[2]}}.`, fix: formula.slice(0, at) + formula.slice(at).replace(/\\end\{[^}]*\}/, `\\end{${found?.[1]}}`), name: `\\end{${found?.[1]}}` }; }
	if ((found = text.match(/^No such environment: (.+)$/))) { const other = nearest(found[1], ENVIRONMENTS); return { message: `There is no \\begin{${found[1]}}.`, fix: other && formula.replaceAll(`{${found[1]}}`, `{${other}}`), name: other && `\\begin{${other}}` }; }
	if (missing > 0 && /Unexpected end of input|got 'EOF'|end of input|Expected '\}'/.test(text)) return { message: missing > 1 ? `${missing} brackets } are missing.` : "A bracket } is missing.", fix: formula.trimEnd() + "}".repeat(missing), name: "Close it" };
	if ((found = text.match(/^Unexpected end of input in a macro argument|^Expected group as argument to '(.+)'/))) return { message: `${found[1] ?? formula.match(/\\[a-zA-Z]+(?=[^\\]*$)/)?.[0] ?? "Something"} needs one more part in brackets, like {x}.` };
	if (/^Expected 'EOF', got '\}'/.test(text)) return { message: "There is a bracket } too many.", fix: without(), name: "Remove it" };
	if (/^Expected 'EOF', got '\\right'/.test(text)) return { message: "\\right is there without a \\left." };
	if (/^Expected 'EOF', got '&'/.test(text)) return { message: "& is only for the columns of a matrix, or of several lines. The sign itself is \\&.", fix: at >= 0 && `${formula.slice(0, at)}\\&${formula.slice(at + 1)}`, name: "\\&" };
	if (/^Expected 'EOF', got '#'/.test(text)) return { message: "The sign # is written as \\#.", fix: at >= 0 && `${formula.slice(0, at)}\\#${formula.slice(at + 1)}`, name: "\\#" };
	if (/^Expected '\\right'/.test(text)) return { message: "\\left needs a \\right with the closing bracket.", fix: `${formula.trimEnd()} \\right.`, name: "\\right." };
	if ((found = text.match(/^Expected group after '(.)'/))) return { message: `Something is missing after ${found[1]}, like ${found[1]}{2}.` };
	if ((found = text.match(/^Double (super|sub)script/))) return { message: `Two ${found[1] === "super" ? "powers" : "indexes"} are after each other. Put the first part into brackets, like {x${found[1] === "super" ? "^2}^3" : "_1}_2"}.` };
	if (/^Expected & or/.test(text)) { const [, name] = [...formula.matchAll(/\\begin\{([^}]+)\}/g)].findLast(x => countOf(formula, new RegExp(`\\\\begin\\{${x[1]}\\}`.replace("*", "\\*"), "g")) > countOf(formula, new RegExp(`\\\\end\\{${x[1]}\\}`.replace("*", "\\*"), "g"))) ?? []; return { message: name ? `\\end{${name}} is missing.` : "\\end is missing.", fix: name && `${formula.trimEnd()} \\end{${name}}`, name: name && `\\end{${name}}` }; }
	if (/^Can't use function '\$'/.test(text)) return { message: "The sign $ is written as \\$ in a formula.", fix: at >= 0 && `${formula.slice(0, at)}\\${formula.slice(at)}`, name: "\\$" };
	return { message: `${text.replace(/'EOF'/g, "the end")}.` };
}

/** Takes the other marks of LaTeX for formulas, like in a paper: `\( \)`, `\[ \]` and `\begin{equation}`. Codes stay as they are. */
export function fromLatex(text) {
	const block = inner => `\n\n$$\n${inner.trim()}\n$$\n\n`;
	return text.split(/(^ {0,3}(`{3,}|~{3,})[^]*?^ {0,3}\2[ \t]*$|`[^`\n]+`|\$\$[^]*?\$\$)/m).map((x, i) => i % 3 === 2 ? "" : i % 3 === 1 ? x : (x ?? "")
		.replace(/\\\[([^]+?)\\\]/g, (_, inner) => block(inner))
		.replace(/\\begin\{(equation|displaymath|math)(\*?)\}([^]+?)\\end\{\1\2\}/g, (_, name, star, inner) => block(inner.replace(/\\label\{[^}]*\}/g, "")))
		.replace(/\\begin\{(align|gather|multline|eqnarray|flalign)(\*?)\}([^]+?)\\end\{\1\2\}/g, (_, name, star, inner) => block(`\\begin{${name === "gather" || name === "multline" ? "gathered" : "aligned"}}\n${inner.replace(/\\label\{[^}]*\}/g, "").trim()}\n\\end{${name === "gather" || name === "multline" ? "gathered" : "aligned"}}`))
		.replace(/\\\(([^]+?)\\\)/g, (_, inner) => `$${inner.trim().replace(/\s*\n\s*/g, " ")}$`)).join("").replace(/\n{3,}/g, "\n\n").replace(/^\n+(?=\$\$)|(?<=\$\$)\n+$/g, "");
}
/** Whether a text has them. */
export const isLatex = text => /\\\([^]+?\\\)|\\\[[^]+?\\\]|\\begin\{(?:equation|align|gather|multline|eqnarray|flalign|displaymath|math)\*?\}/.test(text);
