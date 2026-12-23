import { crc32 } from 'node:zlib';

/**
 * A ZIP file, written piece by piece: each file goes out as soon as it is there, so that a
 * year of receipts is not held in memory at once. The files are stored as they are,
 * without compression; photos and PDFs are compressed already.
 */

export type ZipEntry = { name: string; content: Buffer };

// Without the 64-bit extension a ZIP file holds this much. Far more than a year of a
// small business; better refused than written wrong.
const MAX_SIZE = 0xffffffff;
const MAX_ENTRIES = 0xffff;
const VERSION = 20;
/** The names are UTF-8. */
const FLAGS = 0x0800;

/** The date and time as MS-DOS wrote them, which is what ZIP files still do. */
function dosTime(at: Date): { time: number; date: number } {
	return {
		time: (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1),
		date: ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate()
	};
}

export async function* zipChunks(
	entries: Iterable<ZipEntry> | AsyncIterable<ZipEntry>,
	at: Date = new Date()
): AsyncGenerator<Buffer> {
	const { time, date } = dosTime(at);
	const directory: Buffer[] = [];
	let offset = 0;

	for await (const { name, content } of entries) {
		const fileName = Buffer.from(name, 'utf8');
		// What the header before the file and the entry in the list at the end have in common.
		const shared = Buffer.alloc(26);
		shared.writeUInt16LE(VERSION, 0);
		shared.writeUInt16LE(FLAGS, 2);
		shared.writeUInt16LE(0, 4); // stored
		shared.writeUInt16LE(time, 6);
		shared.writeUInt16LE(date, 8);
		shared.writeUInt32LE(crc32(content), 10);
		shared.writeUInt32LE(content.length, 14);
		shared.writeUInt32LE(content.length, 18);
		shared.writeUInt16LE(fileName.length, 22);

		const local = Buffer.alloc(4);
		local.writeUInt32LE(0x04034b50);
		const header = Buffer.concat([local, shared, fileName]);

		const central = Buffer.alloc(6);
		central.writeUInt32LE(0x02014b50, 0);
		central.writeUInt16LE(VERSION, 4);
		// No comment, disk 0 and no attributes, then where the file starts.
		const rest = Buffer.alloc(14);
		rest.writeUInt32LE(offset, 10);
		directory.push(Buffer.concat([central, shared, rest, fileName]));

		offset += header.length + content.length;
		if (offset > MAX_SIZE || directory.length > MAX_ENTRIES) {
			throw new RangeError('Too much for one ZIP file');
		}
		yield header;
		yield content;
	}

	const list = Buffer.concat(directory);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(directory.length, 8);
	end.writeUInt16LE(directory.length, 10);
	end.writeUInt32LE(list.length, 12);
	end.writeUInt32LE(offset, 16);
	yield list;
	yield end;
}
