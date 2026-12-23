// Сетевые запросы вынесены сюда: из content script они упираются в CORS страницы ВК.

const RATE_LIMIT = /^(Err\. More than 1 request per second|Too many requests per second\.)/;

// Подмена Game.js: статический набор правил «game» (rules.json). Включён он или нет, решает настройка replaceGame панели аккаунтов
// (ключ settings в chrome.storage.local): состояние набора правил хранит сам браузер, поэтому его сверяем и при каждом запуске
// service worker, и при обновлении расширения (после него набор возвращается к значению из манифеста), и при смене настройки.
const GAME_RULESET = 'game';
const SETTINGS_KEY = 'settings';

async function syncGameOverride(settings) {
	const wanted = !(settings && settings.replaceGame === false);
	const enabled = (await chrome.declarativeNetRequest.getEnabledRulesets()).includes(GAME_RULESET);
	if (wanted === enabled) return;
	await chrome.declarativeNetRequest.updateEnabledRulesets(wanted ? { enableRulesetIds: [GAME_RULESET] } : { disableRulesetIds: [GAME_RULESET] });
}
const syncGameOverrideFromStorage = () => chrome.storage.local.get(SETTINGS_KEY).then((stored) => syncGameOverride(stored[SETTINGS_KEY])).catch(() => {});
syncGameOverrideFromStorage();
chrome.runtime.onInstalled.addListener(syncGameOverrideFromStorage);
chrome.storage.onChanged.addListener((changes, area) => {
	if (area === 'local' && changes[SETTINGS_KEY]) syncGameOverride(changes[SETTINGS_KEY].newValue).catch(() => {});
});

const isId = (value) => /^\d{1,12}$/.test(String(value));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Расширение работает только на странице игры. ВК — SPA: при переходе на неё без перезагрузки статический
// content_scripts из manifest не срабатывает, поэтому подставляем скрипт сами. Повторная подстановка безопасна:
// content.js не создаёт вторую копию, а только пробует смонтироваться (и сам проверяет адрес). Стили страницы (page.css)
// он подключает и убирает сам, вместе с панелью.
// История страницы меняется часто, а content.js тяжёлый (React и VKUI). Поэтому сначала спрашиваем уже загруженную копию
// (она в том же изолированном мире, что и подставляемый скрипт) и подставляем файл, только если копии ещё нет.
chrome.webNavigation.onHistoryStateUpdated.addListener(async ({ tabId, frameId }) => {
	if (frameId !== 0) return;
	try {
		const [{ result: loaded } = {}] = await chrome.scripting.executeScript({
			target: { tabId },
			func: () => {
				if (!window.__warlordAccountManager) return false;
				window.__warlordAccountManager.mount();
				return true;
			},
		});
		if (!loaded) await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
	} catch { /* вкладка закрыта или ушла со страницы игры */ }
}, { url: [{ hostEquals: 'vk.ru', pathPrefix: '/app5536422' }, { hostEquals: 'vk.ru', pathPrefix: '/games/app5536422' }] });

// ---- Данные входа в игру ----
// Игра сама присылает серверу логин и пароль в адресе каждого запроса к game.php (на всех платформах), поэтому их не нужно искать
// в коде страницы: слушаем запросы к *.geronimo.su и разбираем адрес. Хосты площадок (vk.ru, ok.ru и т. д.) для этого не нужны.
// Записи лежат в chrome.storage.local под ключом gameAuth: { 'vk1': { login, password, t }, ... }, по одной на сервер
// (vk1, vk2, ya, ok1, ok2, gm, mm1, mm2, ex, fs — как в Warlord Helper), повторный вход обновляет запись. Показывает их попап (popup.html),
// а Warlord Helper получает через bridge.js.
const GAME_AUTH_KEY = 'gameAuth';
const GAME_AUTH_LIVE_KEY = 'gameAuthLive'; // chrome.storage.session: { номер вкладки: сервер } — где игра открыта сейчас
const GAME_AUTH_IGNORED_KEY = 'gameAuthIgnored'; // chrome.storage.session: { сервер: «логин|пароль» } — удалены в попапе, не записывать снова
const GAME_PATH = /\/(warlord_vk2|warlord_vk|warlord_ya1|OK_WARLORD2|OK_WARLORD)\/game\.php$/i;
const HEX32 = /^[0-9a-f]{32}$/i;
const DIGITS = /^\d{1,20}$/;

