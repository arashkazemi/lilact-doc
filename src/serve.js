/*
	Shows the site while it is being written: it is made again after every change, and the open pages follow.
*/

import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", json: "application/json", webmanifest: "application/manifest+json", woff2: "font/woff2", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", ico: "image/x-icon", mp4: "video/mp4" };

const typeOf = name => `${TYPES[name.split(".").at(-1).toLowerCase()] ?? "text/plain"}; charset=utf-8`;

/**
 * Starts a server that only this computer can reach.
 *
 * @param {() => Map} getFiles - Gives the files of the site.
 * @param {number} [port]
 * @param {object} [project] - From `openFiles`, if the pages can change the project. `onChange` is called after that, before the page
 * gets its answer.
 * @param {(token: string) => void} [onToken] - Shows a new token to the person, if the page asks for one. The older one is no longer accepted.
 * @returns {Promise<object>} With the `address`. If the project can be changed, also the `token` that the person has to give to the page for
 * that. It is never in the pages or in the answers.
 */
export async function serve(getFiles, port = 4400, project, onChange = () => {}, onToken) {
	const clients = new Set;
	const token = crypto.randomUUID(), nonce = crypto.randomUUID(); // only the pages of this server know them
	const makeKey = () => crypto.randomBytes(16).toString("hex"), digest = x => crypto.createHash("sha256").update(String(x)).digest(); // and only the person knows this one
	let key = makeKey(), made_at = 0;
	const isAllowed = request => crypto.timingSafeEqual(digest(request.headers["x-lilact-doc-token"]), digest(key));
	const server = http.createServer((request, response) => {
		if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(request.headers.host ?? "")) return void response.writeHead(403).end();
		let name;
		try { name = decodeURIComponent(new URL(request.url, "http://localhost").pathname).slice(1); }
		catch { return void response.writeHead(400).end(); }

		if (name === "lilact-doc-changes") {
			response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" }).write("\n");
			clients.add(response);
			request.on("close", () => clients.delete(response));
			return;
		}
		if (project && name === "lilact-doc-api") return void answer(request, response);
		if (!name || name.endsWith("/")) name += "index.html";
		const files = getFiles();
		const file = files.get(name);
		const picture = file === undefined && project && name.startsWith("assets/files/") && project.picture(name.slice(13));
		if (picture) return void response.writeHead(200, { "Content-Type": typeOf(name), "Cache-Control": "no-store" }).end(fs.readFileSync(picture));
		if (file === undefined) {
			if (files.has(`${name}/index.html`)) return void response.writeHead(302, { Location: `/${name}/` }).end();
			return void response.writeHead(404, { "Content-Type": "text/html" }).end("<p>There is no such page. <a href=\"/\">Go to the first one</a>.");
		}
		const is_page = name.endsWith(".html") && !file.copy, is_edited = is_page && project && file.includes("data-edit=");
		response.writeHead(200, {
			"Content-Type": typeOf(name), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
			...is_page && { "Content-Security-Policy": `frame-ancestors 'self'${is_edited ? `; script-src 'self' 'nonce-${nonce}' 'unsafe-eval' blob:; object-src 'none'; base-uri 'self'` : ""}` },
			...!is_page && /\.js(?:on)?$/.test(name) && { "Cross-Origin-Resource-Policy": "same-origin" }, // another site can't load them as its own scripts
		});
		// In the pages that can write, only the scripts of the site run, and none that is in a text
		const withToken = text => { const end = text.indexOf("</head>"); return text.slice(0, end).replace("<html ", `<html data-token="${token}" data-project="${project.id}" `).replace(/<script(?=[\s>])/g, `<script nonce="${nonce}"`) + text.slice(end); };
		response.end(file.copy ? fs.readFileSync(file.copy) : is_edited ? withToken(file) : file);
	});

	// What the editor asks for. Another site can't do it: it doesn't know the token, and it can't send this header.
	async function answer(request, response) {
		const send = (status, value) => response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(value));
		if (request.method !== "POST" || request.headers["x-lilact-doc"] !== token) return send(403, { error: "This page is from an older run of the server. Load it again.", is_old: true });
		try {
			const parts = [];
			let size = 0;
			for await (const x of request) { if ((size += x.length) > 1e8) return send(413, { error: "It is too large." }); parts.push(x); }
			const { action, ...options } = JSON.parse(Buffer.concat(parts).toString("utf8"));
			if (!["read", "write", "remove", "rename", "add", "find", "unlock", "renew"].includes(action)) return send(400, { error: "It isn't known." });
			if (action === "renew") { // the answer doesn't have it: only who sees the command line can go on
				if (!onToken) return send(400, { error: "It can't be shown again." });
				if (Date.now() - made_at > 1000) { made_at = Date.now(); onToken(key = makeKey()); }
				return send(200, {});
			}
			const is_reading = action === "read" || action === "find";
			if (!is_reading && !isAllowed(request)) return send(401, { error: "Saving needs the token that the command line shows.", is_locked: true });
			if (action === "unlock") return send(200, {});
			const result = project[action](options);
			if (!is_reading) await onChange(options.path);
			send(200, result);
		}
		catch (error) { send(error.status ?? 500, { error: error.message, text: error.text }); }
	}

	for (let i = 0; ; i++) {
		try {
			await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port + i, "127.0.0.1", resolve); });
			break;
		}
		catch (error) { if (error.code !== "EADDRINUSE" || i > 20) throw error; server.removeAllListeners("error"); }
	}
	return { address: `http://localhost:${server.address().port}/`, get token() { return project && key; }, reload: () => clients.forEach(x => x.write("data: changed\n\n")), close: () => { clients.forEach(x => x.end()); server.close(); } };
}

/**
 * Calls a function after the files of a folder are changed.
 *
 * @returns {(() => void) & { skip: () => void }} It ends the watching. `skip` is for the changes that are already known.
 */
export function watch(root, out, callback) {
	let timeout, skipped = 0;
	const watcher = fs.watch(root, { recursive: true }, (_, name) => {
		if (!name || Date.now() < skipped || /(?:^|[\\/])(?:node_modules|\.git)(?:[\\/]|$)/.test(name) || `${path.resolve(root, name)}${path.sep}`.startsWith(`${out}${path.sep}`)) return;
		clearTimeout(timeout);
		timeout = setTimeout(callback, 60);
	});
	return Object.assign(() => { clearTimeout(timeout); watcher.close(); }, { skip() { skipped = Date.now() + 40; } });
}
