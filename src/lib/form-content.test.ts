import { describe, expect, it } from 'vitest';
import { contentOf } from './form-content.ts';

const form = (...fields: [string, string | File][]) => {
	const data = new FormData();
	for (const [name, value] of fields) data.append(name, value);
	return data;
};
const file = (content: string, name: string) => new File([content], name);

describe('what a form holds', () => {
	it('is the same as long as nothing was changed', () => {
		const opened = contentOf(form(['supplier', 'KPN'], ['receipt', file('', '')]));
		expect(contentOf(form(['supplier', 'KPN'], ['receipt', file('', '')]))).toBe(opened);
		expect(contentOf(form(['supplier', 'KP'], ['receipt', file('', '')]))).not.toBe(opened);
	});

	it('differs when a photo was picked', () => {
		const opened = contentOf(form(['receipt', file('', '')]));
		expect(contentOf(form(['receipt', file('photo', 'bon.jpg')]))).not.toBe(opened);
	});

	it('differs when a line was added, taken away or moved', () => {
		const opened = contentOf(form(['description', 'Logo'], ['description', 'Overleg']));
		expect(contentOf(form(['description', 'Logo']))).not.toBe(opened);
		expect(contentOf(form(['description', 'Overleg'], ['description', 'Logo']))).not.toBe(opened);
	});
});
