import { Editable, useSite } from "lilact-doc";
import Code, { Highlighted } from "./Code.jsx";
import Example from "./Example.jsx";
import { Flower, Icon } from "./Icon.jsx";
import Markdown from "./Markdown.jsx";
import Members from "./Members.jsx";
import Signature from "./Signature.jsx";

/** A function, a component, a class, a type or a constant of a module. */
export default function Entry({ entry }) {
	const { page } = useSite();
	page.headings.push({ id: entry.id, level: 2, text: entry.name, kind: entry.kind });
	page.entry_href = entry.href;
	const methods = entry.members?.filter(x => x.kind) ?? [];

	const result = <section className="entry" id={entry.id}>
		<header>
			<h2><Flower kind={entry.kind}/><a href={`#${entry.id}`}>{entry.name}</a></h2>
			<span className="kind">{entry.kind}{entry.is_default && ", default export"}</span>
			<SourceLink source={entry.source}/>
		</header>
		<Body entry={entry}/>
		{entry.kind !== "type" && methods.length > 0 && <div className="methods">{methods.map(x => <Member key={`${x.name}${x.is_static}`} member={x} entry={entry}/>)}</div>}
	</section>;
	return result;
}

function Body({ entry, owner }) {
	const { doc } = useSite();
	const { signatures = [], kind, source: { path }, form } = entry;
	const is_component = kind === "component";
	const type_params = entry.type_params?.length ? `<${entry.type_params.join(", ")}>` : "";

	return <>
		{entry.deprecated && <aside className="note warning"><strong>Deprecated</strong><p>{entry.deprecated !== true && <Markdown document={doc.parse(entry.deprecated, path)}/>}</p></aside>}
		{signatures.map((x, i) => <Signature key={i} name={entry.name} signature={x} kind={kind} owner={owner} isStatic={entry.is_static}/>)}
		{!signatures.length && entry.type && <pre className="signature"><code><Highlighted language="ts" own={entry.name} code={kind === "type" ? `type ${entry.name}${type_params} = ${entry.type}` : `${entry.name}: ${entry.type}${entry.default !== undefined && entry.default !== entry.type ? ` = ${entry.default}` : ""}`}/></code></pre>}
		{entry.parents?.length > 0 && <pre className="signature"><code><Highlighted language="ts" own={entry.name} code={`interface ${entry.name}${type_params} extends ${entry.parents.join(", ")}`}/></code></pre>}

		<Editable of={entry}><Text/></Editable>
	</>;

	// Everything that comes from the comment
	function Text() {
		return <>
			<Markdown document={entry.document ?? doc.parse(entry.text ?? "", path)} shift={2}/>

			{signatures.map((x, i) => {
				const params = is_component ? x.params[0]?.members ?? [] : x.params.map(y => ({ ...y, is_param: true, others: undefined }));
				const others = (is_component ? x.params[0]?.others : x.params.flatMap(y => y.members?.length ? y.others ?? [] : [])) ?? [];
				const is_known = params.some(y => y.description || y.default || (is_component ? y.type : y.members?.some(z => z.description || z.default))); // the types are in the signature
				const has_members = is_known || others.length > 0, has_result = !is_component && x.returns_description;
				return (has_members || has_result) && <div key={i} className="parts">
					{has_members && <Members title={is_component ? "Props" : "Parameters"} members={params} others={others.filter(y => y)} path={path}/>}
					{has_result && <><h4>Returns</h4><Markdown document={doc.parse(x.returns_description, path)} shift={3}/></>}
				</div>;
			})}
			{kind === "type" && entry.members?.length > 0 && <Members title={form === "enum" ? "Values" : "Members"} members={entry.members} path={path}/>}

			{entry.throws?.length > 0 && <><h4>Throws</h4><ul>{entry.throws.map((x, i) => <li key={i}>{x.type && <><code>{x.type}</code> </>}<Markdown document={doc.parse(x.description, path)} shift={3}/></li>)}</ul></>}
			{entry.examples?.length > 0 && <><h4>{entry.examples.length > 1 ? "Examples" : "Example"}</h4>{entry.examples.map((x, i) => <ExampleOf key={i} example={x} path={path}/>)}</>}
			{entry.see?.length > 0 && <><h4>See also</h4><ul>{entry.see.map((x, i) => <li key={i}><Markdown document={doc.parse(/^[\w$.]+$/.test(x) ? `{@link ${x}}` : x, path)}/></li>)}</ul></>}
			{typeof entry.since === "string" && <p className="since">Since {entry.since}</p>}
		</>;
	}
}

function ExampleOf({ example, path }) {
	const { doc } = useSite();
	if (example.text) return <Markdown document={doc.parse(example.text, path)} shift={3}/>;
	const language = /^\s*</.test(example.code) || /<[A-Za-z][^]*>/.test(example.code) ? "jsx" : "js";
	return <Code code={example.code} language={language} title={example.title}/>;
}

function Member({ member, entry }) {
	const id = `${entry.id}.${member.name}`;
	return <section className="member" id={id}>
		<h3><Flower kind={member.kind}/><a href={`#${id}`}>{member.name}</a>{member.is_static && <span className="kind">static</span>}</h3>
		<Body entry={{ ...member, source: member.source ?? entry.source }} owner={entry.name}/>
	</section>;
}

export function SourceLink({ source }) {
	const { doc } = useSite();
	const href = doc.sourceLink(source), place = doc.sourcePlace(source), title = `${source.path}, line ${source.line}`;
	if (href) return <a className="source" href={href} rel="noopener" title={title} data-source={place}><Icon name="code"/>Source</a>;
	return place ? <button type="button" className="source" title={title} data-source={place}><Icon name="code"/>Source</button> : null;
}
