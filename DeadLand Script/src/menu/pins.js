// Закрепление сообществ проектов («WARLORD: База Знаний», «DEADLAND: База Знаний», «TIMETRAP: База Знаний») и Warlord Helper в левом
// меню vk.ru (только веб-версия на компьютере). Файл общий для расширений набора: Warlord Script & Account Manager, DeadLand Script и
// TimeTrap Script несут одну и ту же копию (правится сразу во всех трёх).
//
// Скрипт работает в мире страницы (world: MAIN в манифесте) с самого начала загрузки (document_start). Меню ВК рисует React по данным
// сервиса меню (ответ internal.getWebLeftMenu из кэша и с сервера), все данные проходят через его replaceSections. Скрипт ловит сервис
// при создании и подменяет replaceSections обёрткой: наши пункты попадают в данные до первого показа меню, сразу вместо заглушек
// загрузки. Так же подменяется setLeftMenu хранилища «left-menu-store» (им ВК кладёт меню после настроек и обновлений). Разметку
// страницы скрипт не трогает, пункты выглядят и работают как свои: группы первыми в разделе сообществ (WARLORD, DEADLAND, TIMETRAP),
// приложение первым в разделе приложений, раздела нет — создаётся перед разделом «admin» (баг-трекер), как его создал бы ВК.
//
// Перехват не удался (настроек или данных группы ещё нет, другая сборка ВК) — запасной путь: скрипт следит за меню и, если в нём не
// хватает наших пунктов, отдаёт ВК его же разделы с нашими пунктами через setLeftMenu.
//
// Мир страницы у всех расширений общий, поэтому скрипт на странице один на весь набор (флаг __warlordMenuPins): первая загрузившаяся
// копия закрепляет пункты за все расширения. Настройки ей передаёт menu/relay.js каждого расширения (у мира страницы нет
// chrome.storage): у <html> свой атрибут на расширение и общее событие «warlord-pins». Атрибуты:
//   data-warlord-pins — Warlord Script: { wiki, helper } (так было и в 4.1.5 и раньше, вид не меняется);
//   data-warlord-pins-<проект> — остальные: { wiki, group: короткое имя сообщества }.
// Последние настройки и данные групп скрипт запоминает в localStorage vk.ru, чтобы при следующей загрузке знать их сразу. Расширение
// удалили — его атрибут больше не появляется, и через несколько секунд после загрузки страницы его пункт убирается. Пункт, который
// человек уже закрепил сам в настройках меню ВК, не добавляется. Если устройство ВК не найдено (другая сборка, старое меню), скрипт
// молча ничего не делает.
import appIcon from '@vkontakte/icons/src/svg/20/services_outline_20.svg' with { type: 'text' };

