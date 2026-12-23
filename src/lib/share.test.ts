import { describe, expect, it } from 'vitest';
import { fileNameOf, offersSharing } from './share.ts';

const share = async () => {};

describe('sharing a PDF', () => {
	it('is offered on a touch screen that can share a file', () => {
		expect(offersSharing({ share, canShare: () => true }, true)).toBe(true);
	});

	it('is not offered with a mouse, or where files cannot be shared', () => {
		expect(offersSharing({ share, canShare: () => true }, false)).toBe(false);
		expect(offersSharing({ share, canShare: () => false }, true)).toBe(false);
		// Plain HTTP, or an old browser: there is nothing to share with.
		expect(offersSharing({}, true)).toBe(false);
		expect(offersSharing({ share }, true)).toBe(false);
	});

	it('keeps the name the server gives the file', () => {
		const header = `inline; filename="Factuur 2026-0001.pdf"; filename*=UTF-8''Factuur%202026-0001.pdf`;
		expect(fileNameOf(header)).toBe('Factuur 2026-0001.pdf');
		expect(fileNameOf('inline')).toBeNull();
		expect(fileNameOf(null)).toBeNull();
	});
});
