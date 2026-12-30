/*
	Makes dist/editor.js, with the templates, the styles and KaTeX in it. Only lilact stays outside.
*/

import esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const short = async css => (await esbuild.transform(css, { loader: "css", minify: true, target: ["chrome123", "firefox128", "safari17.5"] })).code;

const katex = path.join(root, "node_modules/katex/dist");
const katex_css = fs.readFileSync(path.join(katex, "katex.min.css"), "utf8").replace(/,url\([^)]*\) format\("(?:woff|truetype)"\)/g, "");

const theme = {
	name: "theme",
	setup(build) {
		build.onResolve({ filter: /^virtual:theme$/ }, () => ({ path: "theme", namespace: "theme" }));
		build.onLoad({ filter: /.*/, namespace: "theme" }, async () => {
			const files = Object.fromEntries(fs.readdirSync(path.join(root, "theme")).filter(x => x.endsWith(".jsx")).map(x => [x, read(`theme/${x}`)]));
			for (const x of ["style.css", "edit.css"]) files[x] = await short(read(`theme/${x}`));
			files["katex.css"] = katex_css;
			return { contents: `export default ${JSON.stringify(files)}`, loader: "js" };
		});
	},
};

const result = await esbuild.build({
	entryPoints: [path.join(root, "src/edit/index.js")], outfile: path.join(root, "dist/editor.js"),
	bundle: true, format: "esm", minify: !process.argv.includes("--development"), target: ["chrome123", "firefox128", "safari17.5"], legalComments: "none", charset: "utf8", metafile: true,
	external: ["lilact"], plugins: [theme], jsx: "transform", jsxFactory: "Lilact.createElement", jsxFragment: "Lilact.Fragment",
	banner: { js: "/* lilact-doc, the editor. BSD-2-Clause. With KaTeX, MIT. */" },
});
fs.mkdirSync(path.join(root, "dist/katex/fonts"), { recursive: true });
for (const [, x] of katex_css.matchAll(/url\((fonts\/[^)]+)\)/g)) fs.copyFileSync(path.join(katex, x), path.join(root, "dist/katex", x));

const { gzipSync } = await import("node:zlib");
const code = fs.readFileSync(path.join(root, "dist/editor.js"));
console.log(`dist/editor.js: ${code.length} bytes, ${gzipSync(code).length} with gzip`);
if (process.argv.includes("--sizes")) console.log(Object.entries(Object.values(result.metafile.outputs)[0].inputs).map(([x, { bytesInOutput }]) => [bytesInOutput, x]).sort(([a], [b]) => b - a).slice(0, 20).map(x => x.join("\t")).join("\n"));
