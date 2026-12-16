// Работает с начала загрузки страницы (document_start), как и menu/pins.js.
// Передаёт menu/pins.js (мир страницы, без chrome.storage) настройку закрепления сообщества «TIMETRAP: База Знаний» в левом меню vk.ru:
// атрибут data-warlord-pins-timetrap у <html> и событие «warlord-pins». Сначала атрибут, потом событие: какой бы скрипт ни запустился
// первым, настройки до него дойдут. Скрипт в меню на странице один на все расширения набора (см. menu/pins.js), поэтому атрибут у
// каждого расширения свой, а событие общее.
//
// Передатчик одного расширения на странице один, даже если стоят две его копии (из каталога и собранная локально): первая занимает
// атрибут data-warlord-pins-timetrap-relay у <html> (DOM у расширений общий), вторая видит его и молчит. Иначе у двух копий расходились
// бы настройки, и скрипт в меню то добавлял бы пункт, то убирал
import { SCRIPT_SETTINGS_KEY as KEY } from '../lib/storageKeys.js';
import { DEFAULT_SETTINGS } from '../lib/settings.js';

(() => {
	const ATTR = 'data-warlord-pins-timetrap';
	const GROUP = 'wiki.timetrap';
	const root = document.documentElement;
	if (!root || root.hasAttribute(`${ATTR}-relay`)) return;
	root.setAttribute(`${ATTR}-relay`, '');

	const send = (stored) => {
		const wiki = typeof stored?.pinWiki === 'boolean' ? stored.pinWiki : DEFAULT_SETTINGS.pinWiki;
		const value = JSON.stringify({ wiki, group: GROUP });
		if (root.getAttribute(ATTR) === value) return;
		root.setAttribute(ATTR, value);
		window.dispatchEvent(new CustomEvent('warlord-pins'));
	};

	try {
		chrome.storage.local.get(KEY, (result) => {
			if (!chrome.runtime.lastError) send(result[KEY]);
		});
		// настройки скрипта меняются и по другим поводам (блоки, сортировка): событие только если поменялось закрепление
		chrome.storage.onChanged.addListener((changes, area) => {
			if (area === 'local' && changes[KEY]) send(changes[KEY].newValue);
		});
	} catch { /* расширение перезагружено, пока страница была открыта */ }
})();
