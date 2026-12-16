// Настройки TimeTrap Script: что показывает блок и в каком порядке состав клана.
import { SCRIPT_SETTINGS_KEY as KEY } from './storageKeys.js';

// версия расширения, показывается рядом с названием
export const VERSION = (() => {
	try {
		return chrome.runtime.getManifest().version;
	} catch {
		return ''; // расширение перезагружено, пока страница была открыта
	}
})();

export const DEFAULT_SETTINGS = {
	showVersion: true,
	// закрепление сообщества проекта в левом меню vk.ru (menu/pins.js)
	pinWiki: true,
	showBanners: true,
	showExtra: true,
	showClan: true,
	showClanUpgrades: true,
	showClanPersonnel: true,
	sortingClanPersonnel: 1, // 1 — ранг, 2 — урон, 3 — экипировка, 4 — первый вход
};

// Что показывает окно настроек: переключатели блоков и варианты выбора (значение — номер варианта, начиная с 1)
export const SETTINGS_FORM = {
	blocks: [
		{ id: 'showBanners', title: 'Баннеры и объявления', description: 'Блок с баннерами игрока и объявлениями' },
		{ id: 'showExtra', title: 'Прочие характеристики игрока', description: 'Блок с первым входом, питомцем и эпохой игрока' },
		{ id: 'showClan', title: 'Характеристики клана', description: 'Блок с информацией клана игрока' },
		{ id: 'showClanUpgrades', title: 'Улучшения клана', description: 'Блок с улучшениями клана игрока' },
		{ id: 'showClanPersonnel', title: 'Состав клана', description: 'Блок с составом клана игрока' },
	],
	sorting: {
		id: 'sortingClanPersonnel',
		options: [
			{ title: 'Ранг', description: 'От главы до рядового' },
			{ title: 'Урон', description: 'От большего к меньшему' },
			{ title: 'Экипировка', description: 'От большего к меньшему' },
			{ title: 'Первый вход', description: 'От недавнего к давнему' },
		],
	},
};

// Только известные поля нужного вида: испорченное значение не должно ломать блок
export function normalize(stored) {
	const source = stored && typeof stored === 'object' ? stored : {};
	const settings = {};
	for (const [key, fallback] of Object.entries(DEFAULT_SETTINGS)) {
		settings[key] = typeof fallback === 'boolean'
			? (typeof source[key] === 'boolean' ? source[key] : fallback)
			: (Number.isInteger(source[key]) && source[key] > 0 ? source[key] : fallback);
	}
	if (settings.sortingClanPersonnel > SETTINGS_FORM.sorting.options.length) settings.sortingClanPersonnel = DEFAULT_SETTINGS.sortingClanPersonnel;
	return settings;
}

// Старые версии (1.x) работали на vk.com и хранили настройки в его localStorage, на vk.ru их не видно: переносить нечего
export async function loadSettings() {
	try {
		return normalize((await chrome.storage.local.get(KEY))[KEY]);
	} catch {
		return { ...DEFAULT_SETTINGS };
	}
}

// Изменение части настроек поверх того, что лежит в хранилище сейчас, а не поверх копии вкладки: иначе две открытые вкладки
// затирали бы друг другу настройки. Возвращает записанное значение (или null, если записать не удалось).
// beforeWrite(значение) вызывается прямо перед записью: хук запоминает в нём свою запись, чтобы узнать её в событии хранилища.
export async function patchSettings(fields, beforeWrite) {
	try {
		const next = normalize({ ...normalize((await chrome.storage.local.get(KEY))[KEY]), ...fields });
		beforeWrite?.(next);
		await chrome.storage.local.set({ [KEY]: next });
		return next;
	} catch {
		return null; // расширение перезагружено
	}
}

// Подписка на изменения настроек (в том числе из других вкладок). Возвращает функцию отписки.
export function onSettingsChanged(callback) {
	try {
		const listener = (changes, area) => {
			if (area === 'local' && changes[KEY]) callback(normalize(changes[KEY].newValue));
		};
		chrome.storage.onChanged.addListener(listener);
		return () => {
			try {
				chrome.storage.onChanged.removeListener(listener);
			} catch { /* расширение перезагружено: у «осиротевшей» страницы отписываться уже не от чего */ }
		};
	} catch {
		return () => {};
	}
}
