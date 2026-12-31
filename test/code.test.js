import assert from "node:assert/strict";
import test from "node:test";
import { readCode, readDoc, search, searchItems } from "../src/index.js";

const read = (files, options) => {
	files = typeof files === "string" ? { "a.tsx": files } : files;
	return readDoc({ entries: [Object.keys(files)[0]], resolver: x => files[x], name: "my-package", ...options });
};
const only = (...x) => read(...x).modules[0].entries[0];

test("the kinds", () => {
	const doc = read(`
		export const Box = ({ size }) => <b>{size}</b>;
		export function useBox() {}
		export const join = (a, b) => a + b;
		export class Store { close() {} }
		export type Size = 1 | 2;
		export const LIMIT = 3;
	`);
	assert.deepEqual(doc.modules[0].entries.map(x => [x.name, x.kind]), [["Box", "component"], ["useBox", "hook"], ["join", "function"], ["Store", "class"], ["LIMIT", "constant"], ["Size", "type"]]);
	assert.equal(doc.find("Store.close").href, "api/my-package.html#Store.close");
});

test("the name of a default export that is wrapped", () => {
	const { modules: [{ entries: [entry] }] } = readDoc({ name: "area", resolver: x => ({ "a.tsx": "/** A field. */\nconst Area = (props: { rows: number }, ref) => <textarea ref={ref}/>;\nexport default React.memo(/* pure */ React.forwardRef(Area));" })[x], entries: ["a.tsx"] });
	assert.deepEqual([entry.name, entry.kind, entry.is_default], ["Area", "component", true]);
});

test("the order", () => {
	const code = "export type B = 1; export function c() {} export type A = 1;";
	const names = sort => read(code, { sort }).modules[0].entries.map(x => x.name).join("");
	assert.deepEqual([names(), names("name"), names(["source-order"])], ["cBA", "ABc", "BcA"]);
});

test("props from the types and from the comments", () => {
	const typed = only(`
		interface Base { /** Another class. */ className?: string }
		interface Props extends Base { /** How large it is. */ size?: number }
		/** A box. */
		export function Box({ size = 2 }: Props) { return <b/>; }
	`);
	assert.equal(typed.summary, "A box.");
	assert.deepEqual(typed.signatures[0].params[0].members.map(x => [x.name, x.type, x.default, x.description]), [["size", "number", "2", "How large it is."], ["className", "string", undefined, "Another class."]]);

	const plain = only(`
		/**
		 * @param {object} props
		 * @param {number} props.size - How large it is.
		 */
		export const Box = memo(({ size }) => <b/>);
	`);
	assert.equal(plain.kind, "component");
	assert.deepEqual(plain.signatures[0].params[0].members.map(x => [x.name, x.type, x.description]), [["size", "number", "How large it is."]]);
});

test("overloads, examples and tags", () => {
	const x = only(`
		/**
		 * Joins them.
		 * @param a - The first one.
		 * @returns {string} Both.
		 * @example
		 * join(1, 2)
		 * @deprecated Use \`plus\`.
		 * @category Texts
		 */
		export function join(a: string): string;
		export function join(a: number): number;
		export function join(a: any) { return a; }
	`);
	assert.equal(x.signatures.length, 2);
	assert.equal(x.examples[0].code, "join(1, 2)");
	assert.equal(x.deprecated, "Use `plus`.");
	assert.equal(x.category, "Texts");
});

test("files that lead to others", () => {
	const doc = read({
		"index.ts": "export * from './Box.js'; export { a as b } from './a'; export { c } from 'my-package/c'; export { x } from 'another';",
		"Box.tsx": "export const Box = () => <b/>;",
		"a/index.ts": "/** A. */ export const a = 1; export const hidden = 2;",
		"c.js": "export const c = 1; /** @internal */ export const d = 1;",
	});
	assert.deepEqual(doc.modules.flatMap(x => x.entries.map(y => `${x.name}.${y.name}`)), ["Box.Box", "a.b", "c.c"]);
	assert.deepEqual(doc.warnings, []);
});

