/*
	lilact-doc: the documentation of a project, from its code and its Markdown files.

	This works in a page and in Node. What needs the disk is in lilact-doc/node.
*/

import "./dom.js"; // it should be before lilact
import { headingsOf, textOfBlocks } from "./doc.js";
import { searchItems as itemsOf } from "./search.js";

export { readCode } from "./code.js";
export { createIndex, KINDS, headingsOf, readDoc } from "./doc.js";
export { highlight } from "./highlight.js";
export { parseInline, parseMarkdown, plainText } from "./markdown.js";
export { search } from "./search.js";
export { drawApp, drawSite, Editable, Raw, useSite } from "./site.js";

/** Makes the list that `search` looks into. */
export const searchItems = doc => itemsOf(doc, { headingsOf, textOfBlocks });
export { checkDoc } from "./check.js";
