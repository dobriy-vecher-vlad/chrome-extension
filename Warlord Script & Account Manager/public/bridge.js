// Связь со страницей приложения Warlord Helper (vk.ru/app7787242): приложение работает во фрейме мини-приложения ВК и не видит
// расширение само, поэтому спрашивает через postMessage, а этот скрипт (он стоит на vk.ru, но отвечает только на странице
// приложения, и только фрейму с адреса Helper) берёт данные у background.js и отвечает во фрейм.
//
// Запрос:  { type: 'warlord-helper-request', id, action: 'ping' | 'get' }
// Ответ:   { type: 'warlord-extension-response', id, ok, version, accounts? }
//   ping — только узнать, что расширение установлено; get — данные входа: { vk1: { login, password }, ... }
(() => {
	if (window.__warlordBridge) return;
	window.__warlordBridge = true;

	// Страница приложения: /app7787242 или /games/app7787242, у ссылок ВК бывает «_id профиля» после номера
	const APP_PAGE = /^(?:\/games)?\/app7787242(?:_\d+)?(?:\/|$)/;
	// Фрейм приложения Warlord Helper (страница vk.ru/app7787242 открывает его во фрейме): боевой адрес и локальная разработка на любом порту
	const APP_ORIGIN = 'https://warlord-helper.website.yandexcloud.net';
	const DEV_ORIGIN = /^http:\/\/(?:localhost|127\.0\.0\.1):\d{2,5}$/;
	const isAppOrigin = (origin) => origin === APP_ORIGIN || DEV_ORIGIN.test(origin);
	const fromChildFrame = (source) => [...document.querySelectorAll('iframe')].some((frame) => frame.contentWindow === source);

	// Расширение перезагрузили или обновили, пока страница была открыта: этот скрипт остаётся на ней «осиротевшим», и любое обращение
	// к chrome.runtime бросает «Extension context invalidated». Живой работает только новый после обновления страницы, этот молча уходит
	const alive = () => {
		try {
			return !!chrome.runtime?.id;
		} catch {
			return false;
		}
	};

	const onMessage = (event) => {
		const data = event.data;
		if (!data || data.type !== 'warlord-helper-request') return;
		if (!alive()) {
			window.removeEventListener('message', onMessage);
			window.__warlordBridge = false;
			return;
		}
		// Отвечаем только фрейму на странице приложения: данные входа нельзя отдавать другим страницам и сайтам
		if (!APP_PAGE.test(location.pathname) || !isAppOrigin(event.origin) || !fromChildFrame(event.source)) return;

		const reply = (payload) => {
			try {
				event.source.postMessage({ type: 'warlord-extension-response', id: data.id, version: chrome.runtime.getManifest().version, ...payload }, event.origin);
			} catch {
				// расширение перезагрузили посреди ответа: отвечать некому, приложение само прекратит ждать по таймауту
			}
		};
		if (data.action === 'ping') {
			reply({ ok: true });
			return;
		}
		if (data.action !== 'get') return;
		try {
			chrome.runtime.sendMessage({ type: 'game-auth-get' }, (response) => {
				if (chrome.runtime.lastError || !response || !response.ok) reply({ ok: false });
				else reply({ ok: true, accounts: response.accounts });
			});
		} catch {
			reply({ ok: false }); // расширение перезагрузили, пока страница была открыта
		}
	};
	window.addEventListener('message', onMessage);
})();
