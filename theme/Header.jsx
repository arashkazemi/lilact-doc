import { useSite } from "lilact-doc";
import { Icon } from "./Icon.jsx";

export default function Header() {
	const { doc, url, options } = useSite();
	return <header className="top">
		<div className="top-begin">
			<button type="button" className="round only-narrow" data-menu aria-label="All pages" aria-controls="sidebar" aria-expanded="false"><Icon name="menu"/></button>
			<a className="brand" href={url("index.html")}><img src={url("assets/icon.svg")} alt="" width="24" height="24"/><span>{doc.name}</span>{doc.version && <small>{doc.version}</small>}</a>
		</div>
		{options.search !== false && <button type="button" className="search-button" data-search><Icon name="search"/><span>Search</span><kbd>Ctrl K</kbd></button>}
		<div className="tools">
			{Object.entries(options.links ?? {}).map(([title, href]) => <a key={title} className="link" href={url(href)}>{title}</a>)}
			<button type="button" className="round" data-theme-switch aria-label="Change the colors"><Icon name="theme"/></button>
			{doc.repository && <a className="round" href={doc.repository.url} rel="noopener" aria-label="Repository"><Icon name="outside"/></a>}
		</div>
	</header>;
}
