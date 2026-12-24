import { crc32, deflateSync } from 'node:zlib';

/* Made-up pictures for the tests. */

const chunk = (name: string, body: Buffer) => {
	const out = Buffer.alloc(body.length + 12);
	out.writeUInt32BE(body.length, 0);
	out.write(name, 4, 'latin1');
	body.copy(out, 8);
	out.writeUInt32BE(crc32(out.subarray(4, body.length + 8)), body.length + 8);
	return out;
};

/** A PNG of one green colour, see-through outside an ellipse. */
export function png(
	width: number,
	height: number,
	options: { interlace?: number; unpacked?: number } = {}
): Buffer {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	// 8 bits, colour with alpha.
	header.set([8, 6, 0, 0, options.interlace ?? 0], 8);
	const row = 1 + width * 4;
	const pixels = Buffer.alloc(options.unpacked ?? row * height);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const inside = ((2 * x) / width - 1) ** 2 + ((2 * y) / height - 1) ** 2 <= 1;
			pixels.set([7, 128, 91, inside ? 255 : 0], y * row + 1 + x * 4);
		}
	}
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk('IHDR', header),
		chunk('IDAT', deflateSync(pixels)),
		chunk('IEND', Buffer.alloc(0))
	]);
}