// Запрос игры -> { server, login, password } или null, если это не вход игрока (у клиента есть и служебные запросы
// вроде api_uid=27&auth_key=0 до авторизации). Параметры лежат в адресе (ВК) или в теле POST (Яндекс), поэтому смотрим оба места.
// formData — тело запроса в виде { имя: [значения] } (webRequest отдаёт его для application/x-www-form-urlencoded).
// Значения берём как их прислала игра: у Яндекса в идентификаторе «+» приходит пробелом, и сервер ждёт именно так.
function readGameAuth(url, formData) {
	const path = GAME_PATH.exec(url.pathname);
	if (!path) return null;
	const get = (name) => {
		const fromBody = formData && formData[name] && formData[name][0];
		return fromBody || url.searchParams.get(name) || '';
	};
	const type = get('api_type');
	const apiUid = get('api_uid');
	const game = path[1].toLowerCase();
	if (type === 'vk' && (game === 'warlord_vk' || game === 'warlord_vk2')) {
		const key = get('auth_key');
		if (!DIGITS.test(apiUid) || !HEX32.test(key)) return null;
		return { server: game === 'warlord_vk' ? 'vk1' : 'vk2', login: apiUid, password: key.toLowerCase() };
	}
	if (type === 'gm' && game === 'warlord_ya1') {
		const key = get('auth_key');
		if (!DIGITS.test(apiUid) || !HEX32.test(key)) return null;
		return { server: 'gm', login: apiUid, password: key.toLowerCase() };
	}
	// Мой Мир идёт теми же путями, что Одноклассники (OK_WARLORD — Эрмун, OK_WARLORD2 — Антарес), а EXE и Фотострана тем же путём, что Яндекс
	if (type === 'mm' && (game === 'ok_warlord' || game === 'ok_warlord2')) {
		const key = get('auth_key');
		if (!DIGITS.test(apiUid) || !HEX32.test(key)) return null;
		return { server: game === 'ok_warlord' ? 'mm1' : 'mm2', login: apiUid, password: key.toLowerCase() };
	}
	if ((type === 'ex' || type === 'fs') && game === 'warlord_ya1') {
		const key = get('auth_key');
		if (!DIGITS.test(apiUid) || !HEX32.test(key)) return null;
		return { server: type, login: apiUid, password: key.toLowerCase() };
	}
	if (type === 'ya' && game === 'warlord_ya1') {
		// у Яндекса api_uid и lapi_uid — длинный идентификатор пользователя (не число)
		const key = get('lapi_uid');
		if (!apiUid || apiUid === '0' || !key || key === '0') return null;
		return { server: 'ya', login: apiUid, password: key };
	}
	if (type === 'ok' && (game === 'ok_warlord' || game === 'ok_warlord2')) {
		const sig = get('auth_sig');
		const session = get('session_key');
		const uid = get('UID');
		if (!apiUid || !uid || !sig || !session) return null;
		// у OK логин и пароль составные: «api_uid,UID» и «auth_sig,session_key»
		return { server: game === 'ok_warlord' ? 'ok1' : 'ok2', login: `${apiUid},${uid}`, password: `${sig},${session}` };
	}
	return null;
}

// Состояние хранилища держим в памяти: запросы игры идут часто, а менять нужно только то, что действительно изменилось
let gameAuthState = null;
let gameAuthChain = Promise.resolve();
const GAME_AUTH_REFRESH = 10 * 60 * 1000; // время последнего входа (t) обновляется не чаще: игра шлёт запросы постоянно
const gameAuthLive = new Map();
// Service worker засыпает, и память обнуляется, а вкладки с игрой остаются: список открытых сначала поднимается из хранилища.
// Все его изменения идут по очереди после этого
let gameAuthLiveChain = chrome.storage.session.get(GAME_AUTH_LIVE_KEY).then((stored) => {
	for (const [tabId, server] of Object.entries(stored[GAME_AUTH_LIVE_KEY] || {})) gameAuthLive.set(Number(tabId), server);
}).catch(() => {});
const withLive = (change) => { gameAuthLiveChain = gameAuthLiveChain.then(change).catch(() => {}); };

async function loadGameAuth() {
	if (!gameAuthState) gameAuthState = (await chrome.storage.local.get(GAME_AUTH_KEY))[GAME_AUTH_KEY] || {};
	return gameAuthState;
}
chrome.storage.onChanged.addListener((changes, area) => {
	if (area === 'local' && changes[GAME_AUTH_KEY]) gameAuthState = changes[GAME_AUTH_KEY].newValue || {};
});

