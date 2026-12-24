/*
  Whatever is chosen as a logo is drawn anew in the browser and sent as a PNG: no larger than
  an invoice needs, turned the right way, and without anything else that was in the file.
  An SVG is drawn the same way. Shown as an image it can run no script and fetch nothing, and
  the server only ever sees the drawing.
*/

const WIDTH = 1200;
const HEIGHT = 400;
const MAX_CHOSEN_BYTES = 10 * 1024 * 1024;

/** CSS pixels per unit, for the sizes an SVG can give itself. */
const UNITS: Record<string, number> = {
	'': 1,
	px: 1,
	pt: 96 / 72,
	pc: 16,
	mm: 96 / 25.4,
	cm: 96 / 2.54,
	in: 96
};

const length = (value: string | null) => {
	const [, number, unit = ''] = /^\s*([\d.]+(?:e\d+)?)\s*([a-z]*)\s*$/i.exec(value ?? '') ?? [];
	const size = Number(number) * (UNITS[unit.toLowerCase()] ?? 0);
	return Number.isFinite(size) && size > 0 ? size : null;
};

/** How large to draw something of this size: the largest that fits, not larger than it is. */
const fit = (width: number, height: number, enlarge: boolean) => {
	const scale = Math.min(WIDTH / width, HEIGHT / height, enlarge ? Infinity : 1);
	return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))] as const;
};

/** An SVG given the size to be drawn at; without that it has no size of its own to draw. */
async function sizedSvg(file: File): Promise<Blob> {
	const document = new DOMParser().parseFromString(await file.text(), 'image/svg+xml');
	const svg = document.documentElement;
	if (svg.localName !== 'svg' || document.querySelector('parsererror')) throw new Error('no svg');
	const box = (svg.getAttribute('viewBox') ?? '')
		.trim()
		.split(/[\s,]+/)
		.map(Number);
	const boxed = box.length === 4 && box[2]! > 0 && box[3]! > 0;
	let width = length(svg.getAttribute('width'));
	let height = length(svg.getAttribute('height'));
	if (boxed) {
		const ratio = box[2]! / box[3]!;
		width ??= height ? height * ratio : box[2]!;
		height ??= width / ratio;
	}
	if (!width || !height) throw new Error('no size');
	if (!boxed) svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
	const [w, h] = fit(width, height, true);
	svg.setAttribute('width', String(w));
	svg.setAttribute('height', String(h));
	return new Blob([new XMLSerializer().serializeToString(document)], { type: 'image/svg+xml' });
}

const isSvg = (file: File) => file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);

/** The chosen file as a PNG to send. Throws when it cannot be read. */
export async function drawLogo(file: File, maxBytes: number): Promise<File> {
	const svg = isSvg(file);
	if (!svg && !/^image\/(png|jpeg)$/.test(file.type)) throw new Error('wrong type');
	if (file.size > MAX_CHOSEN_BYTES) throw new Error('too large');
	const address = URL.createObjectURL(svg ? await sizedSvg(file) : file);
	try {
		const picture = new Image();
		picture.src = address;
		await picture.decode();
		let [width, height] = fit(picture.naturalWidth, picture.naturalHeight, false);
		for (;;) {
			const canvas = document.createElement('canvas');
			canvas.width = width;
			canvas.height = height;
			const context = canvas.getContext('2d')!;
			context.drawImage(picture, 0, 0, width, height);
			// Nothing to see, such as an SVG that only points to a file elsewhere.
			const pixels = context.getImageData(0, 0, width, height).data;
			let seen = false;
			for (let at = 3; at < pixels.length && !seen; at += 4) seen = pixels[at] !== 0;
			if (!seen) throw new Error('empty');
			const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
			if (!blob) throw new Error('no drawing');
			if (blob.size <= maxBytes) return new File([blob], 'logo.png', { type: 'image/png' });
			width = Math.max(1, Math.round(width * 0.7));
			height = Math.max(1, Math.round(height * 0.7));
		}
	} finally {
		URL.revokeObjectURL(address);
	}
}
