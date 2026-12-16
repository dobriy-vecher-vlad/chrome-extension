// Полоса прокрутки поверх содержимого, как в Warlord Helper (src/components/OverlayScroll): родная полоса прокручиваемого элемента
// скрыта и не отнимает ширину, а своя лежит поверх его правого края и не влияет на раскладку, поэтому ничего не «прыгает», когда
// она появляется или исчезает. Прокрутка остаётся родной (колесо, клавиши, тач, инерция), ползунок только следует за ней и для
// указателя прозрачен, а мышью берётся по координатам. Положение ползунка в браузерах с анимацией по прокрутке ведёт сам браузер,
// иначе оно считается из размеров, запомненных заранее. Стили — в styles.css.
//
// Подключается к любому прокручиваемому элементу (свой блок OverlayScroll, окно ModalPage из VKUI): полоса кладётся в ближайший
// позиционированный родитель элемента (offsetParent) и ставится по его размерам.

const TRACK_INSET = 2; // отступ полосы от верха и низа области, px
const TRACK_GUTTER = 2; // отступ полосы от правого края, px
const TRACK_WIDTH = 6; // ширина полосы, px (в CSS тоже)
const MIN_THUMB = 24; // самая короткая высота ползунка
const MIN_RANGE = 1; // меньший запас прокрутки за прокрутку не считается: полосы нет (у окон из VKUI это 8px, см. useOverlayScrollbar)
const GRAB = 3; // насколько шире ползунка зона, за которую его можно взять мышью (слева от него)
const LINE = 16; // строка при прокрутке колесом в строчном режиме (deltaMode 1), px
const WHEEL_CLICK = 40; // шаг колеса не мельче этого считается щелчком мыши (родительская прокрутка плавная), тачпад даёт мелкие шаги
const PENDING_MS = 400; // сколько после щелчка мыши цель плавной прокрутки родителя считается живой

// Ползунок двигает браузер по таймлайну прокрутки (в том же кадре, что и содержимое, без участия скриптов); иначе его ставит place
const driven = () => typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('animation-timeline', 'scroll()');