async function saveGameAuth(found) {
	const state = await loadGameAuth();
	const before = state[found.server];
	const same = Boolean(before && before.login === found.login && before.password === found.password);
	if (same && Date.now() - (before.t || 0) < GAME_AUTH_REFRESH) return;
	// Аккаунт удалили в попапе, а игра всё ещё открыта и шлёт те же данные: возвращать его не нужно
	const ignored = (await chrome.storage.session.get(GAME_AUTH_IGNORED_KEY))[GAME_AUTH_IGNORED_KEY] || {};
	if (ignored[found.server] === `${found.login}|${found.password}`) return;
	// В игру вошли под другими данными: запрет на удалённый аккаунт больше не нужен, он может вернуться при следующем входе
	if (ignored[found.server]) {
		const { [found.server]: removed, ...rest } = ignored; // eslint-disable-line no-unused-vars
		await chrome.storage.session.set({ [GAME_AUTH_IGNORED_KEY]: rest });
	}
	const record = { login: found.login, password: found.password, t: Date.now() };
	gameAuthState = { ...state, [found.server]: record };
	await chrome.storage.local.set({ [GAME_AUTH_KEY]: gameAuthState });
}

// Значок расширения во вкладке, где открыта игра: подпись и цвет площадки (у вкладки свои, у остальных значок чистый)
const GAME_BADGES = {
	vk1: ['VK', '#0077FF'],
	vk2: ['VK', '#0077FF'],
	ya: ['YA', '#FC3F1D'],
	ok1: ['OK', '#FF8800'],
	ok2: ['OK', '#FF8800'],
	gm: ['VP', '#0077FF'],
	mm1: ['MM', '#015FF9'],
	mm2: ['MM', '#015FF9'],
	ex: ['EX', '#755EC6'],
	fs: ['FS', '#0557EF'],
};

const saveLive = () => chrome.storage.session.set({ [GAME_AUTH_LIVE_KEY]: Object.fromEntries(gameAuthLive) });
const forgetLive = (tabId) => withLive(() => (gameAuthLive.delete(tabId) ? saveLive() : undefined));
async function rememberLive(tabId, server) {
	if (gameAuthLive.get(tabId) === server) return;
	gameAuthLive.set(tabId, server);
	await saveLive();
	const badge = GAME_BADGES[server];
	if (badge) {
		chrome.action.setBadgeText({ tabId, text: badge[0] }).catch(() => {});
		chrome.action.setBadgeBackgroundColor({ tabId, color: badge[1] }).catch(() => {});
		chrome.action.setBadgeTextColor({ tabId, color: '#FFFFFF' }).catch(() => {});
	}
}
chrome.tabs.onRemoved.addListener(forgetLive);
// Вкладка перешла на другую страницу (или перезагрузилась): Chrome сбрасывает её значок сам, а отметка «игра открыта» должна
// появиться заново с первым запросом игры
chrome.webNavigation.onCommitted.addListener(({ tabId, frameId }) => {
	if (frameId === 0) forgetLive(tabId);
});
// ВК — SPA: со страницы игры уходят и без перезагрузки, тогда значок убираем сами
const VK_GAME_PATH = /^(?:\/games)?\/app5536422(?:_\d+)?(?:\/|$)/;
chrome.webNavigation.onHistoryStateUpdated.addListener(({ tabId, frameId, url }) => {
	if (frameId !== 0 || VK_GAME_PATH.test(new URL(url).pathname)) return;
	withLive(async () => {
		if (!gameAuthLive.delete(tabId)) return;
		await saveLive();
		await chrome.action.setBadgeText({ tabId, text: '' });
	});
}, { url: [{ hostEquals: 'vk.ru' }] });

