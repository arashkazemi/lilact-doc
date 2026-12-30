import { Editable, KINDS, useSite } from "lilact-doc";
import Entry from "./Entry.jsx";
import { Flower } from "./Icon.jsx";
import Markdown, { Inline } from "./Markdown.jsx";
import Code from "./Code.jsx";

/** The page of a file of the code. */
export default function Module({ module }) {
	const { doc, url } = useSite();
	const groups = Map.groupBy(module.entries, x => x.category ?? KINDS[x.kind]); // by @category, or by the kind

	return <>
		<h1>{module.name}</h1>
		<Editable of={module}>
			<Markdown document={module.document} shift={0} skipTitle/>
			{module.examples?.map((x, i) => x.code ? <Code key={i} code={x.code} title={x.title} language="jsx"/> : <Markdown key={i} document={doc.parse(x.text, module.path)}/>)}
		</Editable>
		{module.guide && <Editable of={module.guide}><Markdown document={module.guide} skipTitle/></Editable>}
		{module.entries.length > 1 && <nav className="overview" aria-label="What is in this module">{[...groups].map(([title, list]) => <div key={title}>
			<h2 className="small">{title}</h2>
			<ul>{list.map(x => <li key={x.id}><a href={`#${x.id}`}><Flower kind={x.kind}/><span className="name">{x.name}</span></a><span className="summary"><Summary entry={x}/></span></li>)}</ul>
		</div>)}</nav>}
		{module.entries.map(x => <Entry key={x.id} entry={x}/>)}
	</>;
}

export function Summary({ entry }) {
	const { doc } = useSite();
	const document = doc.parse(entry.summary ?? "", entry.source.path);
	return document.blocks[0]?.t === "paragraph" ? <Inline text={document.blocks[0].text} document={document} in_link/> : null;
}
