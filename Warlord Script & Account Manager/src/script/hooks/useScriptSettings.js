import { useCallback, useEffect, useRef, useState } from 'react';
import { loadSettings, normalize, onSettingsChanged, patchSettings } from '../lib/settings.js';

// Настройки Warlord Script: null, пока не загружены. update(поля) сразу сохраняет изменения.
// Изменения из других вкладок подхватываются сами (так же, как в account_manager/hooks/useSettings.js).
export function useScriptSettings() {
	const [settings, setSettings] = useState(null);
	const current = useRef(null); // актуальное значение для update: запись в хранилище не должна жить внутри функции setState
	const written = useRef([]); // что мы сами записали и ещё не получили обратно событием хранилища
	const queue = useRef(Promise.resolve()); // записи по очереди: каждая читает хранилище уже после предыдущей

	const apply = useCallback((next) => {
		current.current = next;
		setSettings(next);
	}, []);

	useEffect(() => {
		let alive = true;
		loadSettings().then((loaded) => {
			if (!alive) return;
			// событие из другой вкладки могло прийти раньше загрузки: тогда в current уже свежее значение
			if (!current.current) apply(loaded);
		});
		// Своя запись возвращается событием. Промежуточные свои записи пропускаем (иначе при быстрых нажатиях настройка
		// мигала бы назад), а последнюю применяем, если она отличается: в неё могли войти изменения другой вкладки.
		const off = onSettingsChanged((value) => {
			if (!alive) return;
			const json = JSON.stringify(value);
			const own = written.current.indexOf(json);
			if (own >= 0) {
				written.current.splice(own, 1); // убираем только вернувшуюся запись: порядок событий не гарантирован
				if (written.current.length) return;
			} else {
				written.current = [];
			}
			if (json !== JSON.stringify(current.current)) apply(value);
		});
		return () => {
			alive = false;
			off();
		};
	}, [apply]);

	const update = useCallback((fields) => {
		// до загрузки менять нечего: иначе в хранилище ушёл бы объект из одного поля, а остальное сбросилось бы на значения по умолчанию
		if (!current.current) return;
		apply(normalize({ ...current.current, ...fields }));
		// в хранилище пишем только изменённые поля поверх того, что там лежит сейчас: настройки, изменённые в другой вкладке, остаются
		queue.current = queue.current.then(() => patchSettings(fields, (value) => {
			written.current = [...written.current, JSON.stringify(value)].slice(-50);
		}));
	}, [apply]);

	return [settings, update];
}
