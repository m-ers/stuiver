/*
  A photo from a phone is several megabytes, far more than a receipt needs to stay
  readable. Before it is sent it is made smaller in the browser: the long side at most
  2000 points, saved as JPEG. That keeps the administration, and every backup of it, small.
*/

const LONG_SIDE = 2000;
const QUALITY = 0.82;
/** Below this a photo is sent as it is. */
const SMALL_ENOUGH = 600 * 1024;

/**
 * The photo, made smaller. Gives the file itself when it is no photo, is small already,
 * or when the browser cannot do this.
 */
export async function shrinkPhoto(file: File): Promise<File> {
	if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size <= SMALL_ENOUGH) return file;
	try {
		// Turned the way the phone was held.
		const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
		const scale = Math.min(1, LONG_SIDE / Math.max(picture.width, picture.height));
		const canvas = document.createElement('canvas');
		canvas.width = Math.round(picture.width * scale);
		canvas.height = Math.round(picture.height * scale);
		const context = canvas.getContext('2d');
		if (!context) return file;
		// White under it: JPEG has no see-through parts.
		context.fillStyle = '#fff';
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.drawImage(picture, 0, 0, canvas.width, canvas.height);
		picture.close();
		const blob = await new Promise<Blob | null>((done) =>
			canvas.toBlob(done, 'image/jpeg', QUALITY)
		);
		if (!blob || blob.size >= file.size) return file;
		return new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' });
	} catch {
		return file;
	}
}
