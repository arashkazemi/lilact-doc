const PETAL = "M12 11.1L14.97 8.13A4.2 4.2 0 1 0 9.03 8.13Z";
const TURNS = [315, 45, 135, 225]; // from the top left one, in the direction of the clock

// Each kind has its own petals: "f" is filled, "h" is hatched, and the other ones only have their outline.
const FLOWERS = {
	component: "ffff", hook: "f...", function: "f.f.", class: "fff.", type: "hhhh", constant: ".h..",
	method: "f.f.", property: ".h..", module: "h.h.", page: "ff..", section: "ff..",
};

/** The flower of a kind of things. It is drawn once in each page, by Flowers, and is used everywhere. */
export const Flower = ({ kind = "component" }) => <svg className="flower" aria-hidden="true"><use href={`#${FLOWERS[kind] ? kind : "page"}-flower`}/></svg>;

export const Flowers = () => <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">{Object.entries(FLOWERS).map(([kind, petals]) => <symbol key={kind} id={`${kind}-flower`} viewBox="2 2 20 20">
	{[...petals].map((x, i) => <path key={i} d={PETAL} transform={`rotate(${TURNS[i]} 12 12)`} className={x === "f" ? "filled" : x === "h" ? "hatched" : undefined}/>)}
</symbol>)}</svg>;

const SHAPES = {
	search: <><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/></>,
	menu: <path d="M4 7h16M4 12h16M4 17h10"/>,
	close: <path d="M6 6l12 12M18 6L6 18"/>,
	theme: <><circle cx="12" cy="12" r="7.5"/><path d="M12 4.5v15a7.5 7.5 0 0 0 0-15z" fill="currentColor"/></>,
	code: <path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5"/>,
	copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 5.5v-1a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.500 4.500V13A1.500 1.500 0 0 0 6 14.500h0"/></>,
	outside: <path d="M8 5h11v11M19 5L6 18"/>,
	link: <path d="M9.500 14.500l5-5M8 11l-2.500 2.500a3.500 3.500 0 0 0 5 5L13 16M11 8l2.500-2.500a3.500 3.500 0 0 1 5 5L16 13"/>,
};

export const Icon = ({ name }) => <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{SHAPES[name]}</svg>;
