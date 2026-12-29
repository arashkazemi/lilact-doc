/*
	The part of a document that Lilact needs to draw the templates where there is no page, like in Node. It isn't used in a browser.
	It should be imported before lilact.
*/

const VOID = new Set("area base br col embed hr img input link meta source track wbr".split(" "));
const RAW = new Set(["script", "style"]);

export const escapeText = text => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const escapeAttribute = text => String(text).replace(/&/g, "&amp;").replace(/"/g, "&quot;");

class Node {
	static ELEMENT_NODE = 1;
	static TEXT_NODE = 3;

	parentNode = null;
	childNodes = [];

	get firstChild() { return this.childNodes[0] ?? null; }
	get lastChild() { return this.childNodes.at(-1) ?? null; }
	get parentElement() { return this.parentNode; }
	get nextSibling() {
		const siblings = this.parentNode?.childNodes;
		return siblings?.[siblings.indexOf(this) + 1] ?? null;
	}
	get isConnected() { return false; }
	get ownerDocument() { return document; }

	insertBefore(node, next = null) {
		node.remove();
		const index = next ? this.childNodes.indexOf(next) : -1;
		if (index < 0) this.childNodes.push(node);
		else this.childNodes.splice(index, 0, node);
		node.parentNode = this;
		return node;
	}
	appendChild(node) { return this.insertBefore(node); }
	append(...nodes) { for (const x of nodes) this.insertBefore(typeof x === "string" ? new Text(x) : x); }
	removeChild(node) { node.remove(); return node; }
	remove() {
		const siblings = this.parentNode?.childNodes;
		if (siblings) siblings.splice(siblings.indexOf(this), 1);
		this.parentNode = null;
	}
	contains(node) {
		for (; node; node = node.parentNode) if (node === this) return true;
		return false;
	}
	addEventListener() {}
	removeEventListener() {}
}

class Text extends Node {
	nodeType = Node.TEXT_NODE;
	constructor(data) { super(); this.data = String(data); }
	get textContent() { return this.data; }
	set textContent(data) { this.data = String(data); }
	get nodeValue() { return this.data; }
	set nodeValue(data) { this.data = String(data); }
	get outerHTML() { return RAW.has(this.parentNode?.localName) ? this.data : escapeText(this.data); }
}

class Raw extends Text {
	get outerHTML() { return this.data; }
}

// The style is kept in the order in which it is written
class Style {
	#values = new Map;
	setProperty(name, value) { value === "" || value === null ? this.#values.delete(name) : this.#values.set(name, value); }
	removeProperty(name) { this.#values.delete(name); }
	getPropertyValue(name) { return this.#values.get(name) ?? ""; }
	get cssText() { return [...this.#values].map(([name, value]) => `${name}: ${value}`).join("; "); }
	set cssText(text) { this.#values = new Map(text ? [["", text]] : []); }

	static make() {
		const style = new Style;
		const kebab = name => name.replace(/[A-Z]/g, x => `-${x.toLowerCase()}`);
		return new Proxy(style, {
			get: (_, name) => { const x = name in style ? style[name] : style.getPropertyValue(kebab(String(name))); return typeof x === "function" ? x.bind(style) : x; },
			set: (_, name, value) => { name === "cssText" ? style.cssText = value : style.setProperty(kebab(String(name)), value); return true; },
		});
	}
}

class HTMLElement extends Node {
	nodeType = Node.ELEMENT_NODE;
	namespaceURI = "http://www.w3.org/1999/xhtml";
	#attributes = new Map;
	#style;

	constructor(name) { super(); this.localName = name; }
	get tagName() { return this.localName.toUpperCase(); }
	get nodeName() { return this.tagName; }
	get style() { return this.#style ??= Style.make(); }
	set style(text) { this.style.cssText = text; }

	setAttribute(name, value) { this.#attributes.set(name, String(value)); }
	setAttributeNS(_, name, value) { this.setAttribute(name, value); }
	getAttribute(name) { return this.#attributes.get(name) ?? null; }
	hasAttribute(name) { return this.#attributes.has(name); }
	removeAttribute(name) { name === "style" ? this.style = "" : this.#attributes.delete(name); }

	get textContent() { return this.childNodes.map(x => x.textContent).join(""); }
	set textContent(text) { for (const x of [...this.childNodes]) x.remove(); if (text !== "") this.append(String(text)); }
	get innerHTML() { return this.childNodes.map(x => x.outerHTML).join(""); }
	set innerHTML(html) { for (const x of [...this.childNodes]) x.remove(); if (html) this.append(new Raw(html)); }
	get outerHTML() {
		const attributes = [...this.#attributes];
		if (this.#style?.cssText) attributes.push(["style", this.#style.cssText]);
		const tag = `<${this.localName}${attributes.map(([name, value]) => value === "" ? ` ${name}` : ` ${name}="${escapeAttribute(value)}"`).join("")}>`;
		return VOID.has(this.localName) ? tag : `${tag}${this.innerHTML}</${this.localName}>`;
	}
	matches() { return false; }
	closest() { return null; }
	querySelector() { return null; }
	querySelectorAll() { return []; }
	getRootNode() { return document; }
	focus() {}
}

// Lilact writes these as properties, and they are attributes in the text
for (const name of "checked disabled hidden multiple open readOnly required selected autoplay controls loop muted defer noModule reversed itemScope".split(" ")) {
	Object.defineProperty(HTMLElement.prototype, name, {
		get() { return this.hasAttribute(name.toLowerCase()); },
		set(value) { value ? this.setAttribute(name.toLowerCase(), "") : this.removeAttribute(name.toLowerCase()); },
	});
}

const document = Object.assign(new Node, {
	nodeType: 9,
	compatMode: "CSS1Compat",
	head: new HTMLElement("head"),
	body: new HTMLElement("body"),
	createElement: name => Object.assign(new HTMLElement(name), name === "style" && { sheet: { cssRules: [], insertRule() {} } }),
	createElementNS: (namespace, name) => Object.assign(new HTMLElement(name), { namespaceURI: namespace }),
	createTextNode: text => new Text(text),
	querySelector: () => null,
	querySelectorAll: () => [],
	getElementById: () => null,
});

if (!globalThis.document) Object.assign(globalThis, { document, Node, HTMLElement });