// Запросы самого расширения и Warlord Helper (он читает чужие данные служебными «пустыми» аккаунтами) не считаются.
// Клиент игры грузится с разных адресов (на ВК с geronimo.su, на Яндексе, OK и VK Play с адресов площадок), поэтому источник
// запроса не сверяем с «белым» списком, а исключаем только известные чужие: Warlord Helper (адрес его фрейма), мини-приложения ВК,
// страницу на GitHub Pages и локальную разработку. Запросы самого расширения идут без вкладки (tabId < 0).
const NOT_GAME_INITIATORS = ['warlord.na4u.ru','vk-apps.com', 'github.io', 'localhost', '127.0.0.1'];
chrome.webRequest.onBeforeRequest.addListener((details) => {
	if (details.tabId < 0) return;
	try {
		if (details.initiator) {
			const initiator = new URL(details.initiator);
			if (initiator.protocol === 'chrome-extension:') return;
			if (NOT_GAME_INITIATORS.some((host) => initiator.hostname === host || initiator.hostname.endsWith(`.${host}`))) return;
		}
		const found = readGameAuth(new URL(details.url), details.requestBody && details.requestBody.formData);
		if (!found) return;
		withLive(() => rememberLive(details.tabId, found.server));
		gameAuthChain = gameAuthChain.then(() => saveGameAuth(found)).catch(() => {});
	} catch { /* чужой или неразборчивый адрес */ }
}, { urls: ['https://*.geronimo.su/*'] }, ['requestBody']);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
	if (sender.id !== chrome.runtime.id) return false;
	handle(message, sender).then(sendResponse, (error) => sendResponse({ ok: false, error: String(error) }));
	return true;
});

async function handle(message, sender) {
	switch (message && message.type) {
		case 'script-inject': return scriptInject(sender);
		case 'script-ids': return scriptIds(sender);
		case 'vk-wiki': return vkWiki(message, sender);
		case 'vk-users': return vkUsers(message);
		case 'vk-group': return vkGroup(message, sender);
		case 'vk-app': return vkApp(message, sender);
		case 'fetch': return fetchGame(message);
		case 'game-auth-get': return gameAuthGet(sender);
		default: return { ok: false, error: 'unknown message' };
	}
}

// ---- ВКонтакте API ----
// Запросы к api.vk.ru идут только отсюда (только панель аккаунтов: имена и аватарки, значки группы и приложения в её окне).
// Чтобы не дёргать API лишний раз:
// - ответы кэшируются в chrome.storage.local (ключ vkCache): профили на 6 часов, картинки группы и приложения на сутки,
//   а неудавшийся запрос картинки не повторяется 10 минут;
// - одинаковые запросы, идущие одновременно, делят один вызов;
// - все вызовы идут по одному через общую очередь, не чаще двух в секунду, и не больше 20 за 5 минут;
// - после ошибок лимитов («слишком много запросов», «флуд», капча, неверный токен) и сетевых сбоев ВК не опрашивается вовсе,
//   пока не пройдёт пауза (хранится в chrome.storage.session, поэтому переживает перезапуск service worker).
const VK_API_URL = 'https://api.vk.ru/method/';
const VK_API_VERSION = '5.131';
const VK_CACHE_KEY = 'vkCache';
const VK_PAUSE_KEY = 'vkPause';
const USER_TTL = 6 * 60 * 60 * 1000;
const IMAGE_TTL = 24 * 60 * 60 * 1000;
const FAILED_IMAGE_TTL = 10 * 60 * 1000;
const USERS_IN_CACHE = 500;
const VK_GAP = 500; // пауза между вызовами, мс
const VK_BUDGET = { calls: 20, window: 5 * 60 * 1000 };
// пауза после ошибки по её коду: 6 — слишком много запросов в секунду, 9 — флуд-контроль, 29 — лимит метода, 14 — капча,
// 5 — неверный токен, 10 — внутренняя ошибка ВК
const VK_PAUSES = { 6: 10 * 1000, 9: 5 * 60 * 1000, 29: 30 * 60 * 1000, 14: 60 * 60 * 1000, 5: 5 * 60 * 1000, 10: 60 * 1000 };
const NETWORK_PAUSE = 30 * 1000;

class VkError extends Error {}

const vkInflight = new Map();
const vkCalls = []; // время последних вызовов
let vkQueue = Promise.resolve();
let vkLastCallAt = 0;

// Общий вызов для одинаковых запросов, идущих одновременно
function shared(key, load) {
	if (!vkInflight.has(key)) vkInflight.set(key, load().finally(() => vkInflight.delete(key)));
	return vkInflight.get(key);
}

async function vkPause(ms) {
	try {
		const until = Date.now() + ms;
		const stored = (await chrome.storage.session.get(VK_PAUSE_KEY))[VK_PAUSE_KEY] || 0;
		if (until > stored) await chrome.storage.session.set({ [VK_PAUSE_KEY]: until });
	} catch { /* хранилище недоступно: пауза не запомнится */ }
}

