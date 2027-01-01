// This is put into the page of the project, see app.js. After a change it takes what is new, and only loads the page again if it has to.
new EventSource("/lilact-doc-changes").onmessage = async ({ data }) => {
	const { Lilact, LILACT_HOT } = globalThis, pathOf = x => new URL(x, document.baseURI).pathname, stamp = Date.now();
	const hasOnlyComponents = x => Object.keys(x).length > 0 && Object.entries(x).every(([name, x]) => typeof x === "function" && /^[A-Z]/.test(name === "default" ? x.name : name));
	try {
		for (const path of JSON.parse(data)) {
			const link = [...document.querySelectorAll("link[rel~=stylesheet]")].find(x => pathOf(x.href) === path);
			const script = [...document.scripts].find(x => x.src && pathOf(x.src) === path), name = Object.keys(Lilact?.required_scripts ?? {}).find(x => pathOf(x) === path);
			if (link) { // the older one stays until the new one is there
				const next = link.cloneNode();
				next.href = `${path}?${stamp}`;
				next.onload = next.onerror = () => link.remove();
				link.after(next);
			}
			else if (script && LILACT_HOT) { // lilact-bundler --hot
				LILACT_HOT.is_updated = false;
				await import(`${path}?${stamp}`);
				if (!LILACT_HOT.is_updated) return location.reload(); // it is a usual one now
			}
			else if (name && (/\.css$/.test(name) || hasOnlyComponents(Lilact.required_scripts[name].exports))) { // a page without a bundler
				const code = await (await fetch(path, { cache: "reload" })).text();
				try { Lilact.run(code, name); } catch (error) { if (Lilact.debug) Lilact.globalErrorHandler(error); else console.error(error); }
			}
			else return location.reload();
		}
	}
	catch (error) { console.error(error); location.reload(); }
};
// The inspector of Lilact 1.7.1 can open the code of a component. It opens in the page around this one, that alone can read the files.
if (parent !== window) globalThis.LILACT_INSPECTOR_OPTIONS = {
	...globalThis.LILACT_INSPECTOR_OPTIONS,
	onOpenSource: ({ fileName, lineNumber }) => parent.postMessage({ lilact_doc_source: [fileName, lineNumber] }, `${location.protocol}//${location.hostname}:EDITOR_PORT`),
};
// The button for the inspector is in the page around this one
addEventListener("message", async ({ data, origin, source }) => {
	if (data !== "lilact-doc-inspector" || source !== parent || source === window || new URL(origin).hostname !== location.hostname) return;
	let problem = "";
	try {
		const { Lilact } = globalThis, open = Lilact?.toggleInspector ?? Lilact?.openInspector;
		if (!open) throw new Error(Lilact ? "The inspector is in Lilact 1.6 and newer." : "The inspector is for the apps that use Lilact, and this page doesn't.");
		await open();
	}
	catch (error) { problem = error.message; }
	source.postMessage({ lilact_doc_inspector: problem }, origin);
});
