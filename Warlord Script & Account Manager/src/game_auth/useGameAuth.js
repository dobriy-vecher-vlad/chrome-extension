import { useCallback, useEffect, useState } from 'react';
import { GAME_AUTH_IGNORED_KEY, GAME_AUTH_KEY, GAME_AUTH_LIVE_KEY } from '../shared/lib/storageKeys.js';

// Сервер игры в открытой вкладке по списку открытых вкладок { номер вкладки: сервер }
async function liveServerOf(live) {
	try {
		const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
		return (tab && live && live[tab.id]) || null;
	} catch {
		return null;
	}
}

// Данные входа из хранилища (их туда кладёт background.js) и сервер игры в открытой вкладке. Пока попап открыт, список
// обновляется сам: игра могла прислать новые данные. Пока читается хранилище, accounts === null: и данные, и открытая вкладка
// приходят вместе, иначе список перерисовывался бы второй раз, когда выяснится, какой аккаунт открыт.
export function useGameAuth() {
	const [state, setState] = useState({ accounts: null, liveServer: null });

	useEffect(() => {
		let active = true;
		const patch = (next) => active && setState((prev) => ({ ...prev, ...next }));
		Promise.all([
			chrome.storage.local.get(GAME_AUTH_KEY).then((stored) => stored[GAME_AUTH_KEY] || {}, () => ({})),
			chrome.storage.session.get(GAME_AUTH_LIVE_KEY).then((stored) => liveServerOf(stored[GAME_AUTH_LIVE_KEY]), () => null),
		]).then(([accounts, liveServer]) => patch({ accounts, liveServer }));
		const listener = (changes, area) => {
			if (area === 'local' && changes[GAME_AUTH_KEY]) patch({ accounts: changes[GAME_AUTH_KEY].newValue || {} });
			if (area === 'session' && changes[GAME_AUTH_LIVE_KEY]) liveServerOf(changes[GAME_AUTH_LIVE_KEY].newValue).then((liveServer) => patch({ liveServer }));
		};
		chrome.storage.onChanged.addListener(listener);
		return () => {
			active = false;
			chrome.storage.onChanged.removeListener(listener);
		};
	}, []);

	// Удалённый аккаунт не должен вернуться со следующим запросом открытой игры: background не записывает те же данные снова
	// (ключ gameAuthIgnored в chrome.storage.session), пока в игре не войдут под другими
	const remove = useCallback(async (server) => {
		const stored = (await chrome.storage.local.get(GAME_AUTH_KEY))[GAME_AUTH_KEY] || {};
		const record = stored[server];
		if (record) {
			const ignored = (await chrome.storage.session.get(GAME_AUTH_IGNORED_KEY))[GAME_AUTH_IGNORED_KEY] || {};
			await chrome.storage.session.set({ [GAME_AUTH_IGNORED_KEY]: { ...ignored, [server]: `${record.login}|${record.password}` } });
		}
		delete stored[server];
		await chrome.storage.local.set({ [GAME_AUTH_KEY]: stored });
	}, []);

	return { accounts: state.accounts, liveServer: state.liveServer, remove };
}
