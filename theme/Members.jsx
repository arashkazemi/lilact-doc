import { Editable, useSite } from "lilact-doc";
import { Highlighted } from "./Code.jsx";
import Markdown from "./Markdown.jsx";

const Text = ({ text, path }) => {
	const { doc } = useSite();
	return text ? <Markdown document={doc.parse(text, path)} shift={3}/> : null;
};

// Whether the description already has the default value
const isTold = x => /default/i.test(x.description ?? "") && x.description.includes(String(x.default).replace(/^["'`]|["'`]$/g, ""));

// "required" is only told if there is a type, as without one nobody has said it
/** The parameters of a function, the props of a component or the members of a type: names, types, defaults and what they are for. */
export default function Members({ title, members, path, others = [], level = 0 }) {
	if (!members.length && !others.length) return null;
	return <>
		{title && <h4>{title}</h4>}
		<dl className="members">{members.map(x => <div key={x.name} className={x.deprecated ? "deprecated" : undefined}>
			<dt>
				<code className="name">{x.rest && "..."}{x.name}</code>
				{x.type && <code className="type"><Highlighted language="ts" code={x.type}/></code>}
				{x.type && !x.optional && !x.rest && x.is_param && <span className="required">required</span>}
			</dt>
			<dd>
				{x.source ? <Editable of={x}><Text text={x.description} path={path}/></Editable> : <Text text={x.description} path={path}/>}
				{x.deprecated && <div className="deprecated-text"><Text text={`Deprecated. ${typeof x.deprecated === "string" ? x.deprecated : ""}`} path={path}/></div>}
				{x.default !== undefined && x.default !== "undefined" && !isTold(x) && <p className="default">Default <code>{x.default}</code></p>}
				{x.members?.length > 0 && level < 2 && <Members members={x.members.map(y => ({ ...y, is_param: undefined }))} path={path} level={level + 1}/>}
			</dd>
		</div>)}</dl>
		{others.length > 0 && <p className="others">Also takes {others.map((x, i) => <span key={x}>{i > 0 && ", "}<code><Highlighted language="ts" code={x}/></code></span>)}.</p>}
	</>;
}
