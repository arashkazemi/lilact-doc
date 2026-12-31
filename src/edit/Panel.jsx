/*
	The panel at the side: what isn't described yet, what is wrong, and the assistant, if it isn't turned off.
*/

import Lilact from "lilact";
import { Icon } from "./icons.jsx";
import { ProposalList } from "./Proposals.jsx";

const { useEffect, useState, useSyncExternalStore } = Lilact;

export function Panel({ app }) {
	useSyncExternalStore(app.subscribe, () => app.version, () => app.version);
	const { index, options } = app;
	const [module, setModule] = useState(), [problem, setProblem] = useState();
	useEffect(() => { if (options.assistant) app.loadAssistant().then(setModule, error => setProblem(error.message)); }, []);

	return <aside className="edit-panel" aria-label="To do" data-keep-open onKeyDown={event => { if (event.key === "Escape") app.setPanel(false); }}>
		<header><h2>{options.assistant ? "Assistant" : "To do"}</h2><button type="button" className="round" aria-label="Close" onClick={() => app.setPanel(false)}><Icon name="close"/></button></header>
		<div className="panel-text">
			<ToDo app={app} index={index} can_write={Boolean(module && app.assistant?.connection)}/>
			<ProposalList app={app}/>
			{problem && <p className="problem">{problem}</p>}
			{module && <module.AssistantView app={app} assistant={app.assistant}/>}
		</div>
		{module && <module.AssistantInput app={app} assistant={app.assistant}/>}
	</aside>;
}

// The member of something belongs to it
const scopeOf = ({ name, path }) => name ? [`name:${name.split(".")[0]}`, `file:${name}`] : [`page:${path}`, `file:${path}`];

function ToDo({ app, index: { problems = [], described, count }, can_write }) {
	const [is_whole, setWhole] = useState(false);
	const wrong = problems.filter(x => x.is_wrong), missing = problems.filter(x => x.is_missing && !x.is_minor);
	const names = [...new Map(missing.map(x => [x.name, x])).values()];
	const list = [...wrong, ...names], shown = is_whole ? list : list.slice(0, 5);
	if (!count && !list.length) return null;
	return <section className="to-do">
		{count > 0 && <><p><strong>{described} of {count}</strong> are described</p><progress value={described} max={count} aria-label="Described"/></>}
		{list.length > 0 && <ul>{shown.map((x, i) => <li key={i} className={x.is_wrong ? "is-wrong" : undefined}>
			<a href={new URL(x.href, app.root).href}>{x.name ?? x.title}</a> <span>{x.is_wrong ? x.message : missing.filter(y => y.name === x.name).map(y => y.message).join(" ")}</span>
			{can_write && <button type="button" className="plain" onClick={() => app.assistant.send(x.is_wrong ? `Correct only this in ${x.name ?? x.path}: ${x.message}` : `Describe ${x.name}, with everything that is missing.`, { scope: scopeOf(x) })}>{x.is_wrong ? "Correct" : "Write"}</button>}
		</li>)}</ul>}
		{list.length > 5 && <button type="button" className="plain" onClick={() => setWhole(!is_whole)}>{is_whole ? "Show less" : `Show all ${list.length}`}</button>}
		{can_write && names.length > 1 && <button type="button" className="plain" onClick={() => app.assistant.send("Describe everything that has no description yet, one after another. Begin with what a user of the package needs first.", { scope: "everything" })}>Write all of them</button>}
	</section>;
}