test("the description of a module", () => {
	const doc = read({
		"a.tsx": "/*\n\tMIT License\n\tCopyright (c) 2026\n*/\n\n/**\n * About `Box`.\n *\n * ## More\n */\n\nimport x from \"y\";\n\n/** A box. */\nexport const Box = () => <b/>;",
		"a.md": "It is beside the file.",
	});
	const [module] = doc.modules;
	assert.equal(module.text, "About `Box`.\n\n## More");
	assert.equal(module.guide.blocks[0].text, "It is beside the file.");
	assert.equal(module.entries[0].text, "A box.");
});

test("code that can't be read is told, and the rest is documented", () => {
	const doc = read({ "a.ts": "export * from './b'; export const a = 1;", "b.ts": "export const = ;" });
	assert.equal(doc.modules[0].entries[0].name, "a");
	assert.match(doc.warnings[0], /^b\.ts, line 1: /);
});

test("the search", () => {
	const doc = read({
		"a.tsx": "/** Runs an effect. */ export function useEffect() {} export function useState() {} /** Keeps {@link useState} away. */ export function memo() {}",
		"R.md": "# Hi\n\nWelcome.\n\n## Hot reload\n\nThe state is kept.",
	}, { readme: "R.md" });
	const items = searchItems(doc);
	const find = (...x) => search(items, ...x)[0]?.n;
	assert.deepEqual([find("useeffect"), find("uE"), find("usestaet"), find("hot rel"), find("state", "guide"), find("nothing-like-it")], ["useEffect", "useEffect", "useState", "Hot reload", "Hot reload", undefined]);
	assert.equal(items.find(x => x.n === "memo").s, "Keeps useState away.");
});

test("links to names, but not inside a code", () => {
	const doc = read("export const Box = () => <b/>;");
	const text = "{@link Box} [[Box|a box]] `{@link Box}` ``a ` [[Box]]``\n\n```\n{@link Box}\n```\n\n{@link Box}";
	const [first, code, last] = doc.parse(text).blocks;
	assert.equal(first.text, "[`Box`](name:Box) [a box](name:Box) `{@link Box}` ``a ` [[Box]]``");
	assert.equal(code.text.trim(), "{@link Box}");
	assert.equal(last.text, "[`Box`](name:Box)");
});

test("the components of a package that only has its types", () => {
	const x = only({ "a.d.ts": "/** A box. */\nexport declare const Box: React.ForwardRefExoticComponent<{ /** How large it is. */ size?: number } & React.RefAttributes<HTMLElement>>;" });
	assert.equal(x.kind, "component");
	assert.deepEqual(x.signatures[0].params[0].members.map(x => [x.name, x.type, x.description]), [["size", "number", "How large it is."]]);
});

test("the description can be after a tag that is alone", () => {
	const [{ entries: [x] }] = readCode({ entries: ["a.js"], resolver: x => x === "a.js" ? "/**\n * @class\n * One.\n *\n * Two.\n * @example\n * new A\n */\nexport class A {}" : undefined });
	assert.deepEqual([x.text, x.examples.length], ["One.\n\nTwo.", 1]);
});

test("a second name of a function, and other names of parameters", () => {
	const [module] = readCode({ entries: ["a.js"], resolver: x => x === "a.js" ? "/**\n * One.\n * @param {string} a - The a.\n * @returns {string} All.\n */\nexport function one(a) {}\n\n/** The same as one. */\nexport const two = one;\n\n/**\n * @param props\n * @param props.aria-label - The label.\n */\nexport function Three({ \"aria-label\": label, _own }) { return <b/>; }" : undefined });
	const { two, Three } = Object.fromEntries(module.entries.map(x => [x.name, x]));
	assert.deepEqual([two.text, two.signatures[0].params[0].description, two.signatures[0].returns], ["The same as one.", "The a.", "string"]);
	assert.deepEqual(Three.signatures[0].params[0].members.map(x => [x.name, x.description]), [["aria-label", "The label."]]);
});

test("a heading without a text doesn't stop the search", () => {
	const doc = readDoc({ pages: ["a.md"], resolver: name => name === "a.md" ? "# Guide\n\n##\n\nSome words.\n" : undefined, name: "x" });
	const items = searchItems(doc);
	assert.ok(items.every(x => typeof x.n === "string"));
	assert.ok(search(items, "words").length > 0);
});