(() => {
	// Скрипт на странице один на весь набор расширений (и на две копии одного расширения): работает тот, что пришёл первым.
	// Флаг тот же, что у Warlord Script 4.1.5 и раньше: две разные копии скрипта спорили бы за меню
	if (window.__warlordMenuPins) return;
	window.__warlordMenuPins = true;

	// Warlord Script передаёт настройки в прежнем виде, без сообщества: его сообщество скрипт знает сам
	const WARLORD = { attr: 'data-warlord-pins', group: 'wiki.warlord', groupId: 138604865 };
	// порядок сообществ в меню; сообщества других проектов (если появятся) встают следом
	const GROUP_ORDER = ['wiki.warlord', 'wiki.deadland', 'wiki.timetrap'];
	const APP_ID = 7787242;
	const HELPER_ID = `l_app${APP_ID}`;
	// Метка наших пунктов и созданных нами разделов: по ней они отличаются от закреплённых по-настоящему
	const MARK = 'warlord_pin';
	const METHOD = 'internal.getWebLeftMenu';
	const ATTR_PREFIX = `${WARLORD.attr}-`;
	// атрибуты-метки relay.js (кто из копий расширения передаёт настройки), не настройки
	const isRelayMark = (name) => name.endsWith('-relay');
	const MENU = 'nav[class*="LeftMenu__leftMenu"]';
	const STORE_NAME = '"left-menu-store"';
	// Массивы, через которые приходят куски сборки ВК: людям достаётся то сборка rspack, то webpack (разные аккаунты видят разные)
	const CHUNK_GLOBALS = ['rspackChunkvk', 'webpackChunkvk'];
	// localStorage: warlordPins — настройки Warlord Script (как раньше), warlordPins:<проект> — остальных;
	// warlordPinGroup — данные группы WARLORD (как раньше), warlordPinGroup:<короткое имя> — остальных
	const SETTINGS_CACHE = 'warlordPins';
	const GROUP_CACHE = 'warlordPinGroup';
	const GROUP_TTL = 86_400_000; // данные группы обновляются раз в сутки
	const FORGET_AFTER = 5000; // через столько после загрузки страницы забываются расширения, чьих настроек не пришло (их удалили)
	const SCREEN_NAME = /^[\w.]{2,64}$/;
	const settingsKey = (attr) => (attr === WARLORD.attr ? SETTINGS_CACHE : `${SETTINGS_CACHE}:${attr.slice(ATTR_PREFIX.length)}`);
	const attrOfKey = (key) => (key === SETTINGS_CACHE ? WARLORD.attr : `${ATTR_PREFIX}${key.slice(SETTINGS_CACHE.length + 1)}`);
	const groupKey = (name) => (name === WARLORD.group ? GROUP_CACHE : `${GROUP_CACHE}:${name}`);

	const readJson = (text) => {
		try {
			return JSON.parse(text);
		} catch {
			return null;
		}
	};
	const remember = (key, value) => {
		try {
			localStorage.setItem(key, JSON.stringify(value));
		} catch { /* хранилище недоступно */ }
	};
	const recall = (key) => {
		try {
			return readJson(localStorage.getItem(key));
		} catch {
			return null;
		}
	};
	// Настройки одного расширения: { wiki, helper, group } (group — короткое имя сообщества)
	const toSettings = (attr, value) => {
		if (!value || typeof value !== 'object') return null;
		if (attr === WARLORD.attr) return { wiki: value.wiki === true, helper: value.helper === true, group: WARLORD.group };
		if (!SCREEN_NAME.test(String(value.group))) return null;
		return { wiki: value.wiki === true, helper: false, group: String(value.group) };
	};
	const fromAttr = (attr) => toSettings(attr, readJson(document.documentElement?.getAttribute(attr)));

	// attr -> настройки: из relay.js, а пока их нет, последние известные
	const wanted = new Map();
	const seen = new Set(); // расширения, чьи настройки на этой странице пришли от relay.js
	try {
		for (let index = 0; index < localStorage.length; index++) {
			const key = localStorage.key(index);
			if (key !== SETTINGS_CACHE && !key?.startsWith(`${SETTINGS_CACHE}:`)) continue;
			const attr = attrOfKey(key);
			const value = toSettings(attr, recall(key));
			if (value) wanted.set(attr, value);
		}
	} catch { /* хранилище недоступно */ }
	const groups = new Map(); // короткое имя -> { id, label, src, src2x, href, at } из API ВК
	const groupRequests = new Set(); // группы, которые уже запрашивались на этой странице: одна попытка, как и раньше
	const checkedModules = new Map(CHUNK_GLOBALS.map((name) => [name, new Set()])); // модули сборки, в которых хранилища меню точно нет
	let store = null; // модуль «left-menu-store» (его setLeftMenu уже с обёрткой, если перехват удался)
	let watched = null; // меню, за которым следит наблюдатель
	let scheduled = false;
	let applied = []; // когда запасной путь менял меню: защита от зацикливания
	let pausedUntil = 0;

	const cachedGroup = (name) => {
		const value = recall(groupKey(name));
		if (!value?.src) return null;
		// данные группы WARLORD из 4.1.5 и раньше без id
		if (name === WARLORD.group) value.id ??= WARLORD.groupId;
		return Number(value.id) > 0 ? value : null;
	};
	const groupOf = (name) => {
		if (!groups.has(name)) groups.set(name, cachedGroup(name));
		return groups.get(name);
	};

	// Название и аватарка группы из API ВК на странице
	const loadGroup = (name) => {
		const group = groupOf(name);
		if (groupRequests.has(name) || (group && Date.now() - (group.at || 0) < GROUP_TTL)) return;
		if (typeof window.vkApi?.api !== 'function') return;
		groupRequests.add(name);
		Promise.resolve(window.vkApi.api('groups.getById', { group_ids: name }))
			.then((response) => {
				const data = response?.groups?.[0];
				if (!data?.photo_50 || !(Number(data.id) > 0)) return;
				const next = { id: Number(data.id), label: data.name, src: data.photo_50, src2x: data.photo_100 || '', href: `/${data.screen_name || `club${data.id}`}`, at: Date.now() };
				groups.set(name, next);
				remember(groupKey(name), next);
				schedule();
			})
			// неудача не повторяется до следующей загрузки страницы: иначе запрос шёл бы при каждом изменении меню
			.catch(() => {});
	};

	const wikiItem = (group) => ({
		label: group.label,
		icon: { type: 'image', src: group.src, src2x: group.src2x, shape: 'round' },
		id: `l_mgid${group.id}`,
		href: group.href,
		action: { type: 'nav_go', options_serialized: JSON.stringify({ noback: true, params: { _ref: 'left_nav' } }) },
		settings_type: 1,
		[MARK]: true,
	});

	// Ссылка как у приложений в меню ВК: /app<id>_<id страницы человека>?ref=left_nav. Id страницы — из ссылок других приложений
	// меню или из данных страницы ВК
	const helperItem = (sections) => {
		let owner = null;
		for (const section of sections) {
			for (const item of section.items) owner ??= /^\/app\d+_(\d+)/.exec(item.href || '')?.[1] ?? null;
		}
		owner ??= Number(window.vk?.id) > 0 ? String(window.vk.id) : null;
		return {
			label: 'Warlord Helper',
			icon: { type: 'raw', html: appIcon },
			id: HELPER_ID,
			href: `/app${APP_ID}${owner ? `_${owner}` : ''}?ref=left_nav`,
			action: { type: 'nav_go', options_serialized: JSON.stringify({ noback: true, params: { _ref: 'left_nav', ref: 'left_nav' } }) },
			settings_type: 2,
			[MARK]: true,
		};
	};

	// Наши пункты первыми в разделе; раздела нет — новый раздел перед первым из разделов, что идут после него у ВК (в данных сервиса
	// меню в конце ещё разделы подвала footer и legal)
	const pin = (sections, sectionId, items, before) => {
		if (!items.length) return;
		const section = sections.find((entry) => entry.id === sectionId);
		if (section) {
			section.items = [...items, ...section.items];
			return;
		}
		const index = sections.findIndex((entry) => before.includes(entry.id));
		sections.splice(index < 0 ? sections.length : index, 0, { id: sectionId, items, [MARK]: true });
	};

	// Пункт уже в меню по-настоящему: по id или по ссылке (у группы /wiki.warlord или /club…, у приложения /app7787242…)
	const has = (sections, id, href) => sections.some((section) => section.items.some((item) => item.id === id || href.test(item.href || '')));
	const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const groupHref = (name, id) => new RegExp(`^/(?:${escape(name)}${id ? `|club${id}|public${id}` : ''})(?:[/?#]|$)`, 'i');
	const HELPER_HREF = /^\/(?:games\/)?app7787242(?:[_/?#]|$)/;
	const order = (name) => {
		const index = GROUP_ORDER.indexOf(name);
		return index < 0 ? GROUP_ORDER.length : index;
	};
	const ours = (sections) => sections.flatMap((section) => (section.items || []).filter((item) => item?.[MARK]).map((item) => `${section.id}:${item.id}`)).join();

	// Разделы меню по настройкам: без прежних наших пунктов и пустых созданных нами разделов, с нашими пунктами там, где их нет по-настоящему.
	// Исходные разделы не меняются (данные ВК бывают заморожены)
	const pinned = (sections) => {
		const next = sections
			.map((section) => ({ ...section, items: (section.items || []).filter((item) => !item?.[MARK]) }))
			.filter((section) => !(section[MARK] && !section.items.length));
		const settings = [...wanted.values()];
		const names = [...new Set(settings.filter((value) => value.wiki).map((value) => value.group))]
			.sort((a, b) => order(a) - order(b) || a.localeCompare(b));
		const wikis = [];
		for (const name of names) {
			const group = groupOf(name);
			if (has(next, group ? `l_mgid${group.id}` : null, groupHref(name, group?.id))) continue;
			loadGroup(name);
			if (group) wikis.push(wikiItem(group));
		}
		pin(next, 'groups', wikis, ['apps', 'admin', 'footer', 'legal']);
		if (settings.some((value) => value.helper) && !has(next, HELPER_ID, HELPER_HREF)) {
			pin(next, 'apps', [helperItem(next)], ['admin', 'footer', 'legal']);
		}
		return next;
	};

	// Обёртка setLeftMenu: в ответ меню добавляются наши пункты
	const wrapSetLeftMenu = (original) => function setLeftMenu(event) {
		let next = event;
		try {
			if (event?.method === METHOD && Array.isArray(event.response?.sections)) {
				next = { ...event, response: { ...event.response, sections: pinned(event.response.sections) } };
			}
		} catch {
			next = event;
		}
		return original.call(this, next);
	};

	// Модуль хранилища: функции модуль объявляет через __webpack_require__.d(exports, getters, values), setLeftMenu — в values.
	// На время выполнения модуля d подменяется, и вместо setLeftMenu в exports попадает обёртка
	const wrapFactory = (factory) => function (module, exports, require) {
		const define = require?.d;
		if (typeof define !== 'function') return factory.call(this, module, exports, require);
		require.d = function (target, getters, values) {
			try {
				if (typeof values?.setLeftMenu === 'function') values = { ...values, setLeftMenu: wrapSetLeftMenu(values.setLeftMenu) };
				if (typeof getters?.setLeftMenu === 'function') {
					const getter = getters.setLeftMenu;
					let wrapped = null;
					getters = { ...getters, setLeftMenu: () => (wrapped ??= wrapSetLeftMenu(getter())) };
				}
			} catch { /* не наш вид объявления: модуль как есть */ }
			return define.call(this, target, getters, values);
		};
		try {
			return factory.call(this, module, exports, require);
		} finally {
			require.d = define;
			if (typeof module?.exports?.setLeftMenu === 'function') store = module.exports;
		}
	};

	// Сервис меню: первые данные (из кэша и с сервера) он кладёт в себя сам, мимо setLeftMenu, и все данные меню проходят через его
	// replaceSections({ sections }). У класса сервиса replaceSections подменяется обёрткой
	const wrapService = (proto) => {
		const original = proto?.replaceSections;
		if (typeof original !== 'function' || original.__warlordPins) return;
		const replaceSections = function (response) {
			let next = response;
			try {
				if (Array.isArray(response?.sections)) next = { ...response, sections: pinned(response.sections) };
			} catch {
				next = response;
			}
			return original.call(this, next);
		};
		replaceSections.__warlordPins = true;
		proto.replaceSections = replaceSections;
	};

	// Сервис лежит в основном файле сборки, не в кусках, поэтому ловится при создании: конструктор присваивает себе loadSectionsPromise.
	// На это время у Object.prototype стоит свойство-ловушка с этим именем: присваивание доходит до неё, она кладёт значение в сам объект
	// как обычное свойство и, если у объекта есть replaceSections, подменяет его у класса. После этого ловушка снимается
	const SERVICE_FIELD = 'loadSectionsPromise';
	const trapService = () => {
		if (Object.prototype.hasOwnProperty(SERVICE_FIELD)) return;
		const release = () => {
			try {
				delete Object.prototype[SERVICE_FIELD];
			} catch { /* уже снята */ }
		};
		try {
			Object.defineProperty(Object.prototype, SERVICE_FIELD, {
				configurable: true,
				get: () => undefined,
				set(value) {
					Object.defineProperty(this, SERVICE_FIELD, { value, writable: true, enumerable: true, configurable: true });
					if (typeof this.replaceSections !== 'function' || typeof this.setSections !== 'function') return;
					release();
					try {
						wrapService(Object.getPrototypeOf(this));
					} catch { /* сервис как есть */ }
				},
			});
			// сервис так и не создался (другое меню): ловушка не нужна
			setTimeout(release, 30_000);
		} catch { /* остаётся запасной путь */ }
	};

	const patchChunk = (chunk) => {
		try {
			const modules = chunk?.[1];
			if (!modules || typeof modules !== 'object') return;
			for (const id of Object.keys(modules)) {
				const factory = modules[id];
				if (typeof factory !== 'function') continue;
				if (Function.prototype.toString.call(factory).includes(STORE_NAME)) modules[id] = wrapFactory(factory);
			}
		} catch { /* кусок сборки как есть */ }
	};

	// Куски сборки ВК (rspack) приходят через self.rspackChunkvk.push. Загрузчик сборки, появившись, берёт текущий push как «родительский»
	// и ставит свой: свойство push у массива — пара getter/setter, наш push смотрит каждый кусок, потом отдаёт его загрузчику. Загрузчик в
	// конце зовёт «родительский» push, то есть наш: тут кусок просто кладётся в массив
	const hookChunks = (name) => {
		if (self[name] !== undefined) {
			// скрипт опоздал (сборка уже загружена): модуль не перехватить, остаётся запасной путь
			return;
		}
		const chunks = [];
		let loader = null;
		let depth = 0;
		const push = function (...items) {
			items.forEach(patchChunk);
			if (!loader || depth) return Array.prototype.push.apply(chunks, items);
			depth++;
			try {
				return loader.apply(this, items);
			} finally {
				depth--;
			}
		};
		try {
			Object.defineProperty(chunks, 'push', {
				configurable: true,
				get: () => push,
				set: (value) => {
					loader = typeof value === 'function' ? value : null;
				},
			});
			self[name] = chunks;
		} catch { /* не вышло: остаётся запасной путь */ }
	};

	// Модуль хранилища из сборки (если перехват не удался): ищется по названию хранилища в исходнике и по набору функций.
	// Исходник каждого модуля просматривается один раз: их тысячи, а поиск повторяется при изменениях меню
	const findStore = () => {
		if (store) return store;
		for (const name of CHUNK_GLOBALS) {
			const chunks = self[name];
			if (!Array.isArray(chunks)) continue;
			let require = null;
			try {
				chunks.push([[Symbol('warlord-pins')], {}, (value) => { require = value; }]);
			} catch { /* загрузчик сборки отказал */ }
			if (!require?.m) continue;
			const checked = checkedModules.get(name);
			for (const id of Object.keys(require.m)) {
				if (checked.has(id)) continue;
				if (!String(require.m[id]).includes(STORE_NAME)) {
					checked.add(id);
					continue;
				}
				try {
					const exports = require(id);
					if (typeof exports?.setLeftMenu === 'function') return (store = exports);
				} catch { /* не тот модуль */ }
			}
		}
		return null;
	};

	// Состояние меню, которое сейчас нарисовано: объект компонента меню с разделами и разделами подвала (их событие тоже перезаписывает)
	const readMenu = (nav) => {
		const key = Object.keys(nav).find((name) => name.startsWith('__reactFiber'));
		const holds = (value) => value && typeof value === 'object' && Array.isArray(value.sections) && Array.isArray(value.footerSections);
		for (let fiber = key && nav[key], depth = 0; fiber && depth < 20; fiber = fiber.return, depth++) {
			if (holds(fiber.memoizedProps)) return fiber.memoizedProps;
			for (let hook = fiber.memoizedState, index = 0; hook && typeof hook === 'object' && index < 30; hook = hook.next, index++) {
				if (holds(hook.memoizedState)) return hook.memoizedState;
			}
		}
		return null;
	};

	// Запасной путь: в нарисованном меню не то, что по настройкам, — отдаём ВК его же разделы с нашими пунктами
	const apply = () => {
		scheduled = false;
		const nav = document.querySelector(MENU);
		if (!nav) return;
		if (watched !== nav) {
			observer.disconnect();
			observer.observe(nav, { childList: true, subtree: true });
			watched = nav;
		}
		const menu = readMenu(nav);
		if (!menu) return;
		const next = pinned(menu.sections);
		if (ours(next) === ours(menu.sections)) return;
		const menuStore = findStore();
		if (!menuStore) return;
		// Меню раз за разом теряет наши пункты сразу после того, как мы их поставили: с ним спорит кто-то ещё (другое расширение,
		// изменения ВК). Чтобы не перерисовывать меню без конца, запасной путь замолкает на минуту
		const now = Date.now();
		if (now < pausedUntil) return;
		applied = applied.filter((time) => now - time < 10_000);
		if (applied.length >= 5) {
			pausedUntil = now + 60_000;
			applied = [];
			return;
		}
		applied.push(now);
		try {
			menuStore.setLeftMenu({ method: METHOD, response: { sections: [...next, ...menu.footerSections] } });
		} catch { /* ВК поменял хранилище: меню остаётся как есть */ }
	};

	function schedule() {
		if (scheduled) return;
		scheduled = true;
		setTimeout(apply, 100);
	}

	const observer = new MutationObserver(schedule);

	// Настройки из атрибутов relay.js: всех расширений, что уже передали свои
	const readAttributes = () => {
		let changed = false;
		for (const { name } of [...(document.documentElement?.attributes || [])]) {
			if ((name !== WARLORD.attr && !name.startsWith(ATTR_PREFIX)) || isRelayMark(name)) continue;
			const next = fromAttr(name);
			if (!next) continue;
			seen.add(name);
			if (JSON.stringify(wanted.get(name)) === JSON.stringify(next)) continue;
			wanted.set(name, next);
			remember(settingsKey(name), next);
			changed = true;
		}
		return changed;
	};

	// Расширения, чьих настроек так и не пришло, удалены или выключены: их пункты убираются
	const forgetMissing = () => {
		let changed = false;
		for (const attr of [...wanted.keys()]) {
			if (seen.has(attr)) continue;
			wanted.delete(attr);
			try {
				localStorage.removeItem(settingsKey(attr));
			} catch { /* хранилище недоступно */ }
			changed = true;
		}
		if (changed) schedule();
	};

	trapService();
	CHUNK_GLOBALS.forEach(hookChunks);
	readAttributes();
	for (const value of wanted.values()) if (value.wiki) loadGroup(value.group);
	window.addEventListener('warlord-pins', () => {
		if (!readAttributes()) return;
		// меню меняется по просьбе человека, а не из-за спора с кем-то: защита от зацикливания считает заново
		applied = [];
		pausedUntil = 0;
		schedule();
	});
	setTimeout(forgetMissing, FORGET_AFTER);
	// меню может появиться позже или смениться целиком (переход без перезагрузки): проверка раз в 2 с, пока страница открыта
	setInterval(() => {
		if (document.querySelector(MENU) !== watched) schedule();
	}, 2000);
})();
