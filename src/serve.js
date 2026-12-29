/*
	Shows the site while it is being written: it is made again after every change, and the open pages follow.
*/

import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", json: "application/json", webmanifest: "application/manifest+json", woff2: "font/woff2", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", ico: "image/x-icon", mp4: "video/mp4" };

/**
 * Starts a server that only this computer can reach.
 *
 * @param {() => Map} getFiles - Gives the files of the site.
 */
export async function serve(getFiles, port = 4400) {
	const clients = new Set;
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
		if (!name || name.endsWith("/")) name += "index.html";
		const files = getFiles();
		const file = files.get(name);
		if (file === undefined) {
			if (files.has(`${name}/index.html`)) return void response.writeHead(302, { Location: `/${name}/` }).end();
			return void response.writeHead(404, { "Content-Type": "text/html" }).end("<p>There is no such page. <a href=\"/\">Go to the first one</a>.");
		}
		response.writeHead(200, { "Content-Type": `${TYPES[name.split(".").at(-1).toLowerCase()] ?? "text/plain"}; charset=utf-8`, "Cache-Control": "no-store" });
		response.end(file.copy ? fs.readFileSync(file.copy) : file);
	});

	for (let i = 0; ; i++) {
		try {
			await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port + i, "127.0.0.1", resolve); });
			break;
		}
		catch (error) { if (error.code !== "EADDRINUSE" || i > 20) throw error; server.removeAllListeners("error"); }
	}
	return { address: `http://localhost:${server.address().port}/`, reload: () => clients.forEach(x => x.write("data: changed\n\n")), close: () => { clients.forEach(x => x.end()); server.close(); } };
}

/** Calls a function after the files of a folder are changed. */
export function watch(root, out, callback) {
	let timeout;
	const watcher = fs.watch(root, { recursive: true }, (_, name) => {
		if (!name || /(?:^|[\\/])(?:node_modules|\.git)(?:[\\/]|$)/.test(name) || `${path.resolve(root, name)}${path.sep}`.startsWith(`${out}${path.sep}`)) return;
		clearTimeout(timeout);
		timeout = setTimeout(callback, 60);
	});
	return () => { clearTimeout(timeout); watcher.close(); };
}
