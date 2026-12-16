// Service worker TimeTrap Script: вставляет блок в страницу профиля и делает сетевые запросы
// (из страницы ВК они упираются в CORS).

const RATE_LIMIT = /^(Err\. More than 1 request per second|Too many requests per second\.)/;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
		case 'vk-group': return vkGroup(message, sender);
		case 'fetch': return fetchGame(message);
		default: return { ok: false, error: 'unknown message' };
	}
}

// Блок (script.js) тяжёлый, поэтому в страницы ВК он не вставляется заранее: лёгкий probe.js следит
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

// Запись ВК (?w=wall…) из объявления: ссылка внутри Shadow DOM не доходит до обработчика кликов страницы, поэтому открываем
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

// Аватарка сообщества для ссылки в окне настроек. Токена ВКонтакте у расширения нет, поэтому спрашиваем API самой страницы ВК
// (window.vkApi, как его вызывает сама страница) в мире страницы вкладки, откуда пришёл запрос. Ответ хранится сутки
// в chrome.storage.local, неудача — 10 минут: окно настроек открывают часто, а аватарка меняется редко.
// Если API страницы нет (ВК его переименовал), остаётся сохранённая картинка или общий значок.
const GROUP_IMAGE_PREFIX = 'groupImage:';
const GROUP_IMAGE_TTL = 24 * 60 * 60 * 1000;
const GROUP_IMAGE_FAILED_TTL = 10 * 60 * 1000;
const groupRequests = new Map(); // одинаковые запросы, идущие одновременно, делят один вызов

async function vkGroup({ id: screenName }, sender) {
	if (!isVkSender(sender) || !/^[\w.]{2,64}$/.test(String(screenName))) return { ok: false, error: 'bad params' };
	const key = `${GROUP_IMAGE_PREFIX}${screenName}`;
	const entry = (await chrome.storage.local.get(key))[key];
	const age = entry ? Date.now() - entry.t : Infinity;
	const saved = entry?.image ? { ok: true, image: entry.image } : { ok: false, error: 'no image' };
	if (entry && age < (entry.failed ? GROUP_IMAGE_FAILED_TTL : GROUP_IMAGE_TTL)) return saved;
	if (!groupRequests.has(key)) {
		groupRequests.set(key, loadGroupImage(sender.tab.id, screenName).finally(() => groupRequests.delete(key)));
	}
	const image = await groupRequests.get(key);
	// не удалось: старую картинку оставляем, но спрашиваем снова не раньше чем через 10 минут
	await chrome.storage.local.set({ [key]: image ? { image, t: Date.now() } : { ...entry, t: Date.now(), failed: true } });
	return image ? { ok: true, image } : saved;
}

async function loadGroupImage(tabId, screenName) {
	try {
		const [{ result }] = await chrome.scripting.executeScript({
			target: { tabId },
			world: 'MAIN',
			args: [screenName],
			func: async (name) => {
				if (typeof window.vkApi?.api !== 'function') return '';
				try {
					const response = await window.vkApi.api('groups.getById', { group_ids: name });
					const group = Array.isArray(response) ? response[0] : response?.groups?.[0];
					return group?.photo_100 || group?.photo_50 || '';
				} catch {
					return '';
				}
			},
		});
		return typeof result === 'string' && /^https:\/\//.test(result) ? result : '';
	} catch {
		return '';
	}
}

// Запросы к серверу игры и к файлу статусов игроков, только https и только свои адреса.
// Статусы лежат на сервере Warlord Helper и доступны без host_permissions: сервер отвечает с CORS
const GAME_HOSTS = ['tmp1-fb.geronimo.su', 'warlord.na4u.ru'];
async function fetchGame({ url }) {
	let parsed;
	try { parsed = new URL(url); } catch { return { ok: false, error: 'bad url' }; }
	if (parsed.protocol !== 'https:' || !GAME_HOSTS.includes(parsed.hostname)) {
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
