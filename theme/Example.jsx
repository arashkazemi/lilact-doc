import { useSite } from "lilact-doc";
import Code from "./Code.jsx";

/** A code that runs in the page, and can be changed there. live.js takes its place in the browser. */
export default function Example({ code, language = "jsx", title, options = "" }) {
	const { page } = useSite();
	page.is_live = true;
	return <div className="live" data-live data-language={language} data-options={options}>
		<Code code={code} language={language} title={title}/>
	</div>;
}
