/*
	The page that is shown. It follows what is made again, and goes to other pages without loading everything.
*/

import { $, $$, html, showLive } from "./page.js";

export class View {
	region_old; // the text that was open last. It stays until the new page is there.

	constructor(app) { this.app = app; }

	/** Takes what is new from the page that is made again. The text that is being written stays. */
	refresh = () => this.refreshing = (this.refreshing ?? Promise.resolve()).then(() => this.#refresh()).catch(error => { console.error(error); });
	async #refresh() {
		const { href } = this, [text] = await Promise.all([this.app.load(href), this.app.readIndex()]);
		await this.pressed;
		if (href !== this.href) return this.#refresh(); // the person is at another page by now
		if (text === undefined) return;
		const page = new DOMParser().parseFromString(text, "text/html");
		this.#takeAround(page);

		const [text_now, text_next] = [this.textBox(), this.textBox(page)];
		if (!this.app.region) this.#takeText(text_next);
		else { // the other texts are at new places in their files
			const [old, now] = [text_now, text_next].map(x => $$("[data-place]", x));
			if (old.length === now.length) old.forEach((x, i) => { if (x !== this.app.region.element) x.dataset.place = now[i].dataset.place; });
		}
		globalThis.lilactDoc?.follow();
		this.app.proposals.place();
		this.app.tell();
	}

	/** While the button of the mouse is pressed, nothing is replaced, as the browsers have no click for what isn't there anymore when it is released. */
	pressed;
	watchPress() {
		const ENDS = ["click", "pointerup", "pointercancel", "contextmenu", "blur"];
		addEventListener("pointerdown", ({ button }) => {
			if (button || this.pressed) return;
			this.pressed = new Promise(resolve => {
				let timeout;
				const end = ({ type, target } = {}) => {
					if (type === "blur" && target !== window) return; // only an element has lost the focus
					clearTimeout(timeout);
					if (type === "pointerup") { timeout = setTimeout(end, 50); return; } // the click comes after it
					for (const x of ENDS) removeEventListener(x, end, true);
					this.pressed = undefined;
					resolve();
				};
				for (const x of ENDS) addEventListener(x, end, true);
				timeout = setTimeout(end, 5000); // if the browser doesn't tell it
			});
		}, true);
	}

	// The title and the menus of a page
	#takeAround(page) {
		document.title = page.title;
		const sidebar = $("#sidebar"), next = $("#sidebar", page);
		if (sidebar && next) {
			const open = new Map($$("details", sidebar).map(x => [$("summary a", x)?.textContent, x.open])), { scrollTop } = sidebar;
			sidebar.innerHTML = next.innerHTML;
			for (const x of $$("details", sidebar)) x.open ||= open.get($("summary a", x)?.textContent) ?? false;
			sidebar.scrollTop = scrollTop;
		}
		for (const x of [".contents", ".ends", ".brand"]) { const [old, now] = [$(x), $(x, page)]; if (old && now && old.innerHTML !== now.innerHTML) old.innerHTML = now.innerHTML; }
	}
	#takeText(next) {
		const now = this.textBox();
		this.app.proposals.hide();
		if (now.innerHTML !== next.innerHTML) now.innerHTML = next.innerHTML;
		this.region_old?.root.unmount();
		this.region_old = undefined;
		showLive(this.app.root, now);
	}
	textBox(page = document) { return $("article.text, main article", page) ?? $("main", page) ?? page.body; }

	hrefOf = url => decodeURIComponent(url.pathname.slice(new URL(this.app.root).pathname.length)).replace(/(^|\/)$/, "$1index.html");

	/** Goes to another page of the site without loading everything again, so the assistant can go on. */
	turn = 0; // only the last text or page that is asked for is opened, as the one before can still be waiting
	async visit(address, { is_back = false } = {}) {
		const url = new URL(address, location.href), href = this.hrefOf(url);
		if (!url.href.startsWith(this.app.root)) return void location.assign(url);
		this.app.project.setApp(false);
		const toPlace = () => { const x = url.hash && document.getElementById(decodeURIComponent(url.hash.slice(1))); if (x) x.scrollIntoView(); else if (!is_back) scrollTo(0, 0); };
		if (href === this.href && !this.app.proposals.preview) { if (!is_back && url.hash !== location.hash) history.pushState(null, "", url); return toPlace(); }

		const turn = ++this.turn;
		await this.app.leave();
		const text = await this.app.load(href).catch(() => undefined), page = text && new DOMParser().parseFromString(text, "text/html");
		await this.pressed;
		await this.refreshing; // the last one, so no other drawing can begin before the page is replaced
		if (turn !== this.turn) return;
		if (!page?.documentElement.dataset.edit) return void location.assign(url); // it isn't one of these pages
		for (const x of $$("dialog[open]")) x.close();
		if ($("[data-menu][aria-expanded=true]")) $("[data-menu]").click();
		if (!is_back) history.pushState(null, "", url);
		this.app.proposals.preview = undefined;
		this.href = href;
		const { path } = page.documentElement.dataset;
		if (path) html.dataset.path = path; else delete html.dataset.path;
		html.dataset.root = page.documentElement.dataset.root;
		const [old, now] = [document, page].map(x => $$(".top .link", x)); // their addresses begin from the page
		old.forEach((x, i) => { if (now[i]) x.setAttribute("href", now[i].getAttribute("href")); });
		this.#takeAround(page);
		this.#takeText(this.textBox(page));
		globalThis.lilactDoc?.follow();
		this.app.proposals.place();
		if (this.app.is_editing) await this.app.openPage();
		toPlace();
		this.app.tell();
	}
}