async function vkPauseLeft() {
	try {
		return Math.max(0, ((await chrome.storage.session.get(VK_PAUSE_KEY))[VK_PAUSE_KEY] || 0) - Date.now());
	} catch {
		return 0;
	}
}

// Один вызов метода API через очередь. Бросает VkError, если вызывать нельзя или ВК вернул ошибку
function vkRequest(method, params) {
	const run = async () => {
		if (await vkPauseLeft() > 0) throw new VkError('pause');
		const since = Date.now() - VK_BUDGET.window;
		while (vkCalls.length && vkCalls[0] < since) vkCalls.shift();
		if (vkCalls.length >= VK_BUDGET.calls) throw new VkError('budget');
		const wait = vkLastCallAt + VK_GAP - Date.now();
		if (wait > 0) await sleep(wait);
		vkLastCallAt = Date.now();
		vkCalls.push(vkLastCallAt);
		let data;
		try {
			const response = await fetch(`${VK_API_URL}${method}?${new URLSearchParams({ ...params, v: VK_API_VERSION })}`, { signal: AbortSignal.timeout(15000) });
			data = await response.json();
		} catch {
			await vkPause(NETWORK_PAUSE);
			throw new VkError('network');
		}
		if (data && data.error) {
			const code = Number(data.error.error_code);
			if (VK_PAUSES[code]) await vkPause(VK_PAUSES[code]);
			throw new VkError(`vk ${code}`);
		}
		if (!data || data.response === undefined) throw new VkError('empty');
		return data.response;
	};
	const result = vkQueue.then(run, run);
	vkQueue = result.catch(() => {});
	return result;
}

// Кэш: { users: { id: { id, first_name, last_name, photo_100?, t } }, images: { 'group:имя': { name, image, t, failed? } } }
const readVkCache = async () => {
	const cache = (await chrome.storage.local.get(VK_CACHE_KEY))[VK_CACHE_KEY];
	return { users: { ...cache?.users }, images: { ...cache?.images } };
};
// Правки кэша идут по очереди: чтение и запись не должны перемешиваться у одновременных вызовов
let vkCacheChain = Promise.resolve();
function updateVkCache(mutate) {
	const run = async () => {
		const cache = await readVkCache();
		mutate(cache);
		const entries = Object.entries(cache.users);
		if (entries.length > USERS_IN_CACHE) {
			entries.sort((x, y) => y[1].t - x[1].t);
			cache.users = Object.fromEntries(entries.slice(0, USERS_IN_CACHE));
		}
		await chrome.storage.local.set({ [VK_CACHE_KEY]: cache });
	};
	const result = vkCacheChain.then(run, run);
	vkCacheChain = result.catch(() => {});
	return result;
}

async function fetchUsers(ids, token, withPhotos) {
	const params = { user_ids: ids.join(','), access_token: token };
	if (withPhotos) params.fields = 'photo_100'; // без аватарок поле не запрашиваем: ответ короче
	const response = await vkRequest('users.get', params);
	if (!Array.isArray(response)) throw new VkError('empty');
	await updateVkCache((cache) => {
		const t = Date.now();
		const found = new Set();
		for (const user of response) {
			found.add(String(user.id));
			const before = cache.users[user.id];
			cache.users[user.id] = {
				id: user.id,
				first_name: user.first_name,
				last_name: user.last_name,
				photo_100: withPhotos ? user.photo_100 || '' : before?.photo_100,
				t,
			};
		}
		// профиль, которого ВК не отдал (удалён), не запрашиваем снова до конца срока
		for (const id of ids) if (!found.has(String(id))) cache.users[id] = { id: Number(id), first_name: '', last_name: '', photo_100: '', t };
	});
}

async function vkUsers({ ids, token, photos = true }) {
	if (!Array.isArray(ids) || !ids.length || !ids.every(isId)) return { ok: false, error: 'bad params' };
	const withPhotos = photos !== false;
	const unique = [...new Set(ids.map(String))];
	let cache = await readVkCache();
	const fresh = (entry) => entry && Date.now() - entry.t < USER_TTL && (!withPhotos || entry.photo_100 !== undefined);
	const missing = unique.filter((id) => !fresh(cache.users[id]));
	if (missing.length && token) {
		try {
			await shared(`users:${withPhotos}:${missing.join(',')}`, () => fetchUsers(missing, token, withPhotos));
			cache = await readVkCache();
		} catch { /* ВК не ответил или просит подождать: отдаём то, что уже есть в кэше, пусть и устаревшее */ }
	}
	const users = unique.map((id) => cache.users[id]).filter((entry) => entry && entry.first_name)
		.map(({ id, first_name, last_name, photo_100 }) => ({ id, first_name, last_name, ...(photo_100 ? { photo_100 } : {}) }));
	return users.length || !missing.length ? { ok: true, users } : { ok: false, error: 'vk api error' };
}

