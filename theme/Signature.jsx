import { useSite } from "lilact-doc";
import { Highlighted } from "./Code.jsx";

/** How a function is called, or a component is written. A long one has a line for each parameter. */
export default function Signature({ name, signature, kind, isStatic, owner }) {
	if (kind === "component") {
		const { members } = signature.params[0] ?? { members: [] };
		const required = members.filter(x => !x.optional && x.name !== "children" && x.type);
		const has_children = members.some(x => x.name === "children");
		const props = required.map(x => ` ${x.name}={…}`).join("");
		return <pre className="signature"><code><Highlighted language="jsx" own={name} code={`<${name}${props.length > 60 ? required.map(x => `\n  ${x.name}={…}`).join("") + "\n" : props}${has_children ? `>…</${name}>` : "/>"}`}/></code></pre>;
	}

	const texts = signature.params.map(x => `${x.rest ? "..." : ""}${x.name}${x.optional && !x.rest ? "?" : ""}${x.type ? `: ${x.type}` : ""}`);
	const types = signature.type_params?.length ? `<${signature.type_params.join(", ")}>` : "";
	const start = `${signature.is_new ? "new " : ""}${owner && isStatic ? `${owner}.` : ""}${name}${types}(`;
	const end = `)${signature.returns ? `: ${signature.returns}` : ""}`;
	const is_long = (start + texts.join(", ") + end).length > 76 && texts.length > 0;
	return <pre className="signature"><code><Highlighted language="ts" own={name} code={is_long ? `${start}\n${texts.map(x => `  ${x},\n`).join("")}${end}` : start + texts.join(", ") + end}/></code></pre>;
}
