// Работает с начала загрузки страницы (document_start), как и menu/pins.js.
// Передаёт menu/pins.js (мир страницы, без chrome.storage) настройки закрепления пунктов в левом меню vk.ru: атрибут data-warlord-pins у
// <html> и событие «warlord-pins». Сначала атрибут, потом событие: какой бы скрипт ни запустился первым, настройки до него дойдут.
// Вид атрибута тот же, что в 4.1.5 и раньше: скрипт в меню один на все расширения набора (см. menu/pins.js) и может оказаться старым.
// У DeadLand Script и TimeTrap Script свои атрибуты (data-warlord-pins-<проект>), событие общее.
//
// Передатчик на странице один, даже если стоят два расширения с ним (из каталога и собранное локально): первый занимает атрибут
// data-warlord-pins-relay у <html> (DOM у расширений общий), второй видит его и молчит. Иначе у двух расширений расходились бы
// настройки, и скрипт в меню то добавлял бы пункт, то убирал
import { SCRIPT_SETTINGS_KEY as KEY } from '../shared/lib/storageKeys.js';
import { DEFAULT_SETTINGS } from '../script/lib/settings.js';

(() => {
	const root = document.documentElement;
	if (!root || root.hasAttribute('data-warlord-pins-relay')) return;
	root.setAttribute('data-warlord-pins-relay', '');

	const send = (stored) => {
		const pick = (name) => (typeof stored?.[name] === 'boolean' ? stored[name] : DEFAULT_SETTINGS[name]);
		const value = JSON.stringify({ wiki: pick('pinWiki'), helper: pick('pinHelper') });
		if (root.getAttribute('data-warlord-pins') === value) return;
		root.setAttribute('data-warlord-pins', value);
		window.dispatchEvent(new CustomEvent('warlord-pins'));
	};

	try {
		chrome.storage.local.get(KEY, (result) => {
			if (!chrome.runtime.lastError) send(result[KEY]);
		});
		// настройки скрипта меняются и по другим поводам (блоки, сервер): событие только если поменялось закрепление
		chrome.storage.onChanged.addListener((changes, area) => {
			if (area === 'local' && changes[KEY]) send(changes[KEY].newValue);
		});
	} catch { /* расширение перезагружено, пока страница была открыта */ }
})();
