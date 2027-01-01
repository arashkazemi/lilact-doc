/* The packages of the project, in the panel of the files. See packages.js. */

import Lilact from "lilact";
import { Icon } from "./icons.jsx";

const { useEffect, useRef, useState } = Lilact;

export function Packages({ app }) {
	const { place } = app.files, { install } = app.project, is_running = install?.state === "running";
	const [about, setAbout] = useState(), [newer, setNewer] = useState(), [problem, setProblem] = useState(), [busy, setBusy] = useState(false), [asked, setAsked] = useState();

	async function run(action) {
		setProblem();
		try { return await action(); }
		catch (error) { if (error.is_locked) app.set({ dialog: "token", afterDialog: () => { if (place.key) setTimeout(() => run(action)); } }); else setProblem(error.is_refused ? error.message : "The server can't be reached."); }
	}
	const load = () => run(async () => setAbout(await place.packages()));
	useEffect(() => { load(); }, [install?.state, place.key]); // also after each command
	useEffect(() => { if (install?.state === "done") setNewer(); }, [install]);

	const change = values => run(() => place.changePackages(values));
	const find = async () => { setBusy(true); await run(async () => setNewer((await place.newerPackages()).newer)); setBusy(false); };

	if (!about) return <div className="panel-text packages" aria-busy={!problem}>{problem && <p className="problem" role="alert">{problem}</p>}</div>;
	const { list, manager, has_file, is_trusted } = about, missing = list.filter(x => !x.installed), can_update = list.filter(x => x.installed && newer?.[x.name] && newer[x.name] !== x.installed);
	const listOf = (title, items) => items.length > 0 && <><h3>{title}</h3><ul>{items.map(x => asked === x.name ? <li key={`${x.name}?`} className="is-asked"><span>Remove {x.name}?</span><button type="button" className="main is-removing" autoFocus disabled={is_running} onClick={() => { setAsked(); change({ way: "remove", name: x.name }); }}>Remove</button><button type="button" className="plain" onClick={() => setAsked()}>Cancel</button></li> : <li key={x.name}>
		<a href={`https://www.npmjs.com/package/${x.name}`} target="_blank" rel="noopener" title={`${x.name} on npm, ${x.wanted} is wanted`}>{x.name}</a>
		<small className={x.installed ? undefined : "is-wrong"}>{x.installed ?? "not installed"}</small>
		{can_update.includes(x) && <button type="button" className="plain" disabled={is_running} aria-label={`Update ${x.name} to ${newer[x.name]}`} onClick={() => change({ way: "add", name: `${x.name}@${newer[x.name]}`, is_dev: x.is_dev })}>{newer[x.name]}</button>}
		<button type="button" className="round" disabled={is_running} aria-label={`Remove ${x.name}`} title={`Remove ${x.name}`} onClick={() => setAsked(x.name)}><Icon name="remove"/></button>
	</li>)}</ul></>;

	return <div className="panel-text packages">
		<Add {...{ place, is_running, change }}/>
		{!is_trusted && <p className="help">This project is from a template, and nothing of it has run yet. When something is installed, the code of the template and of its packages can run on this computer, like any program.</p>}
		{problem && <p className="problem" role="alert">{problem}</p>}
		{is_running && <p role="status"><code>{install.command}</code> is running.</p>}
		{install?.state === "wrong" && <p className="problem" role="alert">It didn't work. This is what <code>{install.command}</code> has told:</p>}
		{install?.output && install.state !== "done" && <Output text={install.output}/>}

		{missing.length > 0 && !is_running && <p><button type="button" className="main" onClick={() => change({ way: "install" })}>{missing.length === list.length ? "Install all" : `Install what is missing (${missing.length})`}</button></p>}
		{listOf("Dependencies", list.filter(x => !x.is_dev))}
		{listOf("For development", list.filter(x => x.is_dev))}
		{!list.length && <p>{has_file ? "There are no packages yet." : "There are no packages yet. The first one also makes a package.json."}</p>}
		{list.length > missing.length && <p className="newer" role="status">{newer && !can_update.length ? "They are all the newest ones." : newer ? `${can_update.length} can be newer. Press a version to take it.` : <button type="button" className="plain" disabled={busy || is_running} onClick={find}>{busy ? "Looking for newer versions" : "Look for newer versions"}</button>}</p>}
		<p className="help">{has_file && <>This is what the <code>package.json</code> of the project lists. </>}The changes are made with <code>{manager}</code>.</p>
	</div>;
}

// The names come from npm while one is written, so a wrong one is seen before it is installed
function Add({ place, is_running, change }) {
	const [name, setName] = useState(""), [is_dev, setDev] = useState(false), [found, setFound] = useState([]), text = useRef(""), chosen = useRef(), input = useRef(null);
	useEffect(() => {
		text.current = name;
		if (name.trim().length < 2 || name === chosen.current) return setFound([]);
		const timeout = setTimeout(() => place.searchPackages(name).then(x => { if (text.current === name) setFound(x.found); }, () => {}), 250);
		return () => clearTimeout(timeout);
	}, [name]);
	const add = async name => { if (!await change({ way: "add", name, is_dev })) return; setName(""); setFound([]); };
	return <form className="add-package" onSubmit={event => { event.preventDefault(); add(name); }}>
		<div><input ref={input} name="package" className="is-code" aria-label="The name of a package" placeholder="Add a package" value={name} onChange={event => setName(event.target.value)} autoComplete="off" autoCapitalize="off" spellCheck="false" autoFocus/>
			<button className="main" disabled={is_running || !name.trim()}>Install</button></div>
		<label className="check"><input type="checkbox" checked={is_dev} onChange={event => setDev(event.target.checked)}/>Only for development</label>
		{found.length > 0 && name.trim() && <ul className="found" aria-label="Packages with this name">{found.map(x => <li key={x.name}><button type="button" onClick={() => { chosen.current = x.name; setName(x.name); setFound([]); input.current.focus(); }}><span><strong>{x.name}</strong> <small>{x.version}</small></span><span>{x.description}</span></button></li>)}</ul>}
	</form>;
}

function Output({ text }) {
	const box = useRef(null);
	useEffect(() => { box.current.scrollTop = box.current.scrollHeight; }, [text]);
	return <pre ref={box} tabIndex="0" aria-label="The output of the command">{text}</pre>;
}
