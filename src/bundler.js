/*
	Runs the bundler of the project beside the editor, and tells the page how it goes. It is any command that stays running, or one that ends
	and is then started again after every change.
*/

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const SCRIPTS = ["watch", "build:watch", "watch:build", "bundle:watch", "watch:bundle"];
const COLORS = /\x1b\[[0-9;?]*[A-Za-z]/g, MOST = 12000;
// "0 errors" is good news, and "error.js" is a file
const isWrong = text => /(?<![\w/.-])(?:errors?|fail(?:ed|ure)?)(?![\w/-]|\.\w)|✘/i.test(text.replace(/\b(?:0|no)\s+(?:type\s+)?errors?\b|\berrors?:\s*0\b/gi, ""));

/** Runs a command until its end, and tells how it goes. */
export function runCommand(command, root, onState) {
	let output = "", is_wrong = false;
	const tell = state => onState({ command, state, output: output.slice(-MOST).trim() });
	const child = spawn(command, { cwd: root, shell: true, detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" } });
	for (const x of [child.stdout, child.stderr]) x.on("data", data => { output = (output + String(data).replace(COLORS, "").replace(/\r(?!\n)/g, "\n")).slice(-2 * MOST); tell("running"); });
	child.on("error", error => { output += error.message; is_wrong = true; });
	child.on("close", code => tell(code || is_wrong ? "wrong" : "done"));
	tell("running");
	return { stop: () => end(child) };
}
function end(child) {
	if (child.exitCode !== null || child.signalCode) return;
	try { if (process.platform === "win32") spawn("taskkill", ["/pid", child.pid, "/t", "/f"]); else process.kill(-child.pid, "SIGTERM"); } catch { /* it has just ended */ }
}

/** The command for a project: the given one, or a script of its package.json that watches. */
export function findBundler(root, wanted) {
	if (wanted === false || typeof wanted === "string") return wanted || undefined;
	let scripts;
	try { ({ scripts } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"))); } catch { /* it has none */ }
	const name = SCRIPTS.find(x => scripts?.[x]);
	return name && `npm run ${name}`;
}

/**
 * @param {string} command
 * @param {string} root - Where it runs.
 * @param {(state: { command: string, state: "running" | "done" | "wrong" | "ended", output: string }) => void} onState
 * @returns {{ again: () => void, stop: () => void }} `again` is for after a change. It only starts a command that has ended.
 */
export function startBundler(command, root, onState) {
	let child, output = "", state, timeout, is_wanted = false, is_stopped = false;
	const tell = next => { state = next; onState({ command, state, output: output.slice(-MOST).trim() }); };

	function start() {
		is_wanted = false;
		output = "";
		const own = child = spawn(command, { cwd: root, shell: true, detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" } });
		let part = ""; // what it has written about this build
		const take = data => {
			const text = String(data).replace(COLORS, "").replace(/\r(?!\n)/g, "\n");
			if (state !== "running") part = "";
			part += text;
			output = (output + text).slice(-2 * MOST);
			if (state !== "running") tell("running");
			clearTimeout(timeout);
			timeout = setTimeout(() => { if (own === child) tell(isWrong(part) ? "wrong" : "done"); }, 350); // it says nothing when it is ready, so it is ready when it is silent
		};
		own.stdout.on("data", take);
		own.stderr.on("data", take);
		own.on("error", error => { output += error.message; });
		own.on("close", code => {
			if (own !== child) return;
			clearTimeout(timeout);
			child = undefined;
			if (is_stopped) return;
			tell(code ? "wrong" : "ended");
			if (is_wanted) start();
		});
		tell("running");
	}
	function stop() {
		is_stopped = true;
		clearTimeout(timeout);
		if (child) end(child);
	}
	start();
	return { stop, again() { if (child) is_wanted = true; else if (!is_stopped) start(); } };
}
