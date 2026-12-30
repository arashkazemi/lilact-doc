/*
	What is copied from a page or from a text editor, as Markdown. It needs a browser.
*/

const BLOCKS = /^(?:P|DIV|SECTION|ARTICLE|HEADER|FOOTER|MAIN|ASIDE|NAV|FIGURE|FIGCAPTION|H[1-6]|UL|OL|LI|TABLE|PRE|BLOCKQUOTE|HR|DL|DT|DD|ADDRESS|DETAILS|SUMMARY)$/;

const escapeText = text => text.replace(/([\\`*_[\]<]|(?<=^|\s)[#>](?=\s))/g, "\\$1").replace(/\\_(?=\w)(?<=\w\\_)/g, "_");

/** @returns {string | undefined} Nothing if the HTML has only the look of the text, and no structure. */
export function toMarkdown(html) {
	const { body } = new DOMParser().parseFromString(html, "text/html");
	for (const x of body.querySelectorAll("script, style, meta, link, title, template, button, svg, [aria-hidden=true], .katex-html")) x.remove();
	if (!body.querySelector("h1,h2,h3,h4,h5,h6,ul,ol,strong,em,a[href],table,pre,blockquote,img[src],annotation,b:not([style*='normal']),i,code")) return;
	return blocks(body).replace(/\n{3,}/g, "\n\n").trim();
}

const isBlock = node => node.nodeType === 1 && (BLOCKS.test(node.tagName) || node.tagName === "B" && node.querySelector("p, div, ul, ol, h1, h2, h3")); // Google Docs puts all in a <b>

function blocks(element) {
	const parts = [];
	let line = [];
	const flush = () => {
		const text = line.map(inline).join("").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
		if (text) parts.push(text);
		line = [];
	};
	for (const node of element.childNodes) {
		if (!isBlock(node)) { line.push(node); continue; }
		flush();
		const text = block(node);
		if (text) parts.push(text);
	}
	flush();
	return parts.join("\n\n");
}

function block(node) {
	const { tagName: name } = node;
	if (/^H[1-6]$/.test(name)) { const text = inlines(node).replace(/\s+/g, " ").trim().replace(/^\*\*(.*)\*\*$/, "$1"); return text && `${"#".repeat(name[1])} ${text}`; }
	if (name === "HR") return "---";
	if (name === "PRE") {
		const code = node.textContent.replace(/\n$/, ""), language = (node.querySelector("code") ?? node).className.match(/lang(?:uage)?-([\w+#-]+)/)?.[1] ?? "";
		const fence = "`".repeat(Math.max(3, ...[...code.matchAll(/`{3,}/g)].map(x => x[0].length + 1)));
		return `${fence}${language}\n${code}\n${fence}`;
	}
	if (name === "BLOCKQUOTE") return blocks(node).replace(/^/gm, "> ").replace(/^> $/gm, ">");
	if (name === "UL" || name === "OL") {
		let number = Number(node.getAttribute("start") ?? 1);
		return [...node.children].map(x => {
			if (x.tagName === "UL" || x.tagName === "OL") return block(x).replace(/^/gm, "  ");
			const box = x.querySelector(":scope > input[type=checkbox], :scope > p > input[type=checkbox], :scope > label > input[type=checkbox]");
			const mark = `${name === "UL" ? "-" : `${number++}.`} `;
			return `${mark}${box ? box.checked ? "[x] " : "[ ] " : ""}${blocks(x).replace(/\n\n(?=\s*(?:[-*]|\d+\.) )/g, "\n").replace(/\n(?=.)/g, `\n${" ".repeat(mark.length)}`)}`;
		}).join("\n");
	}
	if (name === "TABLE") {
		const rows = [...node.rows].map(row => [...row.cells].map(x => inlines(x).replace(/\s+/g, " ").trim().replace(/\|/g, "\\|")));
		const width = Math.max(0, ...rows.map(x => x.length));
		if (!width) return "";
		if (rows.length === 1) return rows[0].filter(Boolean).join("\n\n"); // only for the layout
		const line = row => `| ${Array.from({ length: width }, (_, i) => row[i] ?? "").join(" | ")} |`;
		return [line(rows[0]), `|${" --- |".repeat(width)}`, ...rows.slice(1).map(line)].join("\n");
	}
	return blocks(node);
}

const inlines = element => [...element.childNodes].map(inline).join("");

function inline(node) {
	if (node.nodeType === 3) return escapeText(node.data.replace(/\s+/g, " "));
	if (node.nodeType !== 1) return "";
	const { tagName: name, style = {} } = node;
	const wrap = (mark, text) => { const [, a, inner, b] = text.match(/^(\s*)([^]*?)(\s*)$/); return inner ? `${a}${mark}${inner}${mark}${b}` : text; };
	const formula = node.classList?.contains("katex") && node.querySelector("annotation")?.textContent;
	if (formula) return node.closest(".katex-display") ? `$$${formula}$$` : `$${formula}$`;
	if (name === "BR") return "\\\n";
	if (name === "CODE" || name === "KBD" || name === "SAMP") return node.textContent.trim() ? `\`${node.textContent}\`` : "";
	if (name === "IMG") return /^https?:/.test(node.getAttribute("src") ?? "") ? `![${node.alt}](${node.getAttribute("src")})` : "";
	const text = inlines(node);
	if (name === "A") { const href = node.getAttribute("href") ?? ""; return /^(?:https?:|mailto:)/.test(href) && text.trim() ? href === text.trim() ? `<${href}>` : `[${text.trim()}](${href})` : text; }
	if (/^(?:STRONG|B)$/.test(name) && style.fontWeight !== "normal" || /^(?:bold|[6-9]00)$/.test(style.fontWeight)) return wrap("**", text);
	if (/^(?:EM|I)$/.test(name) && style.fontStyle !== "normal" || style.fontStyle === "italic") return wrap("*", text);
	if (/^(?:DEL|S|STRIKE)$/.test(name)) return wrap("~~", text);
	return isBlock(node) ? `${text} ` : text;
}
