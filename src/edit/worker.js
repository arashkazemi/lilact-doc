/*
	Makes the pages again in the browser, without disturbing the writing.
*/

import "./dom.js"; // it should be before lilact

const editor = import("./editor.js");

onmessage = async ({ data }) => {
	try { postMessage({ id: data.id, result: (await editor).drawPack(data.pack) }); }
	catch (error) { postMessage({ id: data.id, error: error.message }); }
};
