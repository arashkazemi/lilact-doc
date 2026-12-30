/*
	What can be put into a text. `|` is the place of the caret.
*/

export const KINDS_OF_BLOCKS = [
	{ id: "paragraph", title: "Text", icon: "text", hint: "" },
	{ id: "heading 1", title: "Heading 1", icon: "heading", hint: "#", words: "title" },
	{ id: "heading 2", title: "Heading 2", icon: "heading", hint: "##", words: "section" },
	{ id: "heading 3", title: "Heading 3", icon: "heading", hint: "###" },
	{ id: "list", title: "List", icon: "list", hint: "-", words: "bullets" },
	{ id: "numbers", title: "Numbered list", icon: "numbers", hint: "1.", words: "ordered" },
	{ id: "tasks", title: "Tasks", icon: "tasks", hint: "- [ ]", words: "todo check" },
	{ id: "quote", title: "Quote", icon: "quote", hint: ">" },
	{ id: "note note", title: "Note", icon: "note", hint: "> [!NOTE]", words: "info callout" },
	{ id: "note tip", title: "Tip", icon: "note", words: "callout" },
	{ id: "note important", title: "Important", icon: "note", words: "callout" },
	{ id: "note warning", title: "Warning", icon: "note", words: "callout" },
	{ id: "note caution", title: "Caution", icon: "note", words: "callout danger" },
	{ id: "code", title: "Code", icon: "code", hint: "```" },
];

export const TEMPLATES = [
	{ id: "live", title: "Live example", icon: "live", hint: "```jsx live", words: "component run", text: "```jsx live\n|\n```" },
	{ id: "table", title: "Table", icon: "table", hint: "|", text: "|     |     |\n| --- | --- |\n|     |     |" },
	{ id: "formula", title: "Formula", icon: "formula", hint: "$$", words: "math katex latex equation", text: "$$\n|\n$$" },
	{ id: "picture", title: "Picture", icon: "picture", hint: "![", words: "image photo", is_file: true },
	{ id: "rule", title: "Line", icon: "rule", hint: "---", words: "divider separator", text: "---", is_closed: true },
	{ id: "footnote", title: "Footnote", icon: "footnote", hint: "[^1]" },
];

export const TAGS = ["param name - ", "returns ", "example\n", "throws ", "deprecated ", "see ", "since ", "category "].map(x => ({ id: `@${x}`, title: `@${x.match(/^\w+/)[0]}`, icon: "tag", is_tag: true }));

/** The ones that match what is written after `/`, the best first. */
export function findItems(items, query) {
	const text = query.toLowerCase().trim();
	if (!text) return items;
	const rank = x => { const title = x.title.toLowerCase(), all = `${title} ${x.words ?? ""} ${x.hint ?? ""}`; return title.startsWith(text) ? 0 : ` ${all}`.includes(` ${text}`) ? 1 : title.includes(text) ? 2 : 3; };
	return items.map(x => [rank(x), x]).filter(([x]) => x < 3).sort(([a], [b]) => a - b).map(([, x]) => x);
}
