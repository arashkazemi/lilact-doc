/*
	Draws the finished blocks with the templates of the site, so a text looks the same while it is written.
*/

import Lilact from "lilact";
import { decorate, htmlOf } from "./decorate.js";

/**
 * @param {object} drawer - From `makeDrawer`.
 * @param {import("./Editor.js").Editor} editor
 * @param {object} page - `path`, that the links begin from, and `href`, the address of the page.
 * @returns {(chunk: object, place: { id?: string, notes: string[] }) => string}
 */
export function makeDraw(drawer, editor, { path, href = "index.html", shift = 0, entry_href }) {
	return (chunk, { id, notes }) => {
		const { source, kind } = chunk;
		if (kind === "definition" || kind === "tags") return `<div class="source-text ${kind}-source">${htmlOf(decorate(source, kind, editor.options))}</div>`;

		const site = drawer.siteOf({ href, entry_href }), { parsed } = editor;
		const document = site.doc.parse(source, path);
		document.links = parsed.links;
		document.notes = Object.defineProperty(new Map(parsed.notes), "size", { value: 0 }); // they are blocks of their own here
		let html = drawer.drawIn(site, Lilact.createElement(drawer.templates.Markdown, { document, shift }));

		const [heading] = site.page.headings;
		if (id && heading && heading.id !== id) html = html.replace(`id="${heading.id}"`, `id="${id}"`).replace(`href="#${heading.id}"`, `href="#${id}"`);
		const names = [...new Set([...source.matchAll(/\[\^([^\]\s]+)\]/g)].map(x => x[1].toLowerCase()).filter(x => parsed.notes.has(x)))];
		return names.length ? html.replace(/<a href="#note-(\d+)" id="note-of-\1">\1<\/a>/g, (_, x) => `<a>${notes.indexOf(names[x - 1]) + 1}</a>`) : html;
	};
}
