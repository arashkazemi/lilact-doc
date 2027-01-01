/* The page of an empty folder: a project begins with a template, or with an empty page. See template.js for where the templates come from. */

import Lilact from "lilact";
import { Icon } from "./icons.jsx";
import { html } from "./page.js";

const { useEffect, useRef, useState } = Lilact;

const sizeOf = bytes => bytes < 1000 ? `${bytes} bytes` : bytes < 1e6 ? `${Math.round(bytes / 1000)} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
const many = (count, name) => `${count} ${name}${count === 1 ? "" : "s"}`;

const WAYS = [
	{ source: "app", icon: "live", title: "App", text: "A small app with Lilact in TypeScript, its documentation, and the commands for writing and publishing it." },
	{ source: "docs", icon: "page", title: "Only documentation", text: "A first page and a folder for the others, as Markdown." },
];

export function Start({ app }) {
	const wanted = html.dataset.new, { place } = app.files;
	const [source, setSource] = useState(wanted), [template, setTemplate] = useState(), [begun, setBegun] = useState(), [problem, setProblem] = useState(), [busy, setBusy] = useState();
	const top = useRef(null), step = begun ? "begun" : template ? "template" : "choose";
	useEffect(() => { top.current.scrollTop = 0; top.current.querySelector("[data-first]")?.focus({ preventScroll: true }); }, [step]);

	// Without the token, it is asked for, and then it goes on
	async function run(name, action) {
		if (busy) return;
		setBusy(name);
		setProblem();
		try { await action(); }
		catch (error) { if (error.is_locked) app.set({ dialog: "token", afterDialog: () => { if (place.key) setTimeout(() => run(name, action)); } }); else setProblem(error.is_refused ? error.message : "The server can't be reached. Is lilact-doc still running?"); }
		finally { setBusy(); }
	}
	const look = x => run(x, async () => setTemplate(await place.look(x)));
	const begin = name => run("begin", async () => setBegun(await place.begin(template.id, name)));
	useEffect(() => { if (wanted) look(wanted); }, []);

	return <div className="start" ref={top} data-keep-open><main>
		{step === "choose" && <>
			<h1>Begin a project</h1>
			<p className="lead">This folder is empty. Choose what it begins with.</p>
			<div className="ways">{WAYS.map((x, i) => <button key={x.source} type="button" data-first={i === 0 && !wanted ? "" : undefined} disabled={Boolean(busy)} onClick={() => look(x.source)}><Icon name={x.icon}/><strong>{x.title}</strong><span>{x.text}</span></button>)}</div>
			<form onSubmit={event => { event.preventDefault(); look(source); }}>
				<label>From a template
					<input name="source" className="is-code" value={source} onChange={event => setSource(event.target.value)} placeholder="owner/repo" autoComplete="off" autoCapitalize="off" spellCheck="false" aria-describedby="start-help"/>
				</label>
				<button className="main" disabled={Boolean(busy) || !source.trim()}>{busy && busy === source ? "Loading" : "Look at it"}</button>
			</form>
			{problem && <p className="problem" role="alert">{problem}</p>}
			<p id="start-help" className="help">A public repository, like <code>owner/repo</code>, <code>owner/repo/folder</code> or <code>owner/repo#branch</code>, its address on GitHub, GitLab or Codeberg, a package like <code>npm:name</code>, or a folder of this computer, like <code>~/my-template</code>.</p>
			<p><button type="button" className="plain" onClick={() => app.endStart()}>Begin with an empty page</button></p>
		</>}
		{step === "template" && <Template {...{ template, busy, problem, begin }} onBack={() => { setTemplate(); setProblem(); }}/>}
		{step === "begun" && <Begun {...{ app, template, begun, run, busy, problem }}/>}
	</main></div>;
}

function Template({ template, busy, problem, begin, onBack }) {
	const { files, kept, left, scripts, is_own } = template, [name, setName] = useState(template.project);
	const written = files.length - kept.length;
	return <form onSubmit={event => { event.preventDefault(); begin(name); }}>
		<h1>{template.name}</h1>
		{!is_own && <p className="from"><code>{template.label}</code></p>}
		{template.description && <p className="lead">{template.description}</p>}
		<label>Name of the project<input name="name" value={name} onChange={event => setName(event.target.value)} data-first autoComplete="off" autoCapitalize="off" spellCheck="false"/></label>

		<h2>{many(written, "file")}, {sizeOf(template.size)}</h2>
		<ul className="files" tabIndex="0" aria-label="The files">{files.slice(0, 500).map(x => <li key={x} className={kept.includes(x) ? "is-kept" : undefined}><code>{x}</code>{kept.includes(x) && " stays as it is in your folder"}</li>)}{files.length > 500 && <li>and {files.length - 500} others</li>}</ul>

		{left.length > 0 && <><h2>Left out</h2><ul className="left">{left.slice(0, 20).map(x => <li key={x.path}><code>{x.path}</code>, {x.reason}</li>)}{left.length > 20 && <li>and {left.length - 20} others</li>}</ul></>}
		{scripts.length > 0 && <><h2>Its commands</h2><dl>{scripts.map(([x, y]) => <div key={x}><dt><code>{x}</code></dt><dd><code>{y}</code></dd></div>)}</dl></>}
		{!is_own && <p className="help">Only the files are written. Nothing of the template runs before you install its packages.</p>}
		{problem && <p className="problem" role="alert">{problem}</p>}
		<footer><button type="button" onClick={onBack}>Back</button><button className="main" disabled={Boolean(busy) || !name.trim()}>{busy ? "Writing" : "Make the project"}</button></footer>
	</form>;
}

function Begun({ app, template, begun, run, busy, problem }) {
	const { place } = app.files, { install, bundler } = app.project, { is_own, has_settings } = template, output = useRef(null);
	const is_running = install?.state === "running", is_installed = install?.state === "done", has_problem = install?.state === "wrong";
	const go = (has_app = false) => { try { if (has_app) sessionStorage.setItem("lilact-doc-show", "app"); } catch { /* it isn't allowed */ } location.assign(app.root); };
	useEffect(() => { if (output.current) output.current.scrollTop = output.current.scrollHeight; }, [install?.output]);

	// The app is shown when it is made for the first time
	const is_ready = is_installed && (!bundler || bundler.state !== "running");
	useEffect(() => {
		if (!is_ready) return;
		const timeout = setTimeout(() => place.app().then(x => go(Boolean(x.port || x.address)), () => go()), bundler ? 0 : 1200); // the bundler begins right after the packages
		return () => clearTimeout(timeout);
	}, [is_ready, Boolean(bundler)]);

	if (!begun.has_package) return <>
		<h1>The project is ready</h1>
		{begun.kept.length > 0 && <Kept files={begun.kept}/>}
		<footer><button type="button" className="main" data-first onClick={() => go()}>Go to the pages</button></footer>
	</>;
	return <>
		<h1>{is_installed ? "The packages are installed" : is_running ? "Installing the packages" : "The files are there"}</h1>
		{begun.kept.length > 0 && <Kept files={begun.kept}/>}
		{begun.can_install ? <>
			{!install && <>
				<p className="lead">The next step is installing its packages with <code>{begun.command}</code>.</p>
				<p className="help">{is_own ? "After that, the app is made and opens here." : "From then on, the code of the template and of its packages can run on this computer, like any program. So only go on if you trust them."}</p>
			</>}
			{is_running && <p className="lead"><code>{begun.command}</code> is running. It can take a minute.</p>}
			{is_installed && <p className="lead">{bundler?.state === "running" ? "The app is being made." : "The project opens now."}</p>}
			{has_problem && <p className="problem" role="alert">The packages can't be installed. This is what the command has told:</p>}
			{install?.output && !is_installed && <pre ref={output} tabIndex="0" aria-label="The output of the command">{install.output}</pre>}
			{problem && <p className="problem" role="alert">{problem}</p>}
			{!is_installed && <footer><button type="button" onClick={() => go()}>{is_running ? "Go to the pages in the meantime" : "Later"}</button><button type="button" className="main" data-first disabled={is_running || Boolean(busy)} onClick={() => run("install", () => place.install())}>{is_running ? "Installing" : has_problem ? "Try it again" : "Install the packages"}</button></footer>}
		</> : <>
			<p className="lead">Go on in the command line, in this folder:</p>
			<pre>{`${begun.command}\nnpx lilact-doc --edit --files`}</pre>
			<p className="help">The second one opens all the files of the project, with its app beside them.{!is_own && " From then on, the code of the template and of its packages can run on this computer, like any program."}{!is_own && has_settings && " Its settings and its own templates of the pages are used then too."}</p>
			<footer><button type="button" className="main" data-first onClick={() => go()}>Go to the pages</button></footer>
		</>}
	</>;
}

const Kept = ({ files }) => <p className="help">{files.length === 1 ? "This file was there before, and stays as it is" : "These files were there before, and stay as they are"}: {files.map((x, i) => <span key={x}>{i > 0 && ", "}<code>{x}</code></span>)}</p>;
