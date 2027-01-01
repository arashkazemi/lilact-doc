/* What the code editor offers. A | is the place of the caret. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { complete, importFor, pathTo, rankOf, textOf } from "../src/edit/complete.js";

const known = {
	names: [{ name: "Button", kind: "component", path: "src/Button.tsx", props: [{ name: "tone", type: "\"plain\" | \"lilac\"" }, { name: "onPress", type: "() => void" }, { name: "busy", type: "boolean" }] }, { name: "useGarden", kind: "hook", path: "src/hooks.ts" }, { name: "Card", kind: "component", path: "src/parts/Card.tsx", is_default: true }],
	files: ["src/Button.tsx", "src/hooks.ts", "src/parts/Card.tsx", "src/app.css", "src/main.tsx", "README.md"], packages: ["lilact", "zustand"],
};
const at = (text, options) => complete(text.replace("|", ""), text.indexOf("|"), { path: "src/main.tsx", known, ...options });
const first = (text, count = 1, options) => at(text, options)?.items.slice(0, count).map(x => x.title);
const has = (text, name, options) => at(text, options)?.items.find(x => x.title === name);

test("names", () => {
	assert.deepEqual([rankOf("useState", "use"), rankOf("useState", "USE"), rankOf("useState", "us"), rankOf("moveEnd", "me"), rankOf("useState", "tat"), rankOf("useState", "x")], [0, 1, 0, 2, 3, undefined]);
	assert.deepEqual(first("const petals = 1, other = 2;\npet|"), ["petals"]);
	assert.deepEqual(first("ret|", 1), ["return"]);
	assert.equal(at("p|"), undefined); // one letter is too little
	assert.equal(at("|", { is_asked: true }).items.length, 40);
	assert.ok(has("r|", "return", { is_asked: true }));
	assert.equal(at("const pet|"), undefined); // a new name
	for (const x of ["// ret|", "\"ret|\"", "`ret|`", "/ret|/", "1ret|", "<p>ret|</p>", "<p>\n\tret|\n</p>"]) assert.equal(at(x), undefined, x);
	assert.ok(has("<p>{ret|}</p>", "return") && has("`${ret|}`", "return"));
	assert.equal(at("const returned = 1; return|").is_known, true); // Enter is a new line then
	assert.equal(at("retu|rn"), undefined);
	assert.equal(complete("# ret", 5, { path: "README.md" }), undefined);
});

test("with their imports", () => {
	assert.deepEqual(has("useGar|", "useGarden").add, { name: "useGarden", from: "./hooks", is_default: undefined });
	assert.equal(has("import { useGarden } from './hooks';\nuseGar|", "useGarden").add, undefined);
	assert.deepEqual(has("useSt|", "useState").add, { name: "useState", from: "lilact" });
	assert.deepEqual(has("import { useRef } from \"react\";\nuseSt|", "useState").add, { name: "useState", from: "react" });
	const put = (code, add) => { const x = importFor(code, add); return code.slice(0, x.at) + x.text + code.slice(x.at); }, a = { name: "a", from: "m" };
	assert.equal(put("import { b } from \"m\";\nb;", a), "import { b, a } from \"m\";\nb;");
	assert.equal(put("import {\n\tb,\n\tc,\n} from 'm'", a), "import {\n\tb,\n\tc, a\n} from 'm'");
	assert.equal(put("import B from \"m\";", a), "import B, { a } from \"m\";");
	assert.equal(put("import { b } from \"m\";", { ...a, is_default: true }), "import a, { b } from \"m\";");
	assert.equal(put("import type { B } from \"m\";\nimport * as c from \"m\";\n", a), "import type { B } from \"m\";\nimport * as c from \"m\";\nimport { a } from \"m\";\n");
	assert.equal(put("import b from 'b'\nimport 'c.css'\n\nb", a), "import b from 'b'\nimport 'c.css'\nimport { a } from 'm'\n\nb");
	assert.equal(put("/* License */\n\nb;", a), "/* License */\n\nimport { a } from \"m\";\n\nb;");
	assert.equal(put("/** Of b */\nconst b = 1;", a), "import { a } from \"m\";\n\n/** Of b */\nconst b = 1;");
	assert.equal(put("", a), "import { a } from \"m\";\n\n");
	assert.deepEqual([pathTo("src/a.ts", "src/b.ts"), pathTo("src/a.ts", "src/parts/c.tsx"), pathTo("src/x/a.ts", "lib/c.js"), pathTo("a.ts", "src/index.ts"), pathTo("a.js", "b.js", "from './c.js'"), pathTo("a.ts", "b.ts", "from './c.js'"), pathTo("src/a.ts", "src/a.css")], ["./b", "./parts/c", "../../lib/c", "./src", "./b.js", "./b.js", "./a.css"]);
});

test("imports", () => {
	assert.deepEqual(first("import x from \"|\"", 2), ["lilact", "zustand"]);
	assert.deepEqual(at("import x from \"./|\"").items.map(x => x.title), ["./hooks", "./Button", "./app.css", "./parts/Card"]);
	assert.deepEqual(first("import { use| } from \"./hooks\"", 3), ["useGarden"]);
	assert.deepEqual(first("import { useS| } from \"lilact\"", 1), ["useState"]);
});

