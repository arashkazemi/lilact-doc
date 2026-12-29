import { useSite } from "lilact-doc";
import Contents from "./Contents.jsx";
import Header from "./Header.jsx";
import { Flowers } from "./Icon.jsx";
import Sidebar from "./Sidebar.jsx";

/** The whole page, around the text. The text is drawn before, so its headings are known. */
export default function Page({ children, headings, previous, next, editLink }) {
	const { url } = useSite();
	return <>
		<a className="skip" href="#content">To the text</a>
		<Flowers/>
		<Header/>
		<div className="columns">
			<Sidebar/>
			<main id="content">
				<article className="text">{children}</article>
				<footer className="ends">
					{previous && <a href={url(previous.href)} rel="prev"><small>Previous</small>{previous.label}</a>}
					{next && <a href={url(next.href)} rel="next" className="next"><small>Next</small>{next.label}</a>}
				</footer>
				{editLink && <p className="edit"><a href={editLink} rel="noopener">Edit this page</a></p>}
			</main>
			<Contents headings={headings}/>
		</div>
	</>;
}
