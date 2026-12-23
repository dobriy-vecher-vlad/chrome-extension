// id совпадает с id набора правил в manifest.json
export const SERVERS = [
	{ id: "lh3", host: "lh3.googleusercontent.com" },
	{ id: "yt3", host: "yt3.ggpht.com" },
	{ id: "yt3-google", host: "yt3.googleusercontent.com" },
	{ id: "yt4", host: "yt4.ggpht.com" },
];

const DEFAULTS = { enabled: true, server: "yt4" };

export function getIcons(enabled) {
	const name = enabled ? "icon" : "icon-off";

	return { 16: `/${name}.png`, 48: `/${name}-48.png` };
}

export async function loadSettings() {
	const settings = await chrome.storage.local.get(DEFAULTS);

	if (!SERVERS.some(({ id }) => id === settings.server))
		settings.server = DEFAULTS.server;

	return settings;
}
