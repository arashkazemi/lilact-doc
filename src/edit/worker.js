/*
	Makes the pages again in the browser, without disturbing the writing.
*/

import "./dom.js"; // it should be before lilact

const editor = import("./editor.js");

onmessage = async ({ data }) => {
	try { postMessage({ result: (await editor).drawPack(data.pack) }); }
	catch ({ message, reason, template, line }) { postMessage({ error: message, reason, template, line }); }
};