test("tags and attributes", () => {
	assert.deepEqual(first("<Bu|", 2), ["Button", "button"]);
	assert.deepEqual(has("<Car|", "Card").add, { name: "Card", from: "./parts/Card", is_default: true });
	assert.deepEqual(first("return <di|", 2), ["div", "dialog"]);
	assert.ok(!has("useState<Bu|", "button")); // a type
	assert.deepEqual(has("<main><ul><li>a</li><br/></|", "ul")?.insert, "ul>");
	assert.deepEqual(has("<main><ul><li/></ul></|", "main")?.insert, "main>");
	assert.deepEqual(has("<p>a<br>{b > 1 && <i/>}c</|", "p")?.insert, "p>");
	assert.deepEqual(first("<><b>a</b></|"), [">"]);
	assert.deepEqual(first("<p>Hello<Bu|"), ["Button"]);
	const attribute = (x, name) => { const y = has(x, name); return y && [y.insert, y.back]; };
	assert.deepEqual(attribute("<Button to|", "tone"), ["tone=\"\"", 1]);
	assert.deepEqual(attribute("<Button tone=\"a\" on|", "onPress"), ["onPress={}", 1]);
	assert.deepEqual(attribute("<Button\n\tonPress={() => { a > b; }}\n\tbu|", "busy"), ["busy", 0]);
	assert.deepEqual(attribute("<p cl|>", "className"), ["className=\"\"", 1]);
	assert.deepEqual(attribute("<p st|", "style"), ["style={{}}", 2]);
	assert.ok(!has("<p className=\"a\" cl|", "className") && !has("<p>a</p> cl|", "className"));
	assert.deepEqual(first("<Button tone=\"|\"", 9), ["plain", "lilac"]);
	assert.deepEqual(first("<button type=\"s|\"", 9), ["submit"]);
	assert.equal(at("<p title=\"ret|\""), undefined);
	assert.deepEqual(attribute("<p style={{ backgroundCo|", "backgroundColor") ?? attribute("<p style={{ backg|", "background"), ["background: ", undefined]);
});

test("what something has", () => {
	assert.deepEqual(first("Math.flo|"), ["floor"]);
	assert.ok(has("JSON.|", "stringify") && has("items.ma|", "map") && has("event.pre|", "preventDefault") && has("inputRef.|", "current") && has("console.l|", "log"));
	assert.deepEqual(first("plant.name; plant.price; plant.|", 2), ["name", "price"]);
	assert.ok(has("const a = { ...pla|; const plants = 1", "plants"));
	assert.equal(at("1.|"), undefined);
	assert.ok(has("function Button(props) { props.to| }", "tone", { path: "src/Button.tsx" }));
});

test("styles", () => {
	const css = { path: "a.css" };
	assert.deepEqual(has("p { backg|", "background", css)?.insert, "background: ");
	assert.ok(has("p { color: red; displ|", "display", css) && has("p { display: gr|", "grid", css));
	assert.deepEqual(first(":root { --lilac: 1; } p { color: var(|", 1, css), ["--lilac"]);
	assert.deepEqual(has("p { width: cl|", "clamp", css), { id: "clamp", title: "clamp", insert: "clamp()", back: 1, hint: undefined });
	assert.equal(at("/* disp| */", css), undefined);
	assert.equal(at("disp|", css), undefined); // a selector
});

test("what is there already isn't written again", () => {
	const item = { title: "title", insert: "title=\"\"", back: 1 };
	assert.deepEqual([textOf(item, " />"), textOf(item, "=\"a\""), textOf({ title: "div", insert: "div>" }, ">").text, textOf({ title: "color", insert: "color: " }, ": red").text], [{ text: "title=\"\"", back: 1 }, { text: "title", back: 0 }, "div", "color"]);
	assert.deepEqual([at("Math.fl|").is_sure, at("Math.floor|")?.is_sure, at("const own = 1; own|")?.is_sure, at("useGarden|").is_sure, at("|", { is_asked: true }).is_sure], [true, undefined, undefined, true, false]);
});

test("it never fails, wherever the caret is", () => {
	for (const [path, code] of Object.entries({ "src/a.tsx": "import a, { b } from \"./c\";\n/** x */\nexport const C = ({ d = 1, ...e }) => { const [f, g] = useState<string>(`${d}\"`); return <a.b {...e} x=\"1\" y={{ z: /[<>]/ }}>text {f?.[0].x} <br/></a.b>; };", "a.css": ".a:hover > b { --c: 1px; color: var(--c); }\n@media (min-width: 1px) { p { margin: calc(1px + 2%) } }" })) {
		for (let i = 0; i <= code.length; i++) for (const text of [code, code.slice(0, i)]) for (const is_asked of [true, false]) {
			const found = complete(text, i, { path, known, is_asked });
			if (found) assert.ok(found.items.length <= 40 && text.slice(found.from, i) === found.text);
		}
	}
});
