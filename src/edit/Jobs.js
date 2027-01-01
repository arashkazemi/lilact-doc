/* Draws the site in a worker. What doesn't come to an end is stopped. */

export class Jobs {
	constructor(app) { this.app = app; }

	/* One drawing after the other. One that waits takes the newer texts, if they are for the same thing. */
	#list = [];
	draw(pack, name = "") {
		return new Promise(resolve => {
			const waiting = this.#list.find((x, i) => i > 0 && x.name === name);
			if (waiting) { waiting.pack = pack; waiting.listeners.push(resolve); return; }
			this.#list.push({ name, pack, listeners: [resolve] });
			if (this.#list.length === 1) this.#send();
		});
	}
	#send() {
		const [job] = this.#list;
		if (!job) return;
		const finish = data => { clearTimeout(timeout); this.#list.shift(); for (const x of job.listeners) x(data); this.#send(); };
		const fail = error => { this.worker.terminate(); this.worker = undefined; finish({ error }); };
		const timeout = setTimeout(fail, 12000, "It doesn't come to an end.");
		this.worker ??= new Worker(new URL("assets/editor-worker.js", this.app.root), { type: "module" });
		this.worker.onmessage = ({ data }) => finish(data);
		this.worker.onerror = () => fail("The pages can't be drawn in this browser now.");
		this.worker.postMessage({ pack: job.pack });
	}
}
