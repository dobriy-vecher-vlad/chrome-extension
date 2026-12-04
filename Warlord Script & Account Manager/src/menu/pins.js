// Закрепление «WARLORD: База Знаний» и Warlord Helper в левом меню vk.ru (только веб-версия на компьютере).
//
// Скрипт работает в мире страницы (world: MAIN в манифесте) с самого начала загрузки (document_start). Меню ВК рисует React по данным
// сервиса меню (ответ internal.getWebLeftMenu из кэша и с сервера), все данные проходят через его replaceSections. Скрипт ловит сервис
// при создании и подменяет replaceSections обёрткой: наши пункты попадают в данные до первого показа меню, сразу вместо заглушек
// загрузки. Так же подменяется setLeftMenu хранилища «left-menu-store» (им ВК кладёт меню после настроек и обновлений). Разметку
// страницы скрипт не трогает, пункты выглядят и работают как свои: группа первой в разделе сообществ, приложение первым в разделе
// приложений, раздела нет — создаётся перед разделом «admin» (баг-трекер), как его создал бы ВК.
//
// Перехват не удался (настроек или данных группы ещё нет, другая сборка ВК) — запасной путь: скрипт следит за меню и, если в нём не
// хватает наших пунктов, отдаёт ВК его же разделы с нашими пунктами через setLeftMenu.
//
// Настройки скрипту передаёт menu/relay.js (у мира страницы нет chrome.storage): атрибут data-warlord-pins у <html> и событие
// «warlord-pins». Последние настройки и данные группы скрипт запоминает в localStorage vk.ru, чтобы при следующей загрузке знать их
// сразу. Пункт, который человек уже закрепил сам в настройках меню ВК, не добавляется. Если устройство ВК не найдено (другая сборка,
// старое меню), скрипт молча ничего не делает.
import appIcon from '@vkontakte/icons/src/svg/20/services_outline_20.svg' with { type: 'text' };

