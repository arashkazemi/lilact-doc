/*
	The files of the project at the side, if the server is started with --files. A code is saved by itself, but only while it has no mistake.
	The templates of the pages are drawn while they are written, before anything is saved.
*/

import Lilact from "lilact";
import { joinChanges, joinOwn } from "../write.js";
import { CodeEditor } from "./CodeEditor.jsx";
import { Icon } from "./icons.jsx";
import { Packages } from "./Packages.jsx";

const { useEffect, useMemo, useRef, useState, useSyncExternalStore } = Lilact;

const nameOf = path => path.split("/").at(-1);

/** A file that is open. What isn't saved is kept while the page is open. */
export class CodeFile {
	#listeners = new Set;
	#timeout;
	version = 0;
	problem = undefined;
	is_saving = false;

	/** `original` is the text of the original template, if there is no own one yet. */
	constructor(app, path, saved, { original, template } = {}) { Object.assign(this, { app, path, saved, original, template, text: saved ?? original ?? "" }); }
	subscribe = listener => { this.#listeners.add(listener); return () => this.#listeners.delete(listener); };
	tell() { this.version++; for (const x of this.#listeners) x(); }
	get is_saved() { return this.text === (this.saved ?? this.original ?? ""); }

	change = text => {
		this.text = text;
		this.mark = undefined; // its line can be another one now
		clearTimeout(this.#timeout);
		this.#timeout = setTimeout(() => this.save(), this.template ? 350 : 700);
		this.tell();
	};

	/** Saves it, if it has no mistake. `is_forced` also saves one with mistakes. */
	async save(is_forced = false) {
		clearTimeout(this.#timeout);
		const { app, path, text } = this;
		const problem = !/\.(?:md|markdown)$/i.test(path) && await app.project.checkCode(path, text) || (this.template && await app.project.previewTemplate(this.template, text));
		if (text !== this.text) return; // the newer one is on its way
		this.problem = problem;
		if (this.is_saved || problem && !is_forced) return this.tell();
		const from = this.saved;
		this.saved = text;
		this.is_saving = true;
		this.tell();
		try { await app.files.write(path, text, from); if (this.template) app.project.has_new_theme = true; }
		finally { this.is_saving = false; this.tell(); }
		await app.saved();
	}

	/** It was changed somewhere else. What is typed here stays. */
	take(text, is_own = false) {
		if (text === this.saved || text === undefined) return;
		const joined = this.is_saved ? text : (is_own ? joinOwn : joinChanges)(this.saved ?? "", this.text, text);
		if (joined === undefined) return void this.app.files.oppose(this.path, this.text, this.saved, text, is_own);
		this.saved = text;
		this.text = joined;
		this.tell();
		if (joined !== text) this.change(joined);
	}
}

// The page changes after it. While a button of the mouse is pressed on it, the click would be lost.
const afterPress = action => { if (document.querySelector(":active")) addEventListener("pointerup", () => setTimeout(action), { once: true }); else action(); };

const useStore = x => { useSyncExternalStore(x.subscribe, () => x.version, () => x.version); return x; };

export function CodePanel({ app }) {
	useStore(app);
	const { code, has_files, is_packages } = app.project, href = code?.is_source ? app.doc.sourceLink({ path: code.path, line: (code.mark ?? 0) + 1 }) : undefined;
	return <aside className="edit-panel code-panel" aria-label={code && !has_files ? "Source" : "Files"} data-keep-open>
		<header>
			{(code || is_packages) && has_files && <button type="button" className="round" aria-label="All files" title="All files" onClick={() => app.project.openCode()}><Icon name="back"/></button>}
			<h2 title={code?.path}>{code ? <>{nameOf(code.path)} <small>{code.path.split("/").slice(0, -1).join("/")}</small></> : is_packages ? "Packages" : "Files"}</h2>
			{href && <a className="round" href={href} target="_blank" rel="noopener" aria-label="Open it in the repository" title="Open it in the repository"><Icon name="outside"/></a>}
			<button type="button" className="round" aria-label="Close" onClick={() => app.project.setCode(false)}><Icon name="close"/></button>
		</header>
		{app.project.build_problem && <p className="build-problem" role="alert">The pages can't be made again: {app.project.build_problem.path && <button type="button" onClick={() => app.project.openCode(app.project.build_problem.path, app.project.build_problem.line)}>{app.project.build_problem.path}{app.project.build_problem.line !== undefined && `, line ${app.project.build_problem.line + 1}`}</button>} {app.project.build_problem.message} <span>The last good ones are shown.</span></p>}
		{code ? <FileEditor key={code.path} app={app} file={code}/> : is_packages ? <Packages app={app}/> : <FileList app={app}/>}
		<Bundler app={app}/>
	</aside>;
}

function FileEditor({ app, file }) {
	const { text, path, problem, is_saved, is_saving, original, saved, template, mark, is_source } = useStore(file), editor = useRef(null), is_read = Boolean(is_source && !app.is_editing);
	const [asked, setAsked] = useState(), [message, setMessage] = useState();
	useEffect(() => { if (app.project.code_line !== undefined) { editor.current.goTo(app.project.code_line); app.project.code_line = undefined; } });
	useEffect(() => { if (!is_read) app.project.learn(); }, [is_read, app.project.code_version]);
	const act = action => async event => { event?.preventDefault(); setMessage(); try { await action(event); setAsked(); } catch (error) { setMessage(error.message); } };
	const Actions = () => <>
		{own && !template && app.project.has_files && <button type="button" className="plain" onClick={() => setAsked("rename")}>Rename</button>}
		{own && app.project.has_files && <button type="button" className="plain" onClick={() => setAsked("remove")}>{template && original !== undefined ? "Use the original" : "Remove"}</button>}
	</>;
	const own = saved !== undefined, { files } = app;
	const state = problem ? undefined : files.conflicts.has(path) ? "Changed at two places" : files.drafts.has(path) && /^(?:away|locked)$/.test(files.state) ? "Waits in this browser" : is_saving ? "Saving" : is_saved ? own ? "Saved" : "The original. Your first change makes your own copy" : "Not saved yet";

	return <>
		<CodeEditor value={text} path={path} label={path} readOnly={is_read} mark={mark} problem={problem} onChange={file.change} onSave={() => file.save()} known={template ? undefined : app.project.known} onEnter={() => app.closeText()} onLeave={() => afterPress(() => file.is_saved || file.save())} editorRef={editor}/>
		<div className={`code-state${problem ? " is-wrong" : ""}`} role="status">
			{is_read ? <><p>Only for reading</p><button type="button" className="plain" onClick={() => { app.setEditing(true); app.project.openSource(`${path}:${(mark ?? 0) + 1}`); }}>Edit</button></> : problem && !asked ? <>
				<p><strong>{is_saving ? "Saving." : is_saved ? "Saved with a mistake." : "Not saved."}</strong> {problem.line !== undefined && <button type="button" className="plain" onClick={() => editor.current.goTo(problem.line, problem.column)}>Line {problem.line + 1}</button>} {problem.message}</p>
				{!is_saved && <button type="button" className="plain" onClick={() => problem.is_locked ? app.set({ dialog: "token" }) : file.save(true)}>{problem.is_locked ? "Give the token" : "Save it anyway"}</button>}{Actions()}
			</> : asked === "rename" ? <form onSubmit={act(event => app.project.renameFile(path, new FormData(event.currentTarget).get("path").trim()))}>
				<input name="path" className="is-code" aria-label="The new path" defaultValue={path} autoFocus spellCheck="false" autoComplete="off"/><button className="main">Rename</button><button type="button" className="plain" onClick={() => setAsked()}>Cancel</button>
			</form> : asked === "remove" ? <>
				<p>{template && original !== undefined ? "Remove your copy, and use the original again?" : `Remove ${nameOf(path)}?`}</p><button type="button" className="main is-removing" onClick={act(() => app.project.removeFile(path))}>Remove</button><button type="button" className="plain" onClick={() => setAsked()}>Cancel</button>
			</> : <>
				<p>{state}</p>{Actions()}
			</>}
			{message && <p className="problem" role="alert">{message}</p>}
		</div>
	</>;
}

function FileList({ app }) {
	const [list, setList] = useState(), [problem, setProblem] = useState(), [filter, setFilter] = useState(""), [is_new, setNew] = useState(false);
	const load = () => app.project.listFiles().then(x => { setList(x); setProblem(); }, setProblem);
	useEffect(() => { load(); }, [app.project.code_version, app.files.place?.key]);
	const words = filter.toLowerCase().split(/\s+/).filter(Boolean), isFound = x => words.every(y => x.toLowerCase().includes(y));
	const { files = [], templates } = list ?? {}, folders = useMemo(() => Map.groupBy(files.filter(isFound), x => x.split("/").slice(0, -1).join("/")), [files, filter]);
	const own = templates ? new Set(files.filter(x => x.startsWith(`${templates.folder}/`))) : undefined;

	if (problem) return <div className="panel-text"><p>{problem.is_locked ? "The files are only for who has the token of this run." : problem.message}</p><button type="button" className="main" onClick={() => problem.is_locked ? app.set({ dialog: "token", afterDialog: load }) : load()}>{problem.is_locked ? "Give the token" : "Try again"}</button></div>;
	if (!list) return <div className="panel-text" aria-busy="true"/>;
	const isOpen = (folder, list) => words.length > 0 || folders.size < 6 || !folder || list.some(x => x === app.project.last_code || app.project.unsaved.has(x));
	const Row = ({ path, name = nameOf(path), more }) => <li><button type="button" onClick={() => app.project.openCode(path)}><Icon name={/\.(?:md|markdown)$/i.test(path) ? "page" : "code"}/><span>{name}</span>{app.project.unsaved.has(path) ? <small className="is-wrong">not saved</small> : more && <small>{more}</small>}</button></li>;
	const make = async event => { event.preventDefault(); try { await app.project.makeFile(new FormData(event.currentTarget).get("path").trim()); } catch (error) { setProblem(error); } };
	const names = templates ? [...Object.keys(templates.files), "style.css"].filter(x => isFound(`${templates.folder}/${x}`)) : [];

	return <div className="panel-text file-list">
		<div className="find"><input type="search" aria-label="Find a file" placeholder="Find a file" value={filter} onChange={event => setFilter(event.target.value)} autoComplete="off" spellCheck="false" autoFocus
			onKeyDown={event => { if (event.key === "Enter") { const [first] = [...folders.values()].flat(); if (first) app.project.openCode(first); } }}/>
			<button type="button" className="round" aria-label="New file" title="New file" aria-pressed={is_new} onClick={() => setNew(!is_new)}><Icon name="plus"/></button></div>
		<button type="button" className="to-packages" onClick={() => app.project.openPackages()}><Icon name="box"/><span>Packages</span>{app.project.install?.state === "running" ? <small>working</small> : app.project.install?.state === "wrong" && <small className="is-wrong">a problem</small>}</button>
		{is_new && <form className="new-file" onSubmit={make}><input name="path" className="is-code" aria-label="The path of the new file" placeholder="src/name.tsx" required autoFocus autoComplete="off" spellCheck="false"/><button className="main">Make it</button></form>}
		{names.length > 0 && <details open={words.length > 0 || names.some(x => `${templates.folder}/${x}` === app.project.last_code || app.project.unsaved.has(`${templates.folder}/${x}`))} key={`t${Boolean(words.length)}`}><summary>Templates of these pages</summary><ul>{names.map(x => <Row key={x} path={`${templates.folder}/${x}`} name={x} more={own.has(`${templates.folder}/${x}`) ? "yours" : undefined}/>)}</ul></details>}
		{[...folders].map(([folder, list]) => <details key={`${folder} ${Boolean(words.length)}`} open={isOpen(folder, list)}><summary>{folder || app.index.name || "The project"}</summary><ul>{list.map(x => <Row key={x} path={x}/>)}</ul></details>)}
		{!folders.size && !names.length && <p>There is no such file.</p>}
	</div>;
}

const BUNDLER = { running: "The bundler is working", done: "Bundled", ended: "Bundled", wrong: "The bundler has a problem" };

function Bundler({ app: { project: { bundler } } }) {
	if (!bundler) return null;
	return <details className={`bundler is-${bundler.state}`} key={bundler.state === "wrong" ? "wrong" : "other"} open={bundler.state === "wrong"}>
		<summary>{BUNDLER[bundler.state]}<code>{bundler.command}</code></summary>
		<pre>{bundler.output || "It has said nothing."}</pre>
	</details>;
}
