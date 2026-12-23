import { XMLParser } from 'fast-xml-parser';
import { send } from './messaging.js';
import { STATUS_CACHE_KEY } from './storageKeys.js';
import { VERSION } from './settings.js';

// Данные игрока DeadLand для блока: запросы к серверу игры и разбор ответов.

// Статусы раздаёт сервер Warlord Helper (правятся в его админке): ключи для запросов к игре, ограничения, ники и баннеры
export const STATUSES_URL = 'https://warlord.na4u.ru/v2/statuses/dl';
const GAME_URL = 'https://backup5.geronimo.su/vk_deadland/';
const BAD_NAME = 'Я - Клоун';
const RATE_LIMIT_RETRIES = 10;
export const CLAN_LIMIT = 15; // мест в клане

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const asArray = (value) => (value == null || value === '' ? [] : Array.isArray(value) ? value : [value]);
const includes = (list, id) => Array.isArray(list) && list.some((item) => Number(item) === Number(id));

// Значения атрибутов разбираются как строки: ник «007» не должен стать числом 7
const parser = new XMLParser({
	attributeNamePrefix: '',
	ignoreAttributes: false,
	removeNSPrefix: true,
	allowBooleanAttributes: true,
	parseTagValue: false,
	parseAttributeValue: false,
	trimValues: true,
});

// Сервер игры не экранирует значения атрибутов: в нике бывают «<», «&» и кавычки, в том числе такие же, какими значение обрамлено.
// Конец значения ищется по тому, что идёт за кавычкой: следующий атрибут (имя=) или конец тега, поэтому кавычка внутри значения его
// не обрывает. Значения переписываются в двойные кавычки с экранированием (уже готовые сущности вроде &amp; не трогаются), значение
// может занимать несколько строк
const ATTRIBUTE = /=\s*(?:"([\s\S]*?)"|'([\s\S]*?)')(?=\s+[\w:-]+\s*=|\s*\/?>)/g;
const escapeAttributes = (text) => text.replace(ATTRIBUTE, (match, double, single) => `="${(double ?? single)
	.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/gi, '&amp;')
	.replace(/"/g, '&quot;')
	.replace(/'/g, '&apos;')
	.replace(/</g, '&lt;')
	.replace(/>/g, '&gt;')}"`);

// Ответ сервера: JSON или XML. wrap — ответ без корневого элемента (data_clan.php), оборачиваем в <data>.
// Запрос идёт через background: из страницы ВК он упирается в CORS.
// signal — загрузку отменили (блок закрыли или начали заново): повторы прекращаются
export async function getData(link, { wrap = false, signal } = {}) {
	for (let attempt = 0; attempt < RATE_LIMIT_RETRIES && !signal?.aborted; attempt++) {
		const result = await send({ type: 'fetch', url: link });
		if (!result.ok) {
			if (result.error === 'rate limit') {
				await wait(1000);
				continue;
			}
			return null;
		}
		try {
			let data;
			try {
				data = JSON.parse(result.text);
			} catch {
				const text = result.text.replace(/^\s*<\?xml[^>]*\?>/, '');
				// пустой ответ — сбой (сервер отверг запрос молча), а не «такого игрока нет»
				if (!text.trim()) return null;
				// текст без разметки — сообщение сервера об ошибке («Auth error!», «no clan data»), а не данные
				if (!text.includes('<')) return text.trim();
				data = parser.parse(escapeAttributes(wrap ? `<data>${text}</data>` : text));
			}
			return data && data.data !== undefined ? data.data : data;
		} catch {
			return null;
		}
	}
	return null;
}

// Объявление «Устаревшая версия»: версия расширения не совпадает с актуальной из файла статусов
const outdatedVersion = (latest) => (latest && VERSION && VERSION !== String(latest)
	? [{ header: 'Устаревшая версия', subheader: `Вы используете ${VERSION}, актуальная ${latest}` }]
	: []);

