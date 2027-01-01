/* The buttons of the editor, in the bar of the page. */

import Lilact from "lilact";
import { Icon } from "./icons.jsx";
import { Menu } from "./Menu.jsx";
import { html } from "./page.js";

const { createPortal, useState, useSyncExternalStore } = Lilact;

/** What is said about the changes. */
export const STATES = {
	saved: ["Saved"], saving: ["Saving"], kept: ["Kept in this browser"], away: ["Kept here until the server is back"], conflict: ["Changed at two places"], refused: ["Not saved"], locked: ["Not saved, as the token is needed"],
};

/** Goes to the app, and back. It is beside the name of the package. */
const AppToggle = ({ app }) => <button type="button" className="edit-toggle app-toggle" data-keep-open title={app.project.is_app ? "Show the documentation" : "Show the page of the project itself"} onClick={() => app.project.setApp(!app.project.is_app)}>{app.project.is_app ? "Docs" : "App"}</button>;

/** `beside` is the element for what is beside the name. */
export function Tools({ app, beside }) {
	useSyncExternalStore(app.subscribe, () => app.version, () => app.version);
	const { files, is_editing, kind } = app, [menu, setMenu] = useState();
	const own_state = files.state === "saved" && files.shown.size && files.place?.kind !== "folder" ? "kept" : files.state;
	const [state] = STATES[own_state], has_problem = /^(?:conflict|refused|locked)$/.test(own_state);
	const is_file = Boolean(html.dataset.path);
	const items = [
		{ id: "panel", title: app.index.problems?.length ? `What is missing: ${app.index.problems.filter(x => !x.is_minor).length}` : "What is missing", icon: "tasks", run: () => app.setPanel(true) },
		{ id: "new", title: "New page", icon: "plus", run: () => app.set({ dialog: "new" }) },
		...is_file ? [
			{ id: "page", title: "This page", icon: "page", run: () => app.set({ dialog: "page" }) },
			{ id: "remove", title: "Remove this page", icon: "remove", run: () => app.set({ dialog: "remove" }) },
		] : [],
		...kind === "site" ? [
			...globalThis.showDirectoryPicker && files.place?.kind !== "folder" ? [{ id: "folder", title: files.older_folder ? `Go on in the folder ${files.older_folder.name}` : "Write into a folder", icon: "tag", is_first: true, run: () => openFolder(app) }] : [],
			...files.shown.size ? [{ id: "download", title: "Download what is changed", icon: "down", run: () => app.download() }, { id: "discard", title: "Undo all the changes", icon: "undo", run: () => app.set({ dialog: "discard" }) }] : [],
		] : [],
		...app.project.has_app ? [
			...matchMedia("(max-width: 700px)").matches ? [{ id: "app", title: app.project.is_app ? "Back to the documentation" : "Show the app", icon: "code", is_first: true, run: () => app.project.setApp(!app.project.is_app) }] : [],
			{ id: "tab", title: "Open the app in a tab", icon: "outside", is_first: !matchMedia("(max-width: 700px)").matches, run: () => app.project.openApp() },
		] : [],
	];
	const [chosen, setChosen] = useState(0);
	const say = own_state === "saved" && !is_editing ? "" : state;
	return <>
		<button type="button" className={`edit-state${has_problem ? " is-problem" : ""}`} data-keep-open hidden={!say} onClick={() => app.set({ dialog: own_state === "conflict" ? "conflict" : own_state === "locked" ? "token" : "state" })} aria-live="polite">{say}</button>
		<button type="button" className="edit-toggle" data-keep-open aria-pressed={is_editing} onClick={() => app.setEditing(!is_editing)}><Icon name={is_editing ? "done" : "pen"}/>{is_editing ? "Done" : "Edit"}</button>
		{app.project.has_app && createPortal(<AppToggle app={app}/>, beside)}
		{app.project.has_files && <button type="button" className={`round files-button${app.project.build_problem || app.project.bundler?.state === "wrong" ? " is-wrong" : ""}`} data-keep-open aria-label="Files" title="The files of the project" aria-pressed={Boolean(app.project.has_code)} onClick={() => app.project.setCode(!app.project.has_code)}><Icon name="code"/></button>}
		{app.options.assistant && <button type="button" className="round assistant-button" data-keep-open aria-label="Assistant" title="Assistant" aria-pressed={Boolean(app.has_panel)} onClick={() => app.setPanel(!app.has_panel)}><Icon name="assistant"/>{app.proposals.size > 0 && <small>{app.proposals.size}</small>}</button>}
		<button type="button" className="round" data-keep-open aria-label="More" aria-haspopup="true" onClick={event => { const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect(); setChosen(0); setMenu({ left: right - 270, top, bottom }); }}><Dots/></button>
		{menu && <Menu items={items} chosen={chosen} onChoose={setChosen} onPick={x => { setMenu(); x.run(); }} onClose={() => setMenu()} at={menu} is_focused label="More"/>}
	</>;
}
const Dots = () => <svg className="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{[6, 12, 18].map(x => <circle key={x} cx={x} cy="12" r="1.7"/>)}</svg>;

export async function openFolder(app) {
	try { await app.files.openFolder(); app.saved(); }
	catch (error) { if (error.name !== "AbortError") app.set({ problem: error.message }); }
}
