import Lilact from "lilact";
import { Icon } from "./icons.jsx";

const { useLayoutEffect, useRef, useState } = Lilact;

/** A list to choose from. The keys come from the text, or from the list itself if it has the focus. */
export function Menu({ items, chosen, onChoose, onPick, at, label, onClose, id, is_focused = false }) {
	const ref = useRef(null);
	const [place, setPlace] = useState(), [is_above, setAbove] = useState(false);

	useLayoutEffect(() => {
		const element = ref.current, box = element.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 };
		const { offsetWidth: width, offsetHeight: height } = element, view = globalThis.visualViewport?.height ?? innerHeight;
		const is_above = at.bottom + height + 12 > view && at.top > height + 12;
		setAbove(is_above);
		setPlace({ left: Math.max(8, Math.min(at.left, document.documentElement.clientWidth - width - 8)) - box.left, top: (is_above ? at.top - height - 6 : at.bottom + 6) - box.top });
	}, [items.length, at.left, at.top]);
	useLayoutEffect(() => { // only the list is moved, and not the page
		const list = ref.current, item = list.children[chosen];
		if (item) list.scrollTop = Math.max(item.offsetTop + item.offsetHeight + 6 - list.clientHeight, Math.min(list.scrollTop, item.offsetTop - 6));
	}, [chosen]);
	useLayoutEffect(() => {
		if (is_focused) ref.current.focus({ preventScroll: true });
		const close = event => { if (!event.composedPath().includes(ref.current)) onClose(); };
		addEventListener("pointerdown", close, true);
		return () => removeEventListener("pointerdown", close, true);
	}, []);

	return <div ref={ref} id={id} className={`menu${is_above ? " is-above" : ""}`} role="listbox" aria-label={label} tabIndex="-1" style={place ?? { visibility: "hidden" }} onKeyDown={is_focused ? event => pressInMenu(event, { items, chosen, onChoose, onPick, onClose }) : undefined}>
		{items.map((x, i) => <button key={x.id} id={id && `${id}-${i}`} type="button" role="option" aria-selected={i === chosen} tabIndex="-1" className={x.is_first && i ? "is-first" : undefined}
			onPointerMove={() => i !== chosen && onChoose(i)} onPointerDown={event => event.preventDefault()} onMouseDown={event => event.preventDefault()} onClick={() => onPick(x)}>
			{x.html ? <span className="shape" dangerouslySetInnerHTML={{ __html: x.html }}/> : x.icon && <Icon name={x.icon}/>}<span>{x.title}</span>{x.hint && <kbd>{x.hint}</kbd>}
		</button>)}
	</div>;
}

/** @returns {boolean} Whether the key was for the list. */
export function pressInMenu(event, { items, chosen, onChoose, onPick, onClose }) {
	const { key } = event;
	if (key === "ArrowDown" || key === "ArrowUp") onChoose((chosen + (key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
	else if ((key === "Enter" || key === "Tab") && items[chosen]) onPick(items[chosen]);
	else if (key === "Escape") onClose();
	else return false;
	event.preventDefault();
	event.stopPropagation();
	return true;
}
