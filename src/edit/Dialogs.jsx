/* What the editor asks for, and the panels at the side. */

import Lilact from "lilact";
import { slugOf } from "../markdown.js";
import { CodePanel } from "./Code.jsx";
import { Editor } from "./Editor.js";
import { Tool } from "./icons.jsx";
import { html } from "./page.js";
import { Panel } from "./Panel.jsx";
import { Start } from "./Start.jsx";
import { openFolder, STATES } from "./Tools.jsx";

const { useEffect, useRef, useState, useSyncExternalStore } = Lilact;

export function Dialogs({ app }) {
	useSyncExternalStore(app.subscribe, () => app.version, () => app.version);
	const ref = useRef(null), { dialog, problem } = app;
	const [message, setMessage] = useState(), close = () => { const { afterDialog } = app; setMessage(); app.set({ dialog: null, afterDialog: undefined }); afterDialog?.(); };
	useEffect(() => { if (dialog) ref.current?.showModal(); }, [dialog]);
	const act = action => async event => { event.preventDefault(); setMessage(); try { if (await action(Object.fromEntries(new FormData(event.currentTarget.form ?? event.currentTarget)), event) !== false) close(); } catch (error) { setMessage(error.message); } };
	const { has_panel } = app, { has_code } = app.project;
	const View = { new: NewPage, page: PageFacts, remove: RemovePage, discard: Discard, conflict: Conflict, state: State, token: Token, app: NoApp }[dialog];
	return <>
		{app.is_new && <Start app={app}/>}
		{has_panel && <Panel app={app}/>}
		{has_code && <CodePanel app={app}/>}
		{View && <dialog ref={ref} className="edit-dialog" data-keep-open onClose={close} onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
			<View key={dialog} app={app} act={act} close={() => ref.current.close()}/>
			{message && <p className="problem" role="alert">{message}</p>}
		</dialog>}
		{problem && !View && <p className="edit-problem" role="alert">{problem}<Tool icon="close" label="Close" onClick={() => app.set({ problem: undefined })}/></p>}
	</>;
}

const Buttons = ({ name, close, is_removing, children }) => <footer>{children}<button type="button" onClick={close}>Cancel</button><button className={is_removing ? "main is-removing" : "main"}>{name}</button></footer>;

function NewPage({ app, act, close }) {
	const { pages, modules } = app.index;
	const folders = [...new Set(pages.map(x => x.path.split("/").slice(0, -1).join("/")).filter(Boolean))];
	const usual = folders.find(x => html.dataset.path?.startsWith(`${x}/`)) ?? (folders.includes("docs") || modules.length ? "docs" : folders[0] ?? "");
	const [title, setTitle] = useState(""), [folder, setFolder] = useState(usual), [path, setPath] = useState();
	const shown = path ?? `${folder.replace(/^\/+|\/+$/g, "")}${folder ? "/" : ""}${slugOf(title) || "new-page"}.md`;
	return <form onSubmit={act(() => { if (!title.trim()) throw new Error("The page needs a title."); return app.makePage(/\.(?:md|markdown)$/i.test(shown) ? shown : `${shown}.md`, title.trim()); })}>
		<h2>New page</h2>
		<label>Title<input name="title" value={title} onChange={event => setTitle(event.target.value)} autoComplete="off" autoFocus/></label>
		<label>Folder<input name="folder" list="edit-folders" value={folder} onChange={event => setFolder(event.target.value)} autoComplete="off" spellCheck="false"/></label>
		<datalist id="edit-folders">{folders.map(x => <option key={x} value={x}/>)}</datalist>
		<label>File<input name="path" className="is-code" value={shown} onChange={event => setPath(event.target.value)} autoComplete="off" spellCheck="false"/></label>
		<Buttons name="Make the page" close={close}/>
	</form>;
}

function PageFacts({ app, act, close }) {
	const { region } = app, { path } = html.dataset, editor = region?.is_page ? region.editor : undefined;
	const [facts, setFacts] = useState(editor?.properties);
	useEffect(() => { if (!facts) app.files.read(path).then(x => setFacts(new Editor(x ?? "").properties)); }, []);
	if (!facts) return null;
	const page = app.index.pages.find(x => x.path === path);
	return <form onSubmit={act(async values => {
		const own_editor = editor ?? new Editor(await app.files.read(path));
		for (const x of ["label", "description", "order"]) own_editor.setProperty(x, values[x].trim());
		own_editor.setProperty("hidden", values.hidden === "on");
		if (!editor) { await app.files.write(path, own_editor.text); await app.saved(); }
		else region.save.now();
		if (values.path.trim() !== path) await app.movePage(values.path.trim());
	})}>
		<h2>This page</h2>
		<label>Name in the index<input name="label" defaultValue={facts.label ?? ""} placeholder={page?.title} autoComplete="off"/></label>
		<label>Description, for search engines<textarea name="description" rows="2" defaultValue={facts.description ?? ""}/></label>
		<label>Order in the index, as a number<input name="order" inputMode="numeric" defaultValue={facts.order ?? ""} autoComplete="off"/></label>
		<label>File<input name="path" className="is-code" defaultValue={path} autoComplete="off" spellCheck="false"/></label>
		<label className="check"><input type="checkbox" name="hidden" defaultChecked={facts.hidden === true}/>Leave it out of the index</label>
		<Buttons name="Save" close={close}/>
	</form>;
}