// Объявление из поля Alert файла статусов: строка с разметкой («off» — объявления нет). Первая строка — заголовок, остальное — подпись
const alertAction = (alert) => {
	if (typeof alert !== 'string' || !alert.trim() || alert.trim() === 'off') return [];
	const lines = alert.split(/<br\s*\/?>/i).map((line) => line.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
	if (!lines.length) return [];
	const link = /href\s*=\s*["']([^"']+)["']/i.exec(alert)?.[1];
	return [{ header: lines[0], subheader: lines.slice(1).join(' '), link }];
};

// Короткая метка из ника для аватарки без картинки: клановый тег в начале ника или первые буквы
const calcTag = (name) => {
	if (name) {
		const search = /^(.+?) /.exec(name.replace(/{|}|\[|]|-|_/g, ' ').replace(/ +/g, ' ').replace(/^\s/g, ''));
		name = search?.[1]?.length < 5 ? search[1] : name;
	}
	return (name || '').slice(0, 3);
};

// Номера игрока на других площадках (в подсказке к номеру профиля): только те, что есть
const PLATFORMS = [['vkId', 'ВКонтакте'], ['okId', 'Одноклассники'], ['fbId', 'Facebook'], ['mmId', 'Мой Мир'], ['gmId', 'Игры Mail.ru'], ['exId', 'EXE'], ['kgId', 'Kongregate'], ['rbId', 'RB'], ['mobId', 'мобильной версии']];

// Игрок (профиль или участник клана). Даты в ответе — сколько секунд прошло с события
export function parseUser(user = {}, statuses = null) {
	const clan = Number(user.clan_id) || 0;
	const parsed = {
		id: Number(user.id) || 0, // номер игрового профиля
		vkId: Number(user.vkId) || 0, // номер профиля ВКонтакте
		platforms: PLATFORMS.map(([key, title]) => ({ title, id: Number(user[key]) || 0 })).filter((item) => item.id),
		name: String(user.name ?? ''),
		lvl: Number(user.lvl) || 0,
		exp: Number(user.exp) || 0,
		hp: Number(user.hp) || 0, // здоровье
		dmg: Number(user.dmg) || 0, // урон
		def: Number(user.def) || 0, // защита
		date: [Number(user.bd) * 1000 || 0, Number(user.l_t) * 1000 || 0, clan ? Number(user.clan_d) * 1000 || 0 : 0], // [первый вход, последний вход, стаж в клане]
		location: Number(user.loc) || 0,
		at: Date.now(), // когда получен ответ: от этого момента отсчитываются даты
		clan, // номер клана
		rang: clan ? Number(user.clan_r) || 0 : 0, // ранг в клане
		avatar: '', // картинок персонажей у игры нет: аватарка из метки ника
	};
	parsed.name = parsed.name.replace(/\s/g, '').length ? parsed.name.trim() : `Player${parsed.id}`;
	if (statuses) {
		if (includes(statuses.nickBLOCK, parsed.vkId)) parsed.name = BAD_NAME;
		if (statuses.nickCUSTOM && Object.hasOwn(statuses.nickCUSTOM, parsed.vkId)) parsed.name = String(statuses.nickCUSTOM[parsed.vkId]);
		parsed.isVerified = includes(statuses.statusGREEN, parsed.vkId);
		parsed.isAdmin = includes(statuses.scriptADMIN, parsed.vkId);
		parsed.isBad = includes(statuses.statusRED, parsed.vkId) || includes(statuses.statusORANGE, parsed.vkId) || includes(statuses.statusYELLOW, parsed.vkId);
	}
	parsed.isLeader = parsed.rang === 1;
	parsed.isDeputy = parsed.rang === 2;
	parsed.tag = calcTag(parsed.name);
	return parsed;
}

function parseClan(data, statuses) {
	const clan = data.clan || {};
	const members = asArray(data.clanmmbrs?.u).map((user) => parseUser(user, statuses));
	return {
		id: Number(clan.id) || 0,
		name: String(clan.name ?? '').trim() || `Клан ${clan.id}`,
		lvl: Number(clan.lvl) || 0,
		exp: Number(clan.exp) || 0,
		size: Number(clan.mmbrs) || members.length, // участников по данным клана
		byRequest: Number(clan.invite) === 1, // вступление по заявке
		members,
		leader: members.find((user) => user.isLeader) || null,
	};
}

// При ошибке бросает LoadError с сообщением для блока
export class LoadError extends Error {}

// Статусы с сервера; последний удачный ответ хранится, и если сервер не ответил (перезапуск при выкладке, сбой), блок работает на нём
async function loadStatuses(signal) {
	const fresh = await getData(STATUSES_URL, { signal });
	if (fresh && typeof fresh === 'object' && fresh.api_id) {
		chrome.storage.local.set({ [STATUS_CACHE_KEY]: fresh }).catch(() => {});
		return fresh;
	}
	const saved = await chrome.storage.local.get(STATUS_CACHE_KEY).catch(() => ({}));
	return saved[STATUS_CACHE_KEY] ?? null;
}

// Загрузка всего, что показывает блок. onHint — подсказка о текущем шаге, signal — отмена загрузки, settings — какие разделы включены
export async function loadPlayer({ from, to, settings, onHint, signal }) {
	const fail = (message) => { throw new LoadError(message); };
	// Каждый шаг начинается с проверки: блок могли закрыть, пока ждали прошлый ответ, и новые запросы только тратили бы лимит игры
	const step = (text) => {
		if (signal?.aborted) fail('Загрузка отменена');
		onHint(text);
	};
	step('Получаем номер профиля');
	// Номер просматриваемого профиля (to) нельзя подменять номером того, кто смотрит: лучше ошибка, чем чужие данные. И наоборот:
	// from пуст у гостя, который не вошёл во ВКонтакте, и считать его владельцем профиля нельзя, иначе он увидел бы скрытого игрока
	if (!to) fail('Ошибка при получении номера профиля');
	step('Получаем статусы игроков');
	const status = await loadStatuses(signal);
	if (!status || typeof status !== 'object') fail('Ошибка при получении статусов');
	const isAdmin = includes(status.scriptADMIN, from);
	if (includes(status.statusBLOCK, from)) fail('Для вас доступ к скрипту ограничен');
	if (includes(status.statusINVISIBLE, to) && from !== to && !isAdmin) fail('Информация игрока скрыта');

	step('Получаем информацию игрока');
	const request = encodeURIComponent(`<data><u>${to}</u></data>`);
	const data = await getData(`${GAME_URL}game.php?api_uid=${status.api_vk_id}&api_type=vk&api_id=${status.api_id}&auth_key=${status.api_vk_auth_key}&f_data=${request}&i=7&UID=${status.api_vk_uid}`, { signal });
	// null — сбой запроса, строка — сообщение сервера, err_msg — ошибка в JSON (например, устаревшие ключи в статусах)
	if (data == null || typeof data === 'string' && data.trim() || data?.err_msg) fail('Ошибка при чтении данных персонажа');
	// Сервер всегда кладёт в ответ аккаунт из ключей (api_uid), а запрошенного игрока — только если он есть в игре:
	// берём строго того, чей vkId запрошен, иначе вместо незарегистрированного показали бы служебный аккаунт
	const user = asArray(data?.u).find((item) => Number(item?.vkId) === Number(to));
	if (!user) fail('Персонаж не зарегистрирован в игре');
	const profile = parseUser(user, status);

	let clan = false;
	if (profile.clan && (settings.showClan || settings.showClanPersonnel)) {
		if (status.clanBLOCK?.[profile.clan] === 'full' && !isAdmin) {
			clan = { hidden: true };
		} else {
			step('Получаем информацию клана');
			const clanData = await getData(`${GAME_URL}data_clan.php?id=${profile.clan}`, { wrap: true, signal });
			// клан не загрузился (сбой или клан распущен): характеристики игрока всё равно показываем
			clan = clanData?.clan ? parseClan(clanData, status) : { failed: true };
		}
	}

	const animate = status.statusAnimate?.[to];
	const guildBanner = profile.clan && status.statusGUILD?.[profile.clan];
	const banners = [
		...(animate?.href ? [{ image: animate.href }] : []),
		...(guildBanner && !includes(status.statusGUILD_ban, to) ? [{ image: guildBanner }] : []),
	];
	return {
		profile,
		clan,
		// Если версия расширения не совпадает с актуальной из файла статусов, первым объявлением сообщаем об этом
		statuses: { actions: [...outdatedVersion(status.scriptUPDATE), ...alertAction(status.Alert), ...(Array.isArray(status.actions) ? status.actions : [])], banners },
	};
}