// Ближайший родитель, который прокручивается: блок со своей прокруткой или страница. Через ShadowRoot идём к его хосту
function scrollParent(node) {
	for (let parent = node.parentNode; parent; parent = parent.parentNode || parent.host) {
		if (parent.nodeType !== 1) continue;
		const { overflowY } = getComputedStyle(parent);
		if ((overflowY === 'auto' || overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight) return parent;
	}
	return document.scrollingElement || null;
}

let counter = 0;

// Возвращает { measure, setLocked, destroy }. measure — пересчитать размеры (вызывается сама при изменении размеров элемента и его
// прямых потомков), setLocked(true) — без прокрутки и без полосы.
export function attachOverlayScrollbar(scroller, { locked = false, minRange = MIN_RANGE } = {}) {
	const doc = scroller.ownerDocument;
	const timeline = `--timetrap-script-overlay-scroll-${++counter}`;
	const useTimeline = driven();
	const track = doc.createElement('div');
	track.className = 'TimeTrapScriptOverlayScroll__track';
	track.dataset.visible = 'false';
	track.setAttribute('aria-hidden', 'true');
	const thumb = doc.createElement('div');
	thumb.className = 'TimeTrapScriptOverlayScroll__thumb';
	track.append(thumb);
	scroller.classList.add('TimeTrapScriptOverlayScroll__native');
	if (useTimeline) {
		scroller.style.setProperty('scroll-timeline', `${timeline} y`);
		thumb.style.setProperty('animation', 'timetrap-script-overlay-scroll-follow linear both');
		thumb.style.setProperty('animation-timeline', timeline);
	}

	let isLocked = locked;
	let size = { client: 0, content: 0, thumb: 0, lane: 0 };
	let drag = null;
	let pending = null; // куда плавная прокрутка родителя ещё идёт: щелчки мыши подряд складываются
	let host = null;

	// Ползунок на месте, соответствующем прокрутке: без чтения раскладки, только scrollTop
	const place = () => {
		if (useTimeline) return;
		const range = size.content - size.client;
		const share = range > 0 ? Math.min(1, Math.max(0, scroller.scrollTop / range)) : 0;
		thumb.style.transform = `translate3d(0, ${share * (size.lane - size.thumb)}px, 0)`;
	};

	const measure = () => {
		const parent = scroller.offsetParent || scroller.parentElement;
		if (!parent) return;
		if (host !== parent) {
			host = parent;
			parent.append(track);
			if (useTimeline) {
				const scope = parent.style.getPropertyValue('timeline-scope');
				parent.style.setProperty('timeline-scope', scope ? `${scope}, ${timeline}` : timeline);
			}
		}
		const client = scroller.clientHeight;
		const content = scroller.scrollHeight;
		const needed = !isLocked && content - client > minRange && client > 0;
		const lane = Math.max(0, client - 2 * TRACK_INSET);
		const length = needed ? Math.min(lane, Math.max(MIN_THUMB, Math.round((lane * client) / content))) : 0;
		size = { client, content, thumb: length, lane };
		track.dataset.visible = String(needed);
		track.style.top = `${scroller.offsetTop + TRACK_INSET}px`;
		track.style.left = `${scroller.offsetLeft + scroller.offsetWidth - TRACK_WIDTH - TRACK_GUTTER}px`;
		track.style.height = `${lane}px`;
		thumb.style.height = `${length}px`;
		thumb.style.setProperty('--timetrap-script-overlay-scroll-room', `${lane - length}px`);
		place();
	};

	// Указатель над ползунком (с запасом слева): тогда нажатие берёт его, а не то, что под ним
	const overThumb = (event) => {
		if (event.pointerType === 'touch' || !size.thumb) return false;
		const { left, right, top, bottom } = thumb.getBoundingClientRect();
		return event.clientX >= left - GRAB && event.clientX <= right && event.clientY >= top && event.clientY <= bottom;
	};
	const setHover = (value) => {
		if ((track.dataset.hover === 'true') === value) return;
		if (value) track.dataset.hover = 'true';
		else delete track.dataset.hover;
	};
	const onDown = (event) => {
		if (event.button !== 0 || !overThumb(event)) return;
		event.preventDefault(); // нажатие принадлежит полосе: содержимое под ней его не получает
		event.stopPropagation();
		scroller.setPointerCapture(event.pointerId);
		drag = { startY: event.clientY, startTop: scroller.scrollTop };
		track.dataset.dragging = 'true';
	};
	const onMove = (event) => {
		if (!drag) {
			setHover(overThumb(event));
			return;
		}
		const room = size.lane - size.thumb;
		if (room > 0) scroller.scrollTop = drag.startTop + ((event.clientY - drag.startY) * (size.content - size.client)) / room;
	};
	const onUp = () => {
		drag = null;
		delete track.dataset.dragging;
	};
	const onLeave = () => setHover(false);

	// Колесо и инерция у края блока: Chrome не отдаёт жест странице, пока он не кончится, и прокрутка «зависает» на упёршемся блоке.
	// Здесь жест у края передаётся ближайшему прокручиваемому родителю сразу; если родителю двигаться некуда, браузер справится сам
	const onWheel = (event) => {
		if (isLocked || event.ctrlKey || event.defaultPrevented || !event.deltaY) return;
		const delta = event.deltaMode === 1 ? event.deltaY * LINE : event.deltaMode === 2 ? event.deltaY * scroller.clientHeight : event.deltaY;
		const range = scroller.scrollHeight - scroller.clientHeight;
		if (delta < 0 ? scroller.scrollTop > 0.5 : scroller.scrollTop < range - 0.5) return; // блок ещё может двигаться: его прокрутка
		const parent = scrollParent(scroller);
		if (!parent) return;
		const room = parent.scrollHeight - parent.clientHeight;
		if (delta < 0 ? parent.scrollTop <= 0.5 : parent.scrollTop >= room - 0.5) return;
		event.preventDefault();
		if (Math.abs(delta) < WHEEL_CLICK) {
			pending = null;
			parent.scrollBy({ top: delta, behavior: 'instant' });
			return;
		}
		const base = pending && pending.parent === parent && event.timeStamp - pending.at < PENDING_MS ? pending.top : parent.scrollTop;
		const top = Math.min(room, Math.max(0, base + delta));
		pending = { parent, top, at: event.timeStamp };
		parent.scrollTo({ top, behavior: 'smooth' });
	};

	scroller.addEventListener('pointerdown', onDown, true);
	scroller.addEventListener('pointermove', onMove);
	scroller.addEventListener('pointerup', onUp);
	scroller.addEventListener('pointercancel', onUp);
	scroller.addEventListener('lostpointercapture', onUp);
	scroller.addEventListener('pointerleave', onLeave);
	scroller.addEventListener('scroll', place, { passive: true });
	scroller.addEventListener('wheel', onWheel, { passive: false });

	// Размеры меняются, когда меняется размер области или её прямых потомков, и когда они добавляются или убираются
	const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure); // наблюдатель вызывается после раскладки: читать размеры можно сразу, без requestAnimationFrame
	const watch = () => {
		if (!resize) return;
		resize.disconnect();
		resize.observe(scroller);
		for (const child of scroller.children) resize.observe(child);
	};
	watch();
	const children = new MutationObserver(() => {
		watch();
		measure();
	});
	children.observe(scroller, { childList: true });
	measure();

	return {
		measure,
		setLocked(value) {
			isLocked = Boolean(value);
			scroller.classList.toggle('TimeTrapScriptOverlayScroll__native--locked', isLocked);
			measure();
		},
		destroy() {
			scroller.removeEventListener('pointerdown', onDown, true);
			scroller.removeEventListener('pointermove', onMove);
			scroller.removeEventListener('pointerup', onUp);
			scroller.removeEventListener('pointercancel', onUp);
			scroller.removeEventListener('lostpointercapture', onUp);
			scroller.removeEventListener('pointerleave', onLeave);
			scroller.removeEventListener('scroll', place);
			scroller.removeEventListener('wheel', onWheel);
			resize?.disconnect();
			children.disconnect();
			track.remove();
			scroller.classList.remove('TimeTrapScriptOverlayScroll__native', 'TimeTrapScriptOverlayScroll__native--locked');
			scroller.style.removeProperty('scroll-timeline');
			if (useTimeline && host) host.style.removeProperty('timeline-scope');
		},
	};
}
