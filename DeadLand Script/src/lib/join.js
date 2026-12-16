// Блоки соседних расширений набора (Warlord Script, DeadLand Script, TimeTrap Script) на одной странице профиля складываются в один:
// между ними разделитель, у верхнего нет скругления снизу и отступа под ним, у нижнего нет скругления сверху. Каждое расширение
// работает и одно, и рядом с другими, и порядок блоков любой (кто встал позже, тот выше).
//
// Блок, который умеет стыковаться, помечен атрибутом data-warlord-join. Каждое расширение вставляет в страницу свой стиль, который
// описывает только его собственный блок: есть помеченный сосед сверху или снизу — блоку задаются переменные стыка (--warlord-join-*),
// они проходят внутрь Shadow DOM, и уже там styles.css меняет скругления, обводку и показывает разделитель. Общего стиля на всех нет:
// версии расширений расходятся, и устаревший общий стиль решал бы за всех. Блоки без метки (старые версии) остаются отдельными.
export const JOIN_ATTR = 'data-warlord-join';

// Стиль стыка для блока с этим id. Возвращает { ensure, remove }: ensure возвращает стиль, если страница его убрала
export function joinStyle(hostId) {
	const id = `${hostId}-join`;
	const self = `#${hostId}[${JOIN_ATTR}]`;
	const install = () => {
		if (document.getElementById(id)) return;
		const style = document.createElement('style');
		style.id = id;
		style.textContent = `${self}:has(+[${JOIN_ATTR}]){margin-bottom:0;--warlord-join-bottom-radius:0px;--warlord-join-bottom-edge:-2px}`
			+ `[${JOIN_ATTR}]+${self}{--warlord-join-top-radius:0px;--warlord-join-top-edge:-2px;--warlord-join-separator:block}`;
		(document.head || document.documentElement).append(style);
	};
	install();
	return { ensure: install, remove: () => document.getElementById(id)?.remove() };
}