(() => {
	// Скрипт на странице один: если стоят два расширения с ним (из каталога и собранное локально), работает тот, что пришёл первым.
	// Настройки ему тоже передаёт один relay.js, первый (см. relay.js): у двух расширений они могут расходиться, и тогда одна копия
	// добавляла бы пункт, а другая тут же убирала
	if (window.__warlordMenuPins) return;
	window.__warlordMenuPins = true;

	const GROUP_ID = 138604865;
	const APP_ID = 7787242;
	const WIKI_ID = `l_mgid${GROUP_ID}`;
	const HELPER_ID = `l_app${APP_ID}`;
	// Метка наших пунктов и созданных нами разделов: по ней они отличаются от закреплённых по-настоящему
	const MARK = 'warlord_pin';
	const METHOD = 'internal.getWebLeftMenu';
	const SETTINGS_ATTR = 'data-warlord-pins';
	const MENU = 'nav[class*="LeftMenu__leftMenu"]';
	const STORE_NAME = '"left-menu-store"';
	// Массивы, через которые приходят куски сборки ВК: людям достаётся то сборка rspack, то webpack (разные аккаунты видят разные)
	const CHUNK_GLOBALS = ['rspackChunkvk', 'webpackChunkvk'];
	const SETTINGS_CACHE = 'warlordPins';
	const GROUP_CACHE = 'warlordPinGroup';
	const GROUP_TTL = 86_400_000; // данные группы обновляются раз в сутки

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
	const toSettings = (value) => (value && typeof value === 'object' ? { wiki: value.wiki === true, helper: value.helper === true } : null);

	// настройки из relay.js, а пока их нет, последние известные
	let wanted = toSettings(readJson(document.documentElement?.getAttribute(SETTINGS_ATTR))) ?? toSettings(recall(SETTINGS_CACHE));
	let group = null; // { label, src, src2x, href, at } группы из API ВК
	let groupRequest = null;
	let store = null; // модуль «left-menu-store» (его setLeftMenu уже с обёрткой, если перехват удался)
	let watched = null; // меню, за которым следит наблюдатель
	let scheduled = false;
	let applied = []; // когда запасной путь менял меню: защита от зацикливания
	let pausedUntil = 0;

	const cachedGroup = recall(GROUP_CACHE);
	if (cachedGroup?.src) group = cachedGroup;

	// Название и аватарка группы из API ВК на странице
	const loadGroup = () => {
		if (groupRequest || (group && Date.now() - (group.at || 0) < GROUP_TTL)) return;
		if (typeof window.vkApi?.api !== 'function') return;
		groupRequest = Promise.resolve(window.vkApi.api('groups.getById', { group_ids: String(GROUP_ID) }))
			.then((response) => {
				const data = response?.groups?.[0];
				if (!data?.photo_50) return;
				group = { label: data.name, src: data.photo_50, src2x: data.photo_100 || '', href: `/${data.screen_name || `club${GROUP_ID}`}`, at: Date.now() };
				remember(GROUP_CACHE, group);
				schedule();
			})
			.catch(() => {});
	};

	const wikiItem = () => ({
		label: group.label,
		icon: { type: 'image', src: group.src, src2x: group.src2x, shape: 'round' },
		id: WIKI_ID,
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

	// Наш пункт первым в разделе; раздела нет — новый раздел перед первым из разделов, что идут после него у ВК (в данных сервиса
	// меню в конце ещё разделы подвала footer и legal)
	const pin = (sections, sectionId, item, before) => {
		const section = sections.find((entry) => entry.id === sectionId);
		if (section) {
			section.items = [item, ...section.items];
			return;
		}
		const index = sections.findIndex((entry) => before.includes(entry.id));
		sections.splice(index < 0 ? sections.length : index, 0, { id: sectionId, items: [item], [MARK]: true });
	};

	// Пункт уже в меню по-настоящему: по id или по ссылке (у группы /wiki.warlord или /club…, у приложения /app7787242…)
	const has = (sections, id, href) => sections.some((section) => section.items.some((item) => item.id === id || href.test(item.href || '')));
	const WIKI_HREF = /^\/(?:wiki\.warlord|club138604865|public138604865)(?:[/?#]|$)/;
	const HELPER_HREF = /^\/(?:games\/)?app7787242(?:[_/?#]|$)/;
	const ours = (sections) => sections.flatMap((section) => (section.items || []).filter((item) => item?.[MARK]).map((item) => `${section.id}:${item.id}`)).join();

	// Разделы меню по настройкам: без прежних наших пунктов и пустых созданных нами разделов, с нашими пунктами там, где их нет по-настоящему.
	// Исходные разделы не меняются (данные ВК бывают заморожены)
	const pinned = (sections) => {
		const next = sections
			.map((section) => ({ ...section, items: (section.items || []).filter((item) => !item?.[MARK]) }))
			.filter((section) => !(section[MARK] && !section.items.length));
		if (!wanted) return next;
		const wiki = wanted.wiki && !has(next, WIKI_ID, WIKI_HREF);
		if (wiki) loadGroup();
		if (wiki && group) pin(next, 'groups', wikiItem(), ['apps', 'admin', 'footer', 'legal']);
		if (wanted.helper && !has(next, HELPER_ID, HELPER_HREF)) pin(next, 'apps', helperItem(next), ['admin', 'footer', 'legal']);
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

	// Модуль хранилища из сборки (если перехват не удался): ищется по названию хранилища в исходнике и по набору функций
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
			for (const id of Object.keys(require.m)) {
				if (!String(require.m[id]).includes(STORE_NAME)) continue;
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
		if (!wanted) return;
		const nav = document.querySelector(MENU);
		if (!nav) return;
		if (watched !== nav) {
			observer.disconnect();
			observer.observe(nav, { childList: true, subtree: true });
			watched = nav;
		}
		const menu = readMenu(nav);
		const menuStore = menu && findStore();
		if (!menuStore) return;
		const next = pinned(menu.sections);
		if (ours(next) === ours(menu.sections)) return;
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

	trapService();
	CHUNK_GLOBALS.forEach(hookChunks);
	if (wanted?.wiki) loadGroup();
	window.addEventListener('warlord-pins', () => {
		const next = toSettings(readJson(document.documentElement.getAttribute(SETTINGS_ATTR)));
		if (!next) return;
		wanted = next;
		remember(SETTINGS_CACHE, next);
		// меню меняется по просьбе человека, а не из-за спора с кем-то: защита от зацикливания считает заново
		applied = [];
		pausedUntil = 0;
		schedule();
	});
	// меню может появиться позже или смениться целиком (переход без перезагрузки): проверка раз в 2 с, пока страница открыта
	setInterval(() => {
		if (document.querySelector(MENU) !== watched) schedule();
	}, 2000);
})();