// Картинка сообщества или приложения (для ссылок внизу окон настроек): kind и id дают ключ кэша, load достаёт { name, image } из ВК.
// viaPage — без токена можно спросить API самой страницы ВК (см. pageApi)
async function vkImage(kind, id, token, load, viaPage = false) {
	const key = `${kind}:${id}`;
	const entry = (await readVkCache()).images[key];
	const age = entry ? Date.now() - entry.t : Infinity;
	if (entry && age < (entry.failed ? FAILED_IMAGE_TTL : IMAGE_TTL)) {
		return entry.failed ? { ok: false, error: 'vk api error' } : { ok: true, name: entry.name, image: entry.image };
	}
	const stale = entry && !entry.failed ? { ok: true, name: entry.name, image: entry.image } : { ok: false, error: 'vk api error' };
	if (!token && !viaPage) return stale;
	try {
		const value = await shared(key, load);
		await updateVkCache((cache) => { cache.images[key] = { ...value, t: Date.now() }; });
		return { ok: true, ...value };
	} catch {
		// Неудача через API страницы ничего не откладывает: иначе она на 10 минут закрыла бы и запрос с токеном, который у панели
		// аккаунтов появляется чуть позже. Повторы без токена сдерживает сам хук (useVkImage, 10 минут на ключ)
		if (!token) return stale;
		// пауза ВК или сбой: устаревшую картинку отдаём, а сам запрос откладываем, чтобы не повторять его при каждом открытии окна
		// устаревшая картинка остаётся, но свежей считается только FAILED_IMAGE_TTL
		await updateVkCache((cache) => { cache.images[key] = stale.ok ? { ...entry, t: Date.now() - IMAGE_TTL + FAILED_IMAGE_TTL } : { t: Date.now(), failed: true }; }).catch(() => {});
		return stale;
	}
}

// Токен ВК есть только у панели аккаунтов на странице игры. Без него (окно настроек Warlord Script на профиле) картинку
// спрашиваем у API самой страницы ВК (window.vkApi, как его вызывает сама страница, тем же способом закрепление в меню берёт
// аватарку группы) в мире страницы вкладки, откуда пришёл запрос. Ответ кэшируется так же, как ответ api.vk.ru.
// Если API страницы нет (ВК его переименовал), остаётся сохранённая картинка или общий значок.
async function pageApi(sender, method, params) {
	const [{ result }] = await chrome.scripting.executeScript({
		target: { tabId: sender.tab.id },
		world: 'MAIN',
		args: [method, params],
		func: async (name, args) => {
			if (typeof window.vkApi?.api !== 'function') return { error: 'no api' };
			try {
				return { response: await window.vkApi.api(name, args) };
			} catch {
				return { error: 'api error' };
			}
		},
	});
	if (!result || result.error) throw new VkError(result?.error || 'empty');
	return result.response;
}

// Аватар сообщества (для ссылки на группу в окнах настроек)
async function vkGroup({ id: screenName, token }, sender) {
	if (!/^[\w.]{2,64}$/.test(String(screenName))) return { ok: false, error: 'bad params' };
	return vkImage('group', screenName, token, async () => {
		const response = token
			? await vkRequest('groups.getById', { group_id: screenName, access_token: token })
			: await pageApi(sender, 'groups.getById', { group_ids: screenName });
		// в зависимости от версии API ответ — массив или объект с полем groups
		const group = Array.isArray(response) ? response[0] : response?.groups?.[0];
		if (!group) throw new VkError('empty');
		return { name: group.name, image: group.photo_100 };
	}, isVkSender(sender));
}

