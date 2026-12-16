// Две копии расширения на одной странице (из каталога и собранное локально, или старая и новая версии): встраивается старшая по
// версии, младшая уступает. Свои элементы копия помечает id и версией расширения (data-extension, data-version). DOM у расширений
// общий, а window у каждого свой, поэтому договариваются они через эти метки.
//
// Копия старше чужой — чужие элементы прячутся стилем страницы (display: none), а не удаляются: старые версии (4.1.3 и раньше) меток
// не знают и, если удалить их элемент, вставили бы его снова и убрали бы наш, и так без конца. Спрятанный элемент остаётся на месте,
// и старая копия его не трогает. Копия младше чужой — свои элементы убирает и не встраивается, пока чужая на странице.

const manifest = (() => {
	try {
		return { id: chrome.runtime.id || '', version: chrome.runtime.getManifest().version || '' };
	} catch {
		return { id: '', version: '' }; // расширение перезагружено, пока страница была открыта
	}
})();

export const EXTENSION = manifest.id;
export const VERSION = manifest.version;

// Сравнение версий «4.1.4»: >0 — a старше b. Нет версии — самая младшая
export function compareVersions(a, b) {
	const parts = (value) => String(value || '0').split('.').map((part) => Number(part) || 0);
	const [left, right] = [parts(a), parts(b)];
	for (let index = 0; index < Math.max(left.length, right.length); index++) {
		const diff = (left[index] || 0) - (right[index] || 0);
		if (diff) return diff;
	}
	return 0;
}

// Пометить свой элемент
export function mark(node) {
	node.dataset.extension = EXTENSION;
	node.dataset.version = VERSION;
	return node;
}

export const isOwn = (node) => node.dataset.extension === EXTENSION;

// Чужой элемент другой копии старше нашей (при равных версиях старшей считается копия с бо́льшим id расширения, чтобы две
// одинаковые копии не уступали друг другу обе)
const outranks = (node) => {
	const diff = compareVersions(node.dataset.version, VERSION);
	return diff > 0 || (diff === 0 && (node.dataset.extension || '') > EXTENSION);
};

// Есть ли на странице копия старше нашей: selector — элементы, которые вставляет копия (по id они у всех копий одинаковые)
export const yields = (selector) => [...document.querySelectorAll(selector)].some((node) => !isOwn(node) && outranks(node));

// Прятать элементы младших копий: стиль страницы с нашей меткой. Возвращает функцию, которая убирает стиль
export function hideOlder(name, selectors) {
	const id = `deadland-script-hide-older-${name}`;
	const install = () => {
		if (document.getElementById(id)) return;
		const style = document.createElement('style');
		style.id = id;
		style.textContent = `${selectors.map((selector) => `${selector}:not([data-extension="${EXTENSION}"])`).join(',')}{display:none!important}`;
		(document.head || document.documentElement).append(style);
	};
	install();
	return { ensure: install, remove: () => document.getElementById(id)?.remove() };
}
