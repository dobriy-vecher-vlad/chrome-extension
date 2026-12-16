import { useEffect, useState } from 'react';
import { send } from '../lib/messaging.js';
import { IMAGE_CACHE_PREFIX } from '../lib/storageKeys.js';

// Картинка из VK API (аватар сообщества, иконка приложения) для ссылок внизу панели.
// Сохранённую показываем сразу, а свежую берём из API: с токеном (панель аккаунтов) или через API самой страницы ВК.
// type — тип запроса к background ('vk-group' | 'vk-app'), id — screen_name группы или номер приложения.
// Уже полученные картинки держим и в памяти: меню настроек создаётся заново при каждом возврате из вложенного раздела,
// и без этого аватар сначала пропадал и появлялся снова после чтения из хранилища.
const memory = new Map();
const failedAt = new Map(); // ключ и способ (с токеном или без) -> когда запрос не удался: 10 минут его не повторяем
const FAILED_PAUSE = 10 * 60 * 1000;
const refreshed = new Set(); // ключи, которые уже обновили из API за эту загрузку страницы: повторно не запрашиваем

export function useVkImage(type, id, token) {
	// отдельный ключ хранилища на каждую картинку: общий объект затирали бы друг у друга параллельные хуки
	const cacheKey = `${IMAGE_CACHE_PREFIX}${type}:${id}`;
	const [image, setImageState] = useState(() => memory.get(cacheKey) || '');
	const setImage = (value) => {
		memory.set(cacheKey, value);
		setImageState(value);
	};

	useEffect(() => {
		if (memory.has(cacheKey)) return undefined;
		let cancelled = false;
		(async () => {
			try {
				const stored = await chrome.storage.local.get(cacheKey);
				const cached = stored?.[cacheKey];
				if (!cancelled && cached) setImage(cached);
			} catch { /* расширение перезагружено */ }
		})();
		return () => { cancelled = true; };
	}, [cacheKey]);

	useEffect(() => {
		// без токена background спросит API самой страницы ВК (см. pageApi в public/background.js)
		const failKey = `${cacheKey}:${token ? 'token' : 'page'}`;
		if (refreshed.has(cacheKey) || Date.now() - (failedAt.get(failKey) || 0) < FAILED_PAUSE) return undefined;
		let cancelled = false;
		send({ type, id, token }).then(async (result) => {
			if (!result.ok || !result.image) failedAt.set(failKey, Date.now());
			if (cancelled || !result.ok || !result.image) return;
			refreshed.add(cacheKey);
			setImage(result.image);
			try {
				await chrome.storage.local.set({ [cacheKey]: result.image });
			} catch { /* расширение перезагружено */ }
		});
		return () => { cancelled = true; };
	}, [type, id, token, cacheKey]);

	return image;
}
