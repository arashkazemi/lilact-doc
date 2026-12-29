import { useSite } from "lilact-doc";
import { Flower } from "./Icon.jsx";

/** What is on this page, at the other side. site.js marks the part that is being read. */
export default function Contents({ headings }) {
	const shown = headings.filter(x => x.level === 2 || x.level === 3);
	if (shown.length < 2) return <div className="contents"/>;
	return <nav className="contents" aria-label="On this page">
		<h2>On this page</h2>
		<ul>{shown.map(x => <li key={x.id} className={x.level === 3 ? "inner" : undefined}><a href={`#${x.id}`}>{x.kind && <Flower kind={x.kind}/>}{x.text}</a></li>)}</ul>
	</nav>;
}
