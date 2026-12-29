import { useState } from "react";

/** How a counter can be changed. */
export type Counter = {
	/** The number now. */
	count: number;
	add(step?: number): void;
};

/**
 * Keeps a number.
 *
 * @param start - The first number.
 * @param options.max - It doesn't go above this.
 * @returns The number, and the function that changes it.
 */
export function useCounter(start = 0, { max = Infinity }: { max?: number } = {}): Counter {
	const [count, set] = useState(start);
	return { count, add: (step = 1) => set(x => Math.min(max, x + step)) };
}

/** Joins two of the same kind. */
export function join(a: string, b: string): string;
export function join(a: number, b: number): number;
export function join(a: any, b: any) { return a + b; }
