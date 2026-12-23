import { useCallback, useEffect, useRef, useState } from 'react';
import { checkCredentials, loadGameStats, loadPreview, loadVkProfiles } from '../lib/gameApi.js';
import { ACCOUNT_MANAGER_SETTINGS_KEY, ACCOUNTS_KEY, IMAGE_CACHE_PREFIX, PANEL_BACKGROUND_IMAGE_KEY } from '../../shared/lib/storageKeys.js';
import { isSeparator, loadAccounts, newSeparator, onAccountsChanged, saveAccounts, toStored } from '../lib/storage.js';
import { parseSrc, patchSrc } from '../lib/gameFrameSrc.js';
import { readProfileHash, writeProfileHash } from '../lib/profileHash.js';
import { getGameFrame } from './useGameFrame.js';

// Список в том виде, в каком его сравнивают: поля в одном порядке. chrome.storage возвращает ключи по алфавиту, поэтому строки
// из хранилища и из памяти напрямую никогда не совпали бы
const serialize = (value) => JSON.stringify((Array.isArray(value) ? value : []).filter(Boolean).map(toStored));

// Список аккаунтов, текущий аккаунт и все действия над ними.
// gameData — нужны ли данные игры (ник и/или игровая аватарка в строках), vkPhotos — нужны ли фото из ВК (аватарка «ВКонтакте»).
// Что не показывается, то и не запрашивается: без игровых данных не нужны запросы к игре (по запросу на каждый сервер), без фото
// в ответе ВК нет фото, а имена запрашиваются только у аккаунтов без собственного названия.
export function useAccounts({ gameData = true, vkPhotos = true } = {}) {
	const [accounts, setAccounts] = useState([]);
	const [ready, setReady] = useState(false);
	const [currentId, setCurrentId] = useState(null);
	const [ownId, setOwnId] = useState(null); // аккаунт, под которым открыт сам ВК
	const [token, setToken] = useState(''); // токен родного аккаунта для запросов к VK API
	// Ошибка смены аккаунта: { id, text } или null. Объект с новым id на каждую ошибку, а не строка: две одинаковые ошибки
	// подряд дали бы ту же строку, состояние не изменилось бы, и уведомление второй раз не показалось бы
	const [notice, setNotice] = useState(null);
	// пока не завершилось первое обновление данных за эту загрузку страницы, у аккаунтов без кэша показываем скелетон
	const [refreshed, setRefreshed] = useState(false);

	const list = useRef([]); // актуальный список для асинхронных операций
	const session = useRef(null); // { id, authKey, token } родного аккаунта, живёт только в памяти
	const appliedSrc = useRef(null); // src, выставленный нами, чтобы отличать его от родного
	const options = useRef({ gameData, vkPhotos });
	options.current = { gameData, vkPhotos };
	const restored = useRef(false); // восстановление аккаунта из #profile= после загрузки страницы уже выполнено
	const restoreId = useRef(null); // аккаунт из адреса, который нужно удерживать, пока идёт окно восстановления
	const restoreUntil = useRef(0);
	const restoring = useRef(false); // переключение сделано самим восстановлением, а не пользователем
	const [nativeTick, setNativeTick] = useState(0); // растёт, когда ВК выставил фрейму родной адрес в окне восстановления
	const written = useRef([]); // свои записи, которые ещё не вернулись событием хранилища
	const saved = useRef(null); // что сейчас лежит в хранилище, насколько мы знаем: то же самое повторно не пишем
	const revision = useRef(0); // растёт с каждой своей записью: по ней видно, что список изменился, пока читалось хранилище
	const clearing = useRef(false);
	const refreshing = useRef(false);
	const refreshAgain = useRef(false);

	const commit = useCallback((next, persist = true) => {
		list.current = next;
		setAccounts(next);
		if (!persist) return;
		const json = serialize(next);
		if (json === saved.current) return; // запись того же значения события не даёт, и ждать её возвращения нельзя
		saved.current = json;
		written.current = [...written.current, json].slice(-50);
		revision.current += 1;
		saveAccounts(next);
	}, []);

	const patch = useCallback((id, fields) => {
		commit(list.current.map((a) => (a.id === id ? { ...a, ...fields } : a)));
	}, [commit]);

	const reload = useCallback(async () => {
		let stored;
		let started;
		do { // пока читали, список изменили здесь: прочитанное уже устарело
			started = revision.current;
			stored = await loadAccounts();
		} while (started !== revision.current);
		saved.current = serialize(stored);
		const previous = new Map(list.current.map((a) => [a.id, a]));
		commit(stored.map((a) => ({ ...a, missing: previous.get(a.id)?.missing, dmg: previous.get(a.id)?.dmg, hp: previous.get(a.id)?.hp, servers: previous.get(a.id)?.servers })), false);
	}, [commit]);

	useEffect(() => {
		reload().then(() => setReady(true));
		// Своя же запись возвращается событием, и перечитывать её нельзя: между двумя быстрыми записями это откатило бы
		// список к промежуточному виду, и следующая запись затёрла бы свежие данные. Перечитываем только чужие изменения.
		return onAccountsChanged((value) => {
			const json = serialize(value);
			const own = written.current.indexOf(json);
			if (own >= 0) {
				written.current.splice(own, 1);
				return;
			}
			if (clearing.current) return; // идёт очистка: промежуточное «пусто» из хранилища не должно затереть оставленный аккаунт
			saved.current = json;
			reload();
		});
	}, [reload]);

	// Имя и аватар из ВК, ник и статы из игры. На всё про всех аккаунтов уходит несколько запросов,
	// а не по запросу на аккаунт: ВК отдаёт профили пачкой, игра — списком «друзей» (см. loadGameStats).
	const refreshAll = useCallback(async () => {
		if (refreshing.current) {
			refreshAgain.current = true;
			return;
		}
		const current = session.current;
		if (!current || !list.current.some((a) => !isSeparator(a))) {
			setRefreshed(true);
			return;
		}
		refreshing.current = true;
		try {
			do {
				refreshAgain.current = false;
				const { gameData: wantGame, vkPhotos: wantPhotos } = options.current;
				const ids = list.current.filter((a) => !isSeparator(a)).map((a) => a.id);
				// ВК: аватарки нужны всем, имена только тем, у кого нет своего названия
				const vkIds = wantPhotos ? ids : list.current.filter((a) => !isSeparator(a) && !a.label).map((a) => a.id);
				// ВК и игра отвечают независимо: каждый результат применяем, как только он пришёл, а не ждём обоих
				const vkDone = !vkIds.length ? Promise.resolve() : loadVkProfiles(vkIds, current.token, wantPhotos).then((users) => {
					const vk = new Map(users.map((u) => {
						const name = `${u.first_name} ${u.last_name}`.trim();
						return [u.id, wantPhotos ? { name, photo: u.photo_100 } : { name }];
					}));
					commit(list.current.map((account) => (vk.has(account.id) ? { ...account, ...vk.get(account.id) } : account)));
				});
				const gameDone = !wantGame ? Promise.resolve() : loadGameStats(current, ids).then((stats) => {
					if (!stats) return;
					commit(list.current.map((account) => {
						const game = stats.found.get(account.id);
						// servers — профили на каждом сервере; живут только в памяти (в хранилище не пишутся, см. toStored)
						if (game) return { ...account, nick: game.nick, aid: game.avatar, dmg: game.dmg, hp: game.hp, missing: false, servers: stats.byServer.get(account.id) };
						if (stats.missing.includes(account.id)) return { ...account, missing: true };
						return account;
					}));
				});
				await Promise.all([vkDone, gameDone]);
			} while (refreshAgain.current);
		} finally {
			refreshing.current = false;
			setRefreshed(true);
		}
	}, [commit]);

	// Ники, игровую аватарку или фото ВК включили: недостающие данные подгружаем сразу, не дожидаясь следующей загрузки страницы
	const firstOptions = useRef(true);
	useEffect(() => {
		if (firstOptions.current) {
			firstOptions.current = false;
			return;
		}
		refreshAll();
	}, [gameData, vkPhotos, refreshAll]);

	// запасной выход: если данные так и не пришли (нет сессии, сеть), скелетон не висит вечно
	useEffect(() => {
		const timer = setTimeout(() => setRefreshed(true), 8000);
		return () => clearTimeout(timer);
	}, []);

	// Вызывается при каждом новом src фрейма игры.
	const onFrameSrc = useCallback((src) => {
		const params = parseSrc(src);
		if (!params.viewer_id || !params.auth_key) return;
		const id = Number(params.viewer_id);
		setCurrentId(id);
		if (src === appliedSrc.current) return; // это наша подмена, а не родной адрес
		// Игра загрузилась под своим аккаунтом: в адресе выбранного нет. Исключение — окно восстановления после загрузки страницы:
		// ВК в первые секунды может пересоздать фрейм уже после нашей подмены, тогда подмену нужно применить ещё раз.
		const inRestoreWindow = restoreId.current !== null && Date.now() < restoreUntil.current;
		if (inRestoreWindow) setNativeTick((tick) => tick + 1);
		else if (restored.current) writeProfileHash(null);
		session.current = { id, authKey: params.auth_key, token: params.access_token || '' };
		setOwnId(id);
		setToken(session.current.token);
		const known = list.current.some((a) => a.id === id);
		commit(known
			? list.current.map((a) => (a.id === id ? { ...a, authKey: params.auth_key } : a))
			: [{ id, authKey: params.auth_key }, ...list.current]);
		refreshAll();
	}, [commit, refreshAll]);

	const switchTo = useCallback((account) => {
		const frame = getGameFrame();
		if (!frame) return false;
		const src = frame.getAttribute('src') || '';
		// нажатие на текущий аккаунт обновляет игру: тот же адрес назначается фрейму заново, и он загружается ещё раз
		if (account.id === currentId) {
			if (!src) return false;
			frame.setAttribute('src', src);
			return 'reloaded';
		}
		if (!restoring.current) restoreId.current = null; // пользователь выбрал сам: восстановление больше не нужно
		const params = parseSrc(src);
		if (!('auth_key' in params) || !('viewer_id' in params)) {
			setNotice({ id: Date.now() + Math.random(), text: 'Не удалось сменить профиль, в адресе игры нет нужных параметров' });
			return false;
		}
		const values = { auth_key: account.authKey, viewer_id: String(account.id) };
		if ('user_id' in params) values.user_id = String(account.id);
		const next = patchSrc(src, values);
		appliedSrc.current = next;
		setNotice(null);
		setCurrentId(account.id);
		frame.setAttribute('src', next);
		writeProfileHash(account.id === session.current?.id ? null : account.id);
		return true; // true — аккаунт сменён (игра перезагружается), 'reloaded' — игра обновлена под тем же аккаунтом
	}, [currentId]);
	// Восстановление ниже вызывает switchTo через ref: сама функция меняется вместе с currentId, и эффект с ней в зависимостях
	// срабатывал бы второй раз после собственного же переключения, а фрейм игры получал бы адрес дважды (игра грузилась дважды)
	const switchToRef = useRef(switchTo);
	switchToRef.current = switchTo;

	// После загрузки страницы: если в адресе есть #profile=<id> и такой аккаунт в списке, сразу включаем его.
	// Игра при этом сначала загрузится под своим аккаунтом, потом перезагрузится под выбранным.
	useEffect(() => {
		if (ownId === null || restored.current) return;
		restored.current = true;
		const id = readProfileHash();
		if (id === null) return;
		const account = list.current.find((a) => !isSeparator(a) && a.id === id);
		if (!account || id === ownId) {
			writeProfileHash(null);
			return;
		}
		restoreId.current = id;
		restoreUntil.current = Date.now() + 15000;
		restoring.current = true;
		switchToRef.current(account);
		restoring.current = false;
	}, [ownId]);

	// ВК пересоздал фрейм с родным адресом в окне восстановления: включаем нужный аккаунт ещё раз
	useEffect(() => {
		if (!nativeTick || restoreId.current === null || Date.now() >= restoreUntil.current) return;
		const account = list.current.find((a) => !isSeparator(a) && a.id === restoreId.current);
		if (!account || account.id === ownId) return;
		restoring.current = true;
		switchToRef.current(account);
		restoring.current = false;
	}, [nativeTick, ownId]);

	// Возвращает текст ошибки или null, если аккаунт добавлен. server — сервер, уже найденный окном (чтобы не спрашивать хаб ещё раз).
	const add = useCallback(async ({ id, authKey, label, server }) => {
		if (list.current.some((a) => a.id === id)) return 'Профиль уже есть в списке';
		const result = await checkCredentials(id, authKey, server);
		if (result.error) return result.error;
		commit([...list.current, { id, authKey, label: label || undefined }]);
		refreshAll();
		return null;
	}, [commit, refreshAll]);

	// Правка настроек аккаунта. Новый ключ проверяем так же, как при добавлении.
	const update = useCallback(async (id, { authKey, label }) => {
		const account = list.current.find((a) => a.id === id);
		if (!account) return 'Профиль не найден';
		if (authKey !== account.authKey) {
			const result = await checkCredentials(id, authKey);
			if (result.error) return result.error;
		}
		patch(id, { authKey, label: label || undefined });
		refreshAll();
		return null;
	}, [patch, refreshAll]);

	// Импорт списком (файл или старое расширение). Новые аккаунты добавляются в конец, у уже имеющихся при пустом
	// названии подставляется название из импорта; ключи существующих не трогаем (их проверили раньше).
	// Разделитель из файла (item.separator) добавляется, только если перед ним в этом импорте добавлен новый аккаунт:
	// в пустой список приходит весь порядок, а в уже заполненный разделители не дублируются.
	// Ключи при импорте не проверяются запросом к серверу: ключ постоянный, а пачка запросов упёрлась бы в лимит игры.
	const importAccounts = useCallback((items) => {
		const next = [...list.current];
		let added = 0;
		let existing = 0;
		let changed = false;
		let afterNew = false; // предыдущая строка импорта добавила новый аккаунт
		for (const item of items) {
			if (item.separator) {
				if (afterNew && !isSeparator(next[next.length - 1])) {
					next.push(newSeparator());
					changed = true;
				}
				afterNew = false;
				continue;
			}
			const { id, authKey, label } = item;
			const index = next.findIndex((a) => a.id === id);
			if (index < 0) {
				next.push({ id, authKey, label: label || undefined });
				added += 1;
				afterNew = true;
			} else {
				existing += 1;
				afterNew = false;
				if (label && !next[index].label) {
					next[index] = { ...next[index], label };
					changed = true;
				}
			}
		}
		if (added || changed) commit(next);
		if (added) refreshAll();
		return { added, existing };
	}, [commit, refreshAll]);

	const addSeparator = useCallback(() => {
		commit([...list.current, newSeparator()]);
	}, [commit]);

	// Перестановка (перетаскивание в окне настроек): порядок хранится и применяется в колонке сразу
	const reorder = useCallback((from, to) => {
		if (from === to || from < 0 || to < 0 || from >= list.current.length || to >= list.current.length) return;
		const next = [...list.current];
		const [moved] = next.splice(from, 1);
		next.splice(to, 0, moved);
		commit(next);
	}, [commit]);

	const remove = useCallback((id) => {
		commit(list.current.filter((a) => a.id !== id));
	}, [commit]);

	// Очистка только списка аккаунтов (название, порядок, разделители). Аккаунт, под которым открыт сам ВК, остаётся по той же
	// причине, что и в clearAll
	const clearAccounts = useCallback(() => {
		const own = session.current;
		commit(own ? [{ id: own.id, authKey: own.authKey }] : []);
		refreshAll();
	}, [commit, refreshAll]);

	// Очистка данных панели аккаунтов (аккаунты, её настройки, картинка фона, кэш картинок). Ключи перечислены явно, а не
	// «всё, кроме»: в том же хранилище лежат логины и пароли игры (gameAuth, gameAuthIgnored) и настройки Warlord Script,
	// и очистка панели не должна их стирать. Отметки о переносе из старого расширения тоже остаются, иначе при следующей загрузке
	// игры оттуда вернулись бы только что удалённые профили. Аккаунт, под которым открыт сам ВК, остаётся: он берётся из адреса игры
	// и появился бы снова при следующей загрузке страницы.
	const clearAll = useCallback(async () => {
		clearing.current = true;
		try {
			const images = Object.keys(await chrome.storage.local.get(null)).filter((key) => key.startsWith(IMAGE_CACHE_PREFIX));
			await chrome.storage.local.remove([ACCOUNTS_KEY, ACCOUNT_MANAGER_SETTINGS_KEY, PANEL_BACKGROUND_IMAGE_KEY, ...images]);
		} catch { /* расширение перезагружено */ }
		saved.current = null; // список из хранилища удалён: оставшийся аккаунт нужно записать, даже если он был единственным
		const own = session.current;
		commit(own ? [{ id: own.id, authKey: own.authKey }] : []);
		setTimeout(() => { clearing.current = false; }, 300); // события хранилища о самой очистке придут чуть позже
		refreshAll();
	}, [commit, refreshAll]);

	// Превью профиля для окна добавления и редактирования
	const preview = useCallback((id) => loadPreview(id, session.current?.token || ''), []);

	return { accounts, ready, loading: !refreshed, currentId, ownId, token, notice, onFrameSrc, switchTo, add, update, remove, reorder, importAccounts, addSeparator, clearAccounts, clearAll, preview };
}
