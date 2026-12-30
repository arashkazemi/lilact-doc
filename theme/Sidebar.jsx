import { useSite } from "lilact-doc";
import { Flower, Icon } from "./Icon.jsx";

/** The index at the side: the pages in their folders, and the modules with what is in them. The sections of the page are only shown if there is no place for Contents. */
export default function Sidebar() {
	const { doc, page, url, options } = useSite();
	const folders = Map.groupBy(doc.pages.filter(x => !x.front.hidden), x => x.folder);
	const [loose, last] = [folders.get("") ?? [], []];
	for (let i = loose.length; i-- > 1 && loose[i].order >= 1e5; ) last.unshift(loose[i]); // the changes and the like are at the end
	const is_large = doc.modules.reduce((sum, x) => sum + x.entries.length, 0) > 400; // then only the current module can be opened
	const own = loose.slice(0, loose.length - last.length);

	return <nav className="sidebar" id="sidebar" aria-label="All pages">
		{own.length > 0 && <Group>{own.map(x => <PageLink key={x.href} page={x}/>)}</Group>}
		{[...folders].filter(([name]) => name).map(([name, pages]) => <Folder key={name} name={name} pages={pages}/>)}
		{doc.modules.length > 0 && <Group title="API">
			{doc.modules.map(x => <Module key={x.id} module={x} is_open={page.href === x.href || doc.modules.length === 1}/>)}
			{doc.modules.some(x => x.entries.length > 0) && <li><a href={url("api/index.html")} aria-current={page.href === "api/index.html" ? "page" : undefined}>Index</a></li>}
		</Group>}
		{last.length > 0 && <Group title="More">{last.map(x => <PageLink key={x.href} page={x}/>)}</Group>}
		{(doc.repository || options.links) && <section className="links">
			{Object.entries(options.links ?? {}).map(([title, href]) => <a key={title} href={url(href)}>{title}</a>)}
			{doc.repository && <a href={doc.repository.url} rel="noopener">Repository<Icon name="outside"/></a>}
		</section>}
	</nav>;

	function Module({ module, is_open }) {
		const link = <a href={url(module.href)} aria-current={page.href === module.href ? "page" : undefined}>{module.name}</a>;
		if (!module.entries.length || is_large && !is_open) return <li>{link}</li>;
		return <li><details open={is_open}>
			<summary>{link}<span className="count">{module.entries.length}</span></summary>
			<ul>{module.entries.map(x => <li key={x.id}><a href={url(x.href)} className="entry-link"><Flower kind={x.kind}/>{x.name}</a></li>)}</ul>
		</details></li>;
	}
}

const titleOf = folder => { const x = folder.split("/").at(-1).replace(/[-_]+/g, " "); return x[0].toUpperCase() + x.slice(1); };

function Folder({ name, pages }) {
	const { page, url } = useSite();
	const index = pages.find(x => /(?:^|\/)index\.html$/.test(x.href)); // the title of the folder leads to it
	return <Group title={index ? <a href={url(index.href)} aria-current={page.href === index.href ? "page" : undefined}>{index.label}</a> : titleOf(name)}>
		{pages.filter(x => x !== index).map(x => <PageLink key={x.href} page={x}/>)}
	</Group>;
}

const Group = ({ title, children }) => <section>{title && <h2>{title}</h2>}<ul>{children}</ul></section>;

function PageLink({ page: x }) {
	const { page, url } = useSite();
	const is_current = page.href === x.href, sections = is_current ? page.headings.filter(y => y.level === 2) : [];
	return <li>
		<a href={url(x.href)} aria-current={is_current ? "page" : undefined}>{x.label}</a>
		{sections.length > 1 && <ul className="sections">{sections.map(y => <li key={y.id}><a href={`#${y.id}`}>{y.text}</a></li>)}</ul>}
	</li>;
}
