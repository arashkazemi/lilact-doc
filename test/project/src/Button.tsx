/*
	petal-ui
	Copyright (c) 2026 Somebody. MIT License
*/

/**
 * Buttons start an action. Use a link for going to another page.
 *
 * ## When to use which tone
 *
 * - `plain` for most of them
 * - `lilac` for the one that matters most
 */

import type { ReactNode } from "react";
import { pad } from "./internal";

interface Base {
	/** Another class for the element. */
	className?: string;
}

/** What a {@link Button} takes. */
export interface ButtonProps extends Base {
	/** What is in it. */
	children: ReactNode;
	/** How it looks. Only one button of a page should be `lilac`. */
	tone?: "plain" | "lilac";
	/** Called by a click, and by the keys that press a button. */
	onPress?(event: MouseEvent): void;
	/** @deprecated Use `tone`. */
	color?: string;
}

/**
 * A button that is easy to press.
 *
 * @example
 * <Button tone="lilac" onPress={save}>Save</Button>
 */
export function Button({ children, tone = "plain", onPress, className }: ButtonProps) {
	return <button className={className} style={{ padding: `${pad(2)}px ${pad(4)}px`, border: "1px solid #c4b0f0", borderRadius: 99, font: "inherit", background: tone === "lilac" ? "#c4b0f0" : "none", color: tone === "lilac" ? "#150f1e" : "inherit" }} onClick={onPress}>{children}</button>;
}
