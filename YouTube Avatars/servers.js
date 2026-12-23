// id совпадает с id набора правил в manifest.json
export const SERVERS = [
	{ id: "yt4", host: "yt4.ggpht.com" },
	{ id: "yt3-google", host: "yt3.googleusercontent.com" },
	{ id: "lh3", host: "lh3.googleusercontent.com" },
	{ id: "yt3", host: "yt3.ggpht.com" },
];

const DEFAULTS = { enabled: true, server: "yt4" };

export async function loadSettings() {
	const settings = await chrome.storage.local.get(DEFAULTS);

	if (!SERVERS.some(({ id }) => id === settings.server))
		settings.server = DEFAULTS.server;

	return settings;
}

export async function applySettings({ enabled, server }) {
	const active = enabled ? [server] : [];

	await chrome.declarativeNetRequest.updateEnabledRulesets({
		enableRulesetIds: active,
		disableRulesetIds: SERVERS.map(({ id }) => id).filter((id) => !active.includes(id)),
	});
}

export async function saveSettings(settings) {
	await applySettings(settings);
	await chrome.storage.local.set(settings);
}
