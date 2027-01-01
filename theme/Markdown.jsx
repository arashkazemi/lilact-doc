import { Raw, parseInline, plainText, uniqueSlug, useSite } from "lilact-doc";
import Code from "./Code.jsx";
import Example from "./Example.jsx";

const NOTES = { note: "Note", tip: "Tip", important: "Important", warning: "Warning", caution: "Caution" };

/** Draws a text that is parsed by doc.parse. `shift` makes its headings smaller, for the ones that are inside others. */
export default function Markdown({ document, shift = 0, skipTitle = false }) {
	const site = useSite();
	const blocks = skipTitle && document.blocks[0]?.t === "heading" && document.blocks[0].level === 1 ? document.blocks.slice(1) : document.blocks;
	const notes = [];
	return <>
		<Blocks blocks={blocks} document={document} shift={shift} notes={notes}/>
		<Notes document={document} notes={notes} site={site}/>
	</>;
}

function Blocks({ blocks, ...props }) {
	return blocks.map((x, i) => <Block key={i} block={x} {...props}/>);
}

function Block({ block: x, is_tight, ...props }) {
	const { document, shift } = props;
	const { page, drawMath } = useSite();
	const text = value => <Inline text={value} {...props}/>;

	switch (x.t) {
	case "paragraph": return is_tight ? text(x.text) : <p dir="auto">{text(x.text)}</p>;
	case "heading": {
		const Tag = `h${Math.min(6, x.level + shift)}`;
		const id = x.id = uniqueSlug(plainText(parseInline(x.text, document)), page.slugs);
		page.headings.push({ id, level: x.level + shift, text: plainText(parseInline(x.text, document)) });
		return <Tag id={id} dir="auto"><a className="anchor" href={`#${id}`} aria-label="Link to this section">#</a>{text(x.text)}</Tag>;
	}
	case "code": {
		const [language = "", ...options] = x.info.replace(/title="[^"]*"/, "").split(/[\s,{]+/);
		const title = x.info.match(/title="([^"]*)"/)?.[1];
		if (options.includes("live") && page.options.live !== false) return <Example code={x.text} language={language} title={title} options={options.filter(y => y !== "live").join(" ")}/>;
		return <Code code={x.text} language={language} title={title}/>;
	}
	case "math": page.has_math = true; return <div className="formula" dangerouslySetInnerHTML={{ __html: drawMath(x.text, true) }}/>;
	case "quote": return <blockquote><Blocks blocks={x.blocks} {...props}/></blockquote>;
	case "note": return <aside className={`note ${x.kind}`}><strong>{NOTES[x.kind]}</strong><Blocks blocks={x.blocks} {...props}/></aside>;
	case "rule": return <hr/>;
	case "html": return <Raw html={x.text} from={document.path}/>;
	case "table": return <div className="table" tabIndex="0"><table>
		<thead><tr>{x.head.map((y, i) => <th key={i} style={{ textAlign: x.align[i] }}>{text(y)}</th>)}</tr></thead>
		<tbody>{x.rows.map((row, i) => <tr key={i}>{row.map((y, j) => <td key={j} style={{ textAlign: x.align[j] }}>{text(y)}</td>)}</tr>)}</tbody>
	</table></div>;
	case "list": {
		const Tag = x.start === undefined ? "ul" : "ol";
		return <Tag start={x.start !== undefined && x.start !== 1 ? x.start : undefined}>{x.items.map((y, i) => <li key={i} dir="auto" className={y.is_checked !== undefined ? "task" : undefined}>
			{y.is_checked !== undefined && <input type="checkbox" checked={y.is_checked} disabled/>}
			<Blocks blocks={y.blocks} is_tight={!x.is_loose} {...props}/>
		</li>)}</Tag>;
	}
	}
}

/** A line of a Markdown text, with its links. */
export function Inline({ text, document, nodes = parseInline(text, document), notes, in_link = false }) {
	const { doc, page, url, asset, drawMath } = useSite();
	return nodes.map((x, i) => {
		const children = x.children && <Inline nodes={x.children} document={document} notes={notes} in_link={in_link || x.t === "link"}/>;
		switch (x.t) {
		case "text": return x.text;
		case "break": return <br key={i}/>;
		case "emphasis": return <em key={i}>{children}</em>;
		case "strong": return <strong key={i}>{children}</strong>;
		case "deleted": return <del key={i}>{children}</del>;
		case "html": return <Raw key={i} html={x.text} from={document.path}/>;
		case "math": page.has_math = true; return <span key={i} dangerouslySetInnerHTML={{ __html: drawMath(x.text, x.is_block) }}/>;
		case "code": {
			const name = x.text.replace(/\(\)$/, "");
			const found = !in_link && name.toLowerCase() !== doc.name.toLowerCase() && /^[\w$.]{3,}$/.test(name) && (/[a-z][A-Z]|^[A-Z][a-z]/.test(name) || name !== x.text) && doc.names.get(name);
			return found && found.href && found.href !== page.entry_href ? <a key={i} href={url(found.href)}><code>{x.text}</code></a> : <code key={i}>{x.text}</code>;
		}
		case "image": return <img key={i} src={asset(x.src, document.path)} alt={x.alt} title={x.title} loading="lazy"/>;
		case "footnote": {
			let index = notes?.indexOf(x.name) ?? -1;
			if (index < 0 && notes) index = notes.push(x.name) - 1;
			return <sup key={i}><a href={`#note-${index + 1}`} id={`note-of-${index + 1}`}>{index + 1}</a></sup>;
		}
		case "link": {
			const { href, is_external } = doc.linkFor(x.href, document.path);
			if (!href) return <span key={i}>{children}</span>;
			return is_external ? <a key={i} href={href} title={x.title} rel="noopener">{children}</a> : <a key={i} href={href.startsWith("#") ? href : url(href)} title={x.title}>{children}</a>;
		}
		}
	});
}

function Notes({ document, notes }) {
	if (!document.notes.size || !notes.length) return null;
	return <section className="footnotes"><ol>{notes.map((name, i) => <li key={name} id={`note-${i + 1}`}>
		<Blocks blocks={document.notes.get(name).blocks} document={document} shift={0} is_tight={document.notes.get(name).blocks.length === 1}/> <a href={`#note-of-${i + 1}`} aria-label="Back to the text">↩</a>
	</li>)}</ol></section>;
}
