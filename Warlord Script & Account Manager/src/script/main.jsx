import { createRoot } from 'react-dom/client';
import { watchDom } from '../shared/lib/domObserver.js';
import { ScriptBlock } from './components/ScriptBlock.jsx';
import { createLayer, getStyles, readTokens } from './lib/pageHost.js';
import { reportError } from '../shared/components/ErrorBoundary.jsx';
import { JOIN_ATTR, joinStyle } from './lib/join.js';
import { hideOlder, isOwn, mark, yields } from '../shared/lib/copies.js';

// Warlord Script: блок характеристик игрока на странице профиля vk.ru. Скрипт подставляет background, когда probe.js увидел профиль.
// ВК — SPA: колонка профиля может исчезнуть и появиться снова (другой профиль), поэтому блок следит за страницей:
// появилась колонка — вставляем блок первым в неё, ушли с профиля или перешли на другой — убираем и вставляем заново.

const HOST_ID = 'warlord-script-host';
const LAYER_ID = 'warlord-script-layer';
const COPIES = `#${HOST_ID}, #${LAYER_ID}`;

const findColumn = () => document.querySelector('#page_body .Profile__column');

let instance = null; // { host, layerHost, root, column, path }
let join = null; // стиль стыка с блоками соседних расширений (см. lib/join.js)
let older = null; // стиль, прячущий блоки младших копий расширения (см. shared/lib/copies.js)

function unmount() {
	if (!instance) return;
	instance.root.unmount();
	instance.host.remove();
	instance.layerHost.remove();
	instance = null;
}

function mount(column) {
	// остатки прежней копии этого же расширения (его обновили при открытой странице); чужие копии не трогаем, см. copies.js
	document.querySelectorAll(COPIES).forEach((node) => isOwn(node) && node.remove());

	const host = mark(document.createElement('div'));
	host.id = HOST_ID;
	host.setAttribute(JOIN_ATTR, '');
	const shadow = host.attachShadow({ mode: 'open' });
	shadow.adoptedStyleSheets = [getStyles().sheet];
	const container = document.createElement('div');
	shadow.append(container);

	const { layerHost, layer } = createLayer(LAYER_ID);
	mark(layerHost);

	column.prepend(host);
	const root = createRoot(container);
	const path = location.pathname;
	// цвета блок берёт у колонки профиля
	root.render(<ScriptBlock layer={layer} path={path} readTokens={() => readTokens(column)} />);
	instance = { host, layerHost, root, column, path };
}

function sync() {
	try {
		syncUnsafe();
	} catch (error) {
		reportError('Warlord Script', error);
	}
}

function syncUnsafe() {
	// на странице копия расширения старше: наша уступает
	if (yields(COPIES)) {
		unmount();
		older?.remove();
		older = null;
		join?.remove();
		join = null;
		return;
	}
	const column = findColumn();
	if (!column) {
		unmount();
		return;
	}
	if (join) join.ensure();
	else join = joinStyle(HOST_ID);
	if (older) older.ensure();
	else older = hideOlder('script', [`#${HOST_ID}`, `#${LAYER_ID}`]);
	if (instance && instance.host.isConnected && instance.column === column && instance.path === location.pathname) {
		// младшая копия, встраиваясь, могла убрать наш верхний слой (окна): возвращаем
		if (!instance.layerHost.isConnected) document.body.append(instance.layerHost);
		return;
	}
	unmount();
	mount(column);
}

if (!window.__warlordScript) {
	window.__warlordScript = true;
	watchDom(sync);
	sync();
}
