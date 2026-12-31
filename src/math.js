/*
	Draws the formulas. It is the only place that knows KaTeX, so another library can take its place with the option `drawMath`.
*/

import katex from "../dist/katex/katex.js"; // made by scripts/build.mjs, with the formulas of chemistry: \ce{2H2 + O2 -> 2H2O}

/**
 * @param {string} formula - In the language of LaTeX.
 * @param {boolean} is_block - Whether it has its own line.
 * @param {boolean} [has_marks] - Whether it has the marks of the editor, from `withMarks`.
 * @returns {string} HTML. If the formula has a mistake, it is shown in red with the reason.
 */
export function drawMath(formula, is_block, has_marks = false) {
	return katex.renderToString(formula, { displayMode: is_block, throwOnError: false, strict: false, errorColor: "var(--removed)", trust: has_marks && (({ command }) => command === "\\htmlData") });
}
drawMath.can_mark = true;
