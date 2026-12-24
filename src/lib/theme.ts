/** How Stuiver looks on this device: as the device is set, or always light or dark. */
export const THEMES = ['auto', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_COOKIE = 'stuiver_theme';

export const readTheme = (value: string | null | undefined): Theme =>
	THEMES.find((theme) => theme === value) ?? 'auto';

/** The colour of the bars of the browser: that of the page, in light and in dark. */
export function themeColors(theme: Theme): { light: string; dark: string } {
	const light = '#f1f5f4';
	const dark = '#12181a';
	return { light: theme === 'dark' ? dark : light, dark: theme === 'light' ? light : dark };
}