const NoApp = ({ close }) => <div>
	<h2>There is no page of your app yet</h2>
	<p>This button shows your app beside its code. It is found if it is one of these files, also if you make it now:</p>
	<p><code>index.html</code>, or the same in <code>public</code>, <code>static</code>, <code>www</code> or <code>demo</code></p>
	<p>If it is somewhere else, or has a server of its own, tell it in <code>lilact-doc.json</code>:</p>
	<p><code>{'{ "app": "http://localhost:5173" }'}</code></p>
	<footer><button type="button" className="main" onClick={close}>Close</button></footer>
</div>;

const RemovePage = ({ app, act, close }) => <form onSubmit={act(() => app.removePage())}>
	<h2>Remove this page?</h2>
	<p>The file <code>{html.dataset.path}</code> is removed. Links to it from other pages stay as they are.</p>
	<Buttons name="Remove" close={close} is_removing/>
</form>;

function Token({ app, act, close }) {
	const [is_new, setIsNew] = useState(false);
	return <form onSubmit={act(({ token }) => app.unlock(token))}>
		<h2>{app.files.place.is_expired ? "The token has expired" : "The token for saving"}</h2>
		<p>{app.files.place.is_expired && !is_new ? <>Print a new one. It comes into the command line, where <code>lilact-doc --edit</code> is running.</> : <>The command line shows it, where <code>lilact-doc --edit</code> is running. Every start has a new one.</>}{!app.files.place.key && " Without it, what you write only stays in this browser."}</p>
		<label>Token<input name="token" className="is-code" required autoFocus autoComplete="off" spellCheck="false"/></label>
		{is_new && <p role="status">A new one is in the command line now. The older one isn't accepted anymore.</p>}
		<Buttons name="Use it" close={close}><button type="button" onClick={act(async () => { await app.files.place.renew(); setIsNew(true); return false; })}>Print a new one</button></Buttons>
	</form>;
}

const Discard = ({ app, act, close }) => <form onSubmit={act(async () => { app.region?.remove(); app.region = undefined; await app.files.discard(); await app.forget(); location.reload(); })}>
	<h2>Undo all the changes?</h2>
	<p>These files get the text of the site again:</p>
	<ul>{[...app.files.shown.keys()].map(x => <li key={x}><code>{x}</code></li>)}</ul>
	<Buttons name="Undo them" close={close} is_removing/>
</form>;

function State({ app, close }) {
	const { files, kind } = app, waiting = [...files.shown.keys()];
	return <div>
		<h2>{STATES[files.state === "saved" && waiting.length && files.place?.kind !== "folder" ? "kept" : files.state][0]}</h2>
		{files.state === "refused" && (files.refused.size ? <>
			<p>These changes are kept here, but they can't be written into the files:</p>
			<ul>{[...files.refused].map(([path, message]) => <li key={path}><code>{path}</code>: {message} <button type="button" onClick={async () => { await files.drop(path); app.saved(); }}>Forget this change</button></li>)}</ul>
		</> : <p>{files.message}</p>)}
		{files.state === "saved" && files.place && <p>Everything is written into the {files.place.kind === "server" ? "files of the project" : `folder ${files.place.folder.name}`}.</p>}
		{waiting.length > 0 && files.place?.kind !== "folder" && <>
			<p>{kind === "server" ? "The server can't be reached. These files are sent when it is back:" : "What you write stays in this browser. To take it into the project, write into its folder, or download the files:"}</p>
			<ul>{waiting.map(x => <li key={x}><code>{x}</code></li>)}</ul>
		</>}
		<footer>
			{files.state === "refused" && <button type="button" onClick={() => files.send()}>Try again</button>}
			{waiting.length > 0 && files.place?.kind !== "folder" && <button type="button" onClick={() => app.download()}>Download</button>}
			{kind === "site" && files.place?.kind !== "folder" && globalThis.showDirectoryPicker && <button type="button" onClick={() => { close(); openFolder(app); }}>Write into a folder</button>}
			<button type="button" className="main" onClick={close}>Close</button>
		</footer>
	</div>;
}

// Both of the versions, and the person decides
function Conflict({ app, close }) {
	const [[path, { theirs } = {}] = []] = app.files.conflicts;
	const [text, setText] = useState(() => app.files.drafts.get(path)?.text ?? "");
	if (!path) return <div><h2>All is decided</h2><footer><button type="button" className="main" onClick={close}>Close</button></footer></div>;
	const settle = async x => { await app.files.settle(path, x); if (!app.files.conflicts.size) close(); app.saved(); };
	return <div className="conflict">
		<h2>{path} was changed at two places</h2>
		<p>Take one of the versions, or bring what you need from the other one into yours.</p>
		<div>
			<label>Yours<textarea className="is-code" value={text} onChange={event => setText(event.target.value)} spellCheck="false"/></label>
			<label>In the file{theirs === undefined && ", which is removed"}<textarea className="is-code" value={theirs ?? ""} readOnly/></label>
		</div>
		<footer><button type="button" onClick={() => settle(theirs)}>Take the one in the file</button><button type="button" className="main" onClick={() => settle(text)}>Keep mine</button></footer>
	</div>;
}
