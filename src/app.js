/*
	Shows the page of the project itself beside its documentation. It has a port of its own, so for the browser it is another site: its scripts
	can't see the token of the editor, and can't change files.
*/

import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { isSecretFile } from "./secrets.js";
import { isOwnHost, listen, typeOf } from "./serve.js";

const PLACES = ["index.html", "public/index.html", "static/index.html", "www/index.html", "demo/index.html"];
const FOLLOW = `<script>{\n${fs.readFileSync(new URL("follow.js", import.meta.url), "utf8")}}</script>`;

// The panel that Lilact loads from beside itself. Only some builds put it there, so otherwise it is the one of the Lilact of the project, or of this package.
const INSPECTOR = /(?:^|\/)lilact\.inspector\.min\.js$/;
function findInspector(root) {
	for (const from of [path.join(root, "package.json"), import.meta.url]) try { return createRequire(from).resolve("lilact/inspector"); } catch { /* it has none, or an older one */ }
}

/** The page of a project: the given one, which can also be an address, or one at a usual place. */
export function findApp(root, wanted) {
	if (wanted === false) return;
	if (/^https?:\/\//.test(wanted ?? "")) return new URL(wanted).href;
	if (wanted && !fs.existsSync(path.join(root, wanted))) throw new Error(`There is no ${wanted}, that "app" tells.`);
	return wanted ?? PLACES.find(x => fs.existsSync(path.join(root, x)));
}

/**
 * The file of the project that the code of its page is from. The names in the code are paths in the project, as `lilact-bundler` writes them, or
 * addresses of the page.
 *
 * @returns {string | undefined}
 */
export function findSource(root, page, name) {
	try {
		const is_address = /^https?:/.test(name), place = is_address ? path.join(root, path.dirname(page), decodeURIComponent(new URL(name).pathname)) : path.resolve(root, name);
		const found = path.relative(fs.realpathSync(root), fs.realpathSync(place));
		if (found.split(path.sep)[0] !== ".." && !path.isAbsolute(found) && fs.statSync(place).isFile()) return found.split(path.sep).join("/");
	}
	catch { /* it isn't there, or it isn't a name */ }
}

/**
 * Serves the folder of a page.
 *
 * @param {string} root - The project.
 * @param {string} page - The path of an HTML file in it.
 * @param {object} options
 * @param {number} options.port - The next ones are tried too.
 * @param {number} options.from - The port of the editor. Only its pages can show this one in a frame.
 * @returns {Promise<{ port: number, start: string, check: () => void, close: () => void }>} `start` is the path that opens it the first time.
 * `check` tells the page if something that it uses is another one now.
 */
export async function serveApp(root, page, { port, from }) {
	const file = path.resolve(root, page), folder = fs.realpathSync(path.dirname(file));
	const follow = FOLLOW.replace("EDITOR_PORT", from), key = crypto.randomBytes(16).toString("hex"), clients = new Set, used = new Map;
	const stateOf = x => { const about = fs.statSync(x, { throwIfNoEntry: false }); return about?.isFile() ? `${about.mtimeMs} ${about.size}` : undefined; };

	// Hidden files and secrets are never given, and links can't lead out of the project
	function placeOf(name) {
		if (name.includes("\0") || name.split(/[\\/]/).some(x => x.startsWith(".")) || isSecretFile(name)) return;
		const place = path.join(folder, name);
		if (place !== folder && !`${place}${path.sep}`.startsWith(`${folder}${path.sep}`)) return;
		if (!fs.existsSync(place)) return place;
		const real = path.relative(fs.realpathSync(root), fs.realpathSync(place)).split(path.sep);
		return real[0] !== ".." && !real.some(x => x === ".git") && !isSecretFile(real.join("/")) || name.startsWith("node_modules/") ? place : undefined; // packages can be linked
	}

	const server = http.createServer((request, response) => {
		if (!isOwnHost(request)) return void response.writeHead(403).end();
		let url, name;
		try { url = new URL(request.url, "http://localhost"); name = decodeURIComponent(url.pathname).slice(1); } catch { return void response.writeHead(400).end(); }
		const cookie = `lilact-doc-app-${server.address().port}`;
		if (url.searchParams.get("lilact-doc") === key) return void response.writeHead(302, { "Set-Cookie": `${cookie}=${key}; HttpOnly; SameSite=Strict; Path=/`, Location: "/", "Cache-Control": "no-store" }).end();
		const send = (status, type, text) => response.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "Cross-Origin-Resource-Policy": "same-origin", "Content-Security-Policy": `frame-ancestors 'self' http://localhost:${from} http://127.0.0.1:${from}` }).end(text);
		if (!(request.headers.cookie ?? "").split("; ").includes(`${cookie}=${key}`)) return void send(403, "text/html; charset=utf-8", "<p>Open this page with the button <i>App</i> of lilact-doc.");
		if (name === "lilact-doc-changes") {
			response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" }).write("\n");
			clients.add(response);
			return void request.on("close", () => clients.delete(response));
		}

		let place = placeOf(name);
		if (place && fs.statSync(place, { throwIfNoEntry: false })?.isDirectory()) place = name ? path.join(place, "index.html") : file;
		if (place && INSPECTOR.test(name) && !stateOf(place)) place = findInspector(root);
		if (place) used.set(place, stateOf(place));
		// The pages that a router makes aren't files
		if (place && !used.get(place) && request.headers.accept?.includes("text/html") && !path.extname(name)) used.set(place = file, stateOf(file));
		if (!place || !used.get(place)) return void send(404, "text/plain; charset=utf-8", `There is no ${name}.`);
		const bytes = fs.readFileSync(place);
		if (!/\.html?$/i.test(place)) return void send(200, typeOf(place), bytes);
		const text = bytes.toString("utf8"), at = text.search(/<\/head>|<body[\s>]/i);
		send(200, "text/html; charset=utf-8", at < 0 ? text + follow : text.slice(0, at) + follow + text.slice(at));
	});
	await listen(server, port);

	let timeout;
	return {
		port: server.address().port,
		start: `/?lilact-doc=${key}`,
		check() {
			clearTimeout(timeout);
			timeout = setTimeout(() => {
				const changed = [...used.keys()].filter(x => stateOf(x) !== used.get(x));
				for (const x of changed) used.set(x, stateOf(x));
				const paths = changed.filter(x => !x.endsWith(".map")).map(x => `/${path.relative(folder, x).split(path.sep).map(encodeURIComponent).join("/")}`);
				if (paths.length) for (const x of clients) x.write(`data: ${JSON.stringify(paths)}\n\n`);
			}, 80);
		},
		close() { clearTimeout(timeout); for (const x of clients) x.end(); server.close(); },
	};
}
