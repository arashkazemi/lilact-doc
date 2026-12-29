/*
	Draws the formulas. It is the only place that knows KaTeX, so another library can take its place with the option `drawMath`.
*/

import katex from "katex";
import "katex/contrib/mhchem"; // \ce{2H2 + O2 -> 2H2O}

/**
 * @param {string} formula - In the language of LaTeX.
 * @param {boolean} is_block - Whether it has its own line.
 * @returns {string} HTML. If the formula has a mistake, it is shown in red with the reason.
 */
export function drawMath(formula, is_block) {
	return katex.renderToString(formula, { displayMode: is_block, throwOnError: false, strict: false, errorColor: "var(--removed)" });
}
