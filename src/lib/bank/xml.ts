import { StatementError } from './statement.ts';

/*
  A small reader of XML, enough for a bank statement and strict about what it takes. A
  document type is refused outright, so there are no entities to expand and nothing is
  ever fetched. Only the five entities of XML itself and numbered characters are known.
  It reads in one pass, and limits how deep and how large a document may be.
*/

export type XmlElement = {
	/** Without the namespace prefix. */
	name: string;
	attributes: Record<string, string>;
	children: XmlElement[];
	text: string;
};

const MAX_DEPTH = 40;
const MAX_ELEMENTS = 300_000;
/** A longer tag is no bank statement, and would take long to take apart. */
const MAX_TAG = 4000;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const broken = (why: string) => new StatementError('broken', why);

function decode(text: string): string {
	if (!text.includes('&')) return text;
	return text.replace(/&([^;&<]{0,10};)?/g, (_all, entity: string | undefined) => {
		if (!entity) throw broken('entity');
		const name = entity.slice(0, -1);
		if (Object.hasOwn(ENTITIES, name)) return ENTITIES[name]!;
		const number = /^#(?:x([0-9a-fA-F]{1,6})|(\d{1,7}))$/.exec(name);
		const code = number ? parseInt(number[1] ?? number[2]!, number[1] ? 16 : 10) : -1;
		if (code < 0 || code > 0x10ffff) throw broken('entity');
		return String.fromCodePoint(code);
	});
}

/** The index of the ">" that closes the tag that starts at `from`, past quoted values. */
function endOfTag(text: string, from: number): number {
	let quote = '';
	for (let at = from; at < text.length && at - from <= MAX_TAG; at++) {
		const sign = text[at]!;
		if (quote) {
			if (sign === quote) quote = '';
		} else if (sign === '"' || sign === "'") quote = sign;
		else if (sign === '>') return at;
		else if (sign === '<') break;
	}
	throw broken('tag');
}

const localName = (name: string) => name.slice(name.indexOf(':') + 1);

export function parseXml(text: string): XmlElement {
	const top: XmlElement = { name: '', attributes: {}, children: [], text: '' };
	const open: { element: XmlElement; tag: string }[] = [{ element: top, tag: '' }];
	let count = 0;
	let at = 0;
	const skipPast = (end: string) => {
		const found = text.indexOf(end, at);
		if (found < 0) throw broken('unfinished');
		const inside = text.slice(at, found);
		at = found + end.length;
		return inside;
	};
	while (at < text.length) {
		const current = open.at(-1)!.element;
		const next = text.indexOf('<', at);
		const plain = text.slice(at, next < 0 ? text.length : next);
		if (open.length > 1) current.text += decode(plain);
		else if (plain.replace(/\ufeff/g, '').trim() !== '') throw broken('text outside');
		if (next < 0) break;
		at = next;
		if (text.startsWith('<!--', at)) {
			at += 4;
			skipPast('-->');
		} else if (text.startsWith('<![CDATA[', at) && open.length > 1) {
			at += 9;
			current.text += skipPast(']]>');
		} else if (text.startsWith('<!', at)) {
			throw broken('document type');
		} else if (text.startsWith('<?', at)) {
			at += 2;
			skipPast('?>');
		} else if (text.startsWith('</', at)) {
			at += 2;
			const tag = skipPast('>').trim();
			if (open.length === 1 || open.pop()!.tag !== tag) throw broken('closing tag');
		} else {
			const end = endOfTag(text, at + 1);
			let inside = text.slice(at + 1, end);
			at = end + 1;
			const closed = inside.endsWith('/');
			if (closed) inside = inside.slice(0, -1);
			const tag = /^[^\s/="']+/.exec(inside)?.[0];
			if (!tag) throw broken('tag name');
			const attributes: Record<string, string> = Object.create(null);
			// A name is taken whole, with or without a value: trying again from within a
			// long one would take time with the square of its length.
			for (const [, key, double, single] of inside
				.slice(tag.length)
				.matchAll(/([^\s="']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g)) {
				const value = double ?? single;
				if (value !== undefined) attributes[localName(key!)] = decode(value);
			}
			if (++count > MAX_ELEMENTS) throw broken('too many elements');
			const element = { name: localName(tag), attributes, children: [], text: '' };
			current.children.push(element);
			if (!closed) {
				if (open.length > MAX_DEPTH) throw broken('too deep');
				open.push({ element, tag });
			}
		}
	}
	if (open.length !== 1 || top.children.length !== 1) throw broken('unfinished');
	return top.children[0]!;
}

/** All elements along a path of names: `all(entry, 'NtryDtls', 'TxDtls')`. */
export function all(from: XmlElement, ...path: string[]): XmlElement[] {
	let found = [from];
	for (const name of path) {
		found = found.flatMap((element) => element.children.filter((child) => child.name === name));
	}
	return found;
}

/** The text of the first element along a path, or ''. */
export const textAt = (from: XmlElement, ...path: string[]): string =>
	all(from, ...path)[0]?.text.trim() ?? '';
