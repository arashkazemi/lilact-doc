import assert from "node:assert/strict";
import test from "node:test";
import { checkDoc, readDoc } from "../src/index.js";

const check = (files, options) => checkDoc(readDoc({ name: "a", package_name: "a", resolver: x => files[x], entries: Object.keys(files).filter(x => /\.[jt]sx?$/.test(x)), pages: Object.keys(files).filter(x => x.endsWith(".md")) }), { hasFile: x => x in files || x === "docs", ...options });
const wrong = (...x) => check(...x).problems.filter(y => y.is_wrong).map(y => y.message);

test("what is missing", () => {
	const { problems, described, count } = check({ "a.tsx": "/** One. */\nexport function a(b: number) {}\nexport const Cee = ({ size = 1 }: { size?: number }) => <b/>;\nexport type D = { e: 1 };\n/** F. */\nexport class F {\n\tg() {}\n}\n" });
	assert.deepEqual([described, count], [2, 3]);
	assert.deepEqual(problems.map(x => [x.name, x.message, Boolean(x.is_minor)]).sort(), [
		["Cee", "It has no description.", false], ["Cee", "size has no description.", false],
		["D", "It has no description.", true], ["D", "e has no description.", true], ["F.g", "It has no description.", true], ["a", "b has no description.", false],
	]);
});

test("what is wrong in the comments", () => {
	assert.deepEqual(wrong({ "a.js": "/**\n * One.\n * @param size - a\n * @param other - b\n */\nexport function a(size) {}\n" }), ["The comment describes other, but a takes size."]);
	for (const code of ["/** @param b */\nexport function a(_b) {}", "/** @param b.c */\nexport function a(b) {}", "/** @param c */\nexport function a({ c }) {}", "/** @param b */\nexport function a() {}", "/** @param b */\nexport function a(...b) {}"]) assert.deepEqual(wrong({ "a.js": code }), [], code);
	assert.deepEqual(wrong({ "a.js": "/** See {@link nothing}, {@link a.b}, {@link a#b} and [[a]]. */\nexport function a() {}" }), ["nothing isn't a public name of the code."]);
});

test("what is wrong in the pages", () => {
	const page = "# One\n\n[a](#one) [b](#two) [c](#Three) [d](b.md) [e](docs) [f](no.md) [g](https://x.y) ![h](h.png)\n\n<a name='three'></a>\n\n- [i](#four)\n\n```js\nimport { a, b } from \"a\";\n```\n\n```jsx live\n<b\n```\n";
	const found = wrong({ "a.md": page, "b.md": "# B", "a.js": "/** A. */\nexport const a = () => {};" });
	assert.deepEqual(found.slice(0, 4), ["There is no section #two.", "The link to no.md leads nowhere.", "The picture h.png isn't there.", "There is no section #four."]);
	assert.equal(found[4], "An example imports b, that a doesn't export.");
	assert.match(found[5], /^An example can't run: /);
	assert.equal(found.length, 6);
	assert.deepEqual(wrong({ "a.md": "[f](no.md)" }, { hasFile: undefined }), []);

	// what is exported from another package has no entry
	const using = "```js\nimport { b, c } from \"a\";\n```\n", a = "/** A. */\nexport const a = 1;\n";
	assert.deepEqual(wrong({ "a.md": using, "a.js": `${a}import * as b from "b";\nexport { b };\nexport { c } from "c";` }), []);
	assert.deepEqual(wrong({ "a.md": using, "a.js": `${a}export * from "b";` }), []);
	assert.equal(wrong({ "a.md": using, "a.js": `${a}export { b } from "b";` }).length, 1);
});
