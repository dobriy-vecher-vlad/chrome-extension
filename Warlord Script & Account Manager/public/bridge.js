// Связь со страницей приложения Warlord Helper (vk.ru/app7787242): приложение работает во фрейме мини-приложения ВК и не видит
// расширение само, поэтому спрашивает через postMessage, а этот скрипт (он стоит на vk.ru, но отвечает только на странице
// приложения, и только фрейму с адреса Helper) берёт данные у background.js и отвечает во фрейм.
//
// Запрос:  { type: 'warlord-helper-request', id, action: 'ping' | 'get' | 'saved' }
// Ответ:   { type: 'warlord-extension-response', id, ok, version, accounts?, saved? }
//   ping — только узнать, что расширение установлено; get — данные входа: { vk1: { login, password }, ... };
//   saved — аккаунты панели Account Manager: [{ id, authKey, title, avatar, nick }] (avatar — номер игровой аватарки, 0 — ещё не известен)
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
		// Аккаунты, сохранённые в панели Account Manager: только номер, ключ входа и подпись, без разделителей и лишних данных
		if (data.action === 'saved') {
			try {
				chrome.storage.local.get('accounts', (stored) => {
					if (chrome.runtime.lastError) {
						reply({ ok: false });
						return;
					}
					const list = Array.isArray(stored?.accounts) ? stored.accounts : [];
					const saved = list
						.filter((a) => a && !a.separator && a.id && /^[0-9a-f]{32}$/i.test(a.authKey || ''))
						.map((a) => ({ id: String(a.id), authKey: a.authKey, title: a.label || a.name || `id${a.id}`, avatar: Number(a.aid) || 0, nick: typeof a.nick === 'string' ? a.nick : '' }));
					reply({ ok: true, saved });
				});
			} catch {
				reply({ ok: false });
			}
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
