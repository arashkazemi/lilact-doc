/* What the parts of the editor use in the page. */

export const html = globalThis.document?.documentElement;
export const $ = (selector, from = document) => from.querySelector(selector);
export const $$ = (selector, from = document) => [...from.querySelectorAll(selector)];

/** Calls the action when nothing more comes for a while. `now` doesn't wait for it. */
export const later = (action, wait) => { let timeout; const call = (...x) => { clearTimeout(timeout); timeout = setTimeout(() => { timeout = undefined; action(...x); }, wait); }; call.now = () => { if (timeout) { clearTimeout(timeout); timeout = undefined; action(); } }; return call; };

/** The script of the live examples, as they run in the text that is edited too. */
export const loadLive = async root => { if (!globalThis.lilactDocLive) await import(/* @vite-ignore */ new URL("assets/live.js", root).href); };
export function showLive(root, element) {
	if (element.querySelector("[data-live]")) loadLive(root).then(() => globalThis.lilactDocLive.watch(element)).catch(() => {});
}
