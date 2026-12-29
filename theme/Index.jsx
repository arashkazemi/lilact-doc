import { KINDS, useSite } from "lilact-doc";
import { Flower } from "./Icon.jsx";
import { Summary } from "./Module.jsx";

/** All the names, from A to Z. The buttons are handled by site.js. */
export default function Index() {
	const { doc, page, url } = useSite();
	const entries = doc.modules.flatMap(x => x.entries).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || (a.name < b.name ? 1 : -1));
	const letters = Map.groupBy(entries, x => x.name.match(/[a-z]/i)?.[0].toUpperCase() ?? "#");
	const kinds = Object.keys(KINDS).filter(kind => entries.some(x => x.kind === kind));
	for (const x of letters.keys()) page.headings.push({ id: `letter-${x}`, level: 2, text: x });

	return <>
		<h1>Index</h1>
		{kinds.length > 1 && <div className="filters" role="group" aria-label="Show only">{kinds.map(x => <button key={x} type="button" data-kind={x} aria-pressed="false"><Flower kind={x}/>{KINDS[x]}</button>)}</div>}
		<div className="overview index">{[...letters].map(([letter, list]) => <section key={letter}>
			<h2 id={`letter-${letter}`}>{letter}</h2>
			<ul>{list.map(x => <li key={x.href} data-kind={x.kind}><a href={url(x.href)}><Flower kind={x.kind}/><span className="name">{x.name}</span></a><span className="summary"><Summary entry={x}/></span></li>)}</ul>
		</section>)}</div>
	</>;
}
