/*
  Handing a file to the share sheet of a phone (Web Share API). The browser passes it to the
  app that is picked there; Stuiver itself sends nothing anywhere.
*/

type Sharer = Partial<Pick<Navigator, 'share' | 'canShare'>>;

/**
 * Whether to offer sharing: on a touch screen, in a browser that can share a PDF. Browsers
 * only offer this over HTTPS (or on localhost).
 */
export function offersSharing(browser: Sharer, touch: boolean): boolean {
	if (!touch || !browser.share || !browser.canShare) return false;
	return browser.canShare({ files: [new File([], 'a.pdf', { type: 'application/pdf' })] });
}

/** The full file name out of a Content-Disposition header. */
export function fileNameOf(disposition: string | null): string | null {
	const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition ?? '')?.[1];
	return encoded ? decodeURIComponent(encoded) : null;
}
