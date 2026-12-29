import { highlight, useSite } from "lilact-doc";
import { Icon } from "./Icon.jsx";

/** A code with its colors. The names that are documented are links. */
export function Highlighted({ code, language, own }) {
	const { doc, url } = useSite();
	return highlight(code, language).map(({ text, kind }, i) => {
		const found = (kind === "type" || kind === "tag" || kind === "call") && text !== own && /^[A-Z]|^use[A-Z]|[a-z][A-Z]/.test(text) ? doc.find(text) : undefined;
		if (found?.href) return <a key={i} className={kind} href={url(found.href)}>{text}</a>;
		return kind ? <span key={i} className={kind}>{text}</span> : text;
	});
}

export default function Code({ code, language = "", title }) {
	return <figure className="code">
		{title && <figcaption>{title}</figcaption>}
		<pre tabIndex="0"><code><Highlighted code={code.replace(/\n$/, "")} language={language}/></code></pre>
		<button type="button" className="copy" data-copy aria-label="Copy the code"><Icon name="copy"/></button>
	</figure>;
}
