import Lilact from "lilact";

const line = d => <path d={d}/>;

const SHAPES = {
	text: line("M5 7h14M5 12h14M5 17h9"),
	heading: line("M6 5v14M18 5v14M6 12h12"),
	list: line("M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01"),
	numbers: line("M10 7h10M10 12h10M10 17h10M4 5.5L5.5 5v4M4 15.5c0-1.5 2.5-1.5 2.5 0S4 17.5 4 18.5h2.5"),
	tasks: line("M11 7h9M11 17h9M3.5 7l1.7 1.7L8.5 5.5M3.5 17l1.7 1.7 3.3-3.2"),
	quote: line("M5 5v14M10 8h9M10 12h9M10 16h5"),
	note: line("M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 11v5M12 8h.01"),
	code: line("M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5"),
	live: line("M7 5l12 7-12 7z"),
	table: line("M4 5h16v14H4zM4 10h16M10 5v14"),
	formula: line("M17 6V5H6l6 7-6 7h11v-1"),
	picture: line("M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9h.01"),
	rule: line("M4 12h16"),
	footnote: line("M4 8h7M4 12h10M4 16h7M17 6l2-1v5"),
	tag: line("M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM16 8v5.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-4 7.5"),
	bold: line("M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"),
	italic: line("M10 5h8M6 19h8M14 5l-4 14"),
	strike: line("M4 12h16M16.5 8c0-2-2-3-4.5-3-3 0-4.5 1.5-4.5 3.5M7 16c0 2 2.5 3 5 3 3 0 5-1.2 5-3.5"),
	link: line("M9.5 14.5l5-5M8 11l-2.5 2.5a3.5 3.5 0 0 0 5 5L13 16M11 8l2.5-2.5a3.5 3.5 0 0 1 5 5L16 13"),
	plus: line("M12 5v14M5 12h14"),
	up: line("M12 19V5M6 11l6-6 6 6"),
	down: line("M12 5v14M6 13l6 6 6-6"),
	copy: line("M9 9h11v11H9zM5 15H4V4h11v1"),
	remove: line("M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"),
	undo: line("M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"),
	redo: line("M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"),
	done: line("M5 12.5l5 5L20 7"),
	turn: line("M4 8h13l-3-3M20 16H7l3 3"),
	align: line("M4 6h16M7 10h10M4 14h16M7 18h10"),
	pen: line("M4 20l1-4L16.5 4.5l3 3L8 19zM14 7l3 3"),
	page: line("M6 4h8l4 4v12H6zM14 4v4h4"),
	assistant: line("M5 5h14v11h-7l-4 4v-4H5zM9 9h6M9 12h4"),
	outside: line("M8 5h11v11M19 5L6 18"),
	box: line("M12 4l7.5 4v8L12 20l-7.5-4V8zM4.5 8l7.5 4 7.5-4M12 12v8"),
	window: line("M4 5h16v14H4zM4 9h16M7 7h.01M9.5 7h.01"),
	inspect: line("M11 19H5V5h14v6M13 13l8 3-3.5 1.5L16 21z"),
	back: line("M15 5l-7 7 7 7"),
	close: line("M6 6l12 12M18 6L6 18"),
};

export const Icon = ({ name }) => <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{SHAPES[name]}</svg>;

/** A button that doesn't take the focus from the text. */
export function Tool({ icon, label, keys, children, ...props }) {
	return <button type="button" aria-label={label} title={keys ? `${label} (${keys})` : label} onPointerDown={event => event.preventDefault()} onMouseDown={event => event.preventDefault()} {...props}>{icon && <Icon name={icon}/>}{children}</button>;
}