// Иконка приложения: apps.get отдаёт её в полях icon_75, icon_139, icon_150, icon_278
async function vkApp({ id, token }, sender) {
	if (!isId(id)) return { ok: false, error: 'bad params' };
	return vkImage('app', id, token, async () => {
		const response = token
			? await vkRequest('apps.get', { app_id: id, access_token: token })
			: await pageApi(sender, 'apps.get', { app_id: id });
		const app = response?.items?.[0];
		if (!app) throw new VkError('empty');
		return { name: app.title, image: app.icon_139 || app.icon_150 || app.icon_75 };
	}, isVkSender(sender));
}

// Warlord Script (script.js) тяжёлый, поэтому в страницы ВК он не вставляется заранее: лёгкий probe.js следит
// за страницей и просит вставить блок, когда на ней появляется профиль. Вставляем только с vk.ru.
const isVkSender = (sender) => {
	try {
		return Boolean(sender.tab) && new URL(sender.url).origin === 'https://vk.ru';
	} catch {
		return false;
	}
};

async function scriptInject(sender) {
	if (!isVkSender(sender)) return { ok: false, error: 'bad sender' };
	await chrome.scripting.executeScript({ target: { tabId: sender.tab.id }, files: ['script.js'] });
	return { ok: true };
}

// Номера профилей лежат в переменных самой страницы ВК (window.vk.id — кто смотрит, window.cur.oid — чей профиль),
// из изолированного мира расширения они не видны, поэтому читаем их в мире страницы.
async function scriptIds(sender) {
	if (!isVkSender(sender)) return { ok: false, error: 'bad sender' };
	const [{ result }] = await chrome.scripting.executeScript({
		target: { tabId: sender.tab.id },
		world: 'MAIN',
		// to: cur.oid ВК после возврата по истории браузера теряет, а cur.options.owner.id / user_id остаются; сообщества (отрицательные) не берём
		func: () => {
			const cur = window.cur || {};
			const options = cur.options || {};
			const positive = (value) => (Number(value) > 0 ? Number(value) : 0);
			return {
				from: positive(window.vk && window.vk.id),
				to: positive(options.owner && options.owner.id) || positive(options.user_id) || positive(cur.oid),
			};
		},
	});
	return { ok: true, from: result.from, to: result.to };
}

// Запись ВК (?w=wall…) из блока: ссылка внутри Shadow DOM не доходит до обработчика кликов страницы, поэтому открываем
// её тем же вызовом, что делает сама страница (showWiki), без перехода на другую страницу.
async function vkWiki({ w }, sender) {
	if (!isVkSender(sender) || !/^[\w-]{1,64}$/.test(String(w))) return { ok: false, error: 'bad params' };
	const [{ result }] = await chrome.scripting.executeScript({
		target: { tabId: sender.tab.id },
		world: 'MAIN',
		args: [String(w)],
		func: (id) => {
			if (typeof window.showWiki !== 'function') return false;
			window.showWiki({ w: id }, false, null);
			return true;
		},
	});
	return { ok: Boolean(result) };
}

// Данные входа для Warlord Helper: просит bridge.js со страницы приложения на vk.ru, только оттуда
async function gameAuthGet(sender) {
	if (!isVkSender(sender)) return { ok: false, error: 'bad sender' };
	return { ok: true, accounts: await loadGameAuth() };
}

// Запросы к серверам игры (хаб, udata.php, game.php) и к файлу статусов игроков, только https и только свои адреса.
// Сервер игры и статусы Warlord Script на сервере Helper. Статусы доступны без host_permissions: сервер отвечает с CORS,
// а новое разрешение в manifest выключило бы расширение из каталога до согласия пользователя
const GAME_HOSTS = ['geronimo.su', 'warlord.na4u.ru'];
const isGameHost = (hostname) => GAME_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
async function fetchGame({ url }) {
	let parsed;
	try { parsed = new URL(url); } catch { return { ok: false, error: 'bad url' }; }
	if (parsed.protocol !== 'https:' || !isGameHost(parsed.hostname)) {
		return { ok: false, error: 'host not allowed' };
	}
	// Сервер пускает не чаще 1 запроса в секунду
	for (let attempt = 0; attempt < 4; attempt++) {
		const response = await fetch(parsed.href, { signal: AbortSignal.timeout(15000), redirect: 'error' });
		if (!response.ok) return { ok: false, error: `http ${response.status}` };
		const text = await response.text();
		if (RATE_LIMIT.test(text.trim())) {
			await sleep(1000);
			continue;
		}
		return { ok: true, text };
	}
	return { ok: false, error: 'rate limit' };
}
