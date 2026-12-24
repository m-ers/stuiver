import { redirect } from '@sveltejs/kit';
import { readTheme, THEME_COOKIE } from '#lib/theme.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ cookies }) => ({
	theme: readTheme(cookies.get(THEME_COOKIE))
});

export const actions: Actions = {
	default: async ({ request, cookies, url }) => {
		const theme = readTheme(String((await request.formData()).get('theme')));
		// Kept on this device only, for as long as a browser allows.
		cookies.set(THEME_COOKIE, theme, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: url.protocol === 'https:',
			maxAge: 400 * 24 * 60 * 60
		});
		redirect(303, '/settings/appearance');
	}
};
