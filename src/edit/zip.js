/*
	Makes a ZIP file, without pressing it: the texts of a documentation are small.
*/

const TABLE = Uint32Array.from({ length: 256 }, (_, x) => { for (let i = 0; i < 8; i++) x = x & 1 ? x >>> 1 ^ 0xedb88320 : x >>> 1; return x; });
const sumOf = bytes => { let sum = -1; for (const x of bytes) sum = TABLE[(sum ^ x) & 255] ^ sum >>> 8; return ~sum >>> 0; };

/** @param {Map<string, string | Uint8Array>} files */
export function makeZip(files, date = new Date) {
	const parts = [], index = [];
	const time = date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1, day = Math.max(0, date.getFullYear() - 1980) << 9 | date.getMonth() + 1 << 5 | date.getDate();
	const block = (...fields) => { const bytes = new Uint8Array(fields.reduce((sum, [size]) => sum + size, 0)), view = new DataView(bytes.buffer); let at = 0; for (const [size, x] of fields) { size === 4 ? view.setUint32(at, x, true) : view.setUint16(at, x, true); at += size; } return bytes; };
	let offset = 0;
	for (const [path, content] of files) {
		const name = new TextEncoder().encode(path), bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
		const facts = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, day], [4, sumOf(bytes)], [4, bytes.length], [4, bytes.length], [2, name.length], [2, 0]];
		parts.push(block([4, 0x04034b50], ...facts), name, bytes);
		index.push(block([4, 0x02014b50], [2, 20], ...facts, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]), name);
		offset += 30 + name.length + bytes.length;
	}
	const size = index.reduce((sum, x) => sum + x.length, 0);
	return new Blob([...parts, ...index, block([4, 0x06054b50], [2, 0], [2, 0], [2, files.size], [2, files.size], [4, size], [4, offset], [2, 0])], { type: "application/zip" });
}
