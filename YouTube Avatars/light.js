// Свет под курсором и при нажатии, как у пунктов меню YouTube. Сам вид описан в popup.css
const GROW = { easing: "cubic-bezier(0.17, 0.17, 0.1, 1)", fill: "forwards" };
const FADE = { duration: 2000, easing: "cubic-bezier(0.25, 1, 0.5, 1)" };
// Скорость роста постоянная: на широкой кнопке пятно растёт дольше, а не быстрее
const GROW_MS_PER_PX = 1400 / 408;
const MIN_SIZE = 340;
// Даже при быстром клике пятно успевает разгореться
const MIN_PRESS = 300;

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

function createSpot(name) {
	const spot = document.createElement("span");

	spot.className = name;
	return spot;
}

function grow(touch, width) {
	const full = Math.max(width * 2, MIN_SIZE);
	const size = (part) => ({ width: `${full * part}px`, height: `${full * part}px` });

	return touch.animate([
		{ ...size(0), opacity: 0.306 },
		{ ...size(0.25), opacity: 0.774, offset: 0.25 },
		{ ...size(0.6), opacity: 0.828, offset: 0.6 },
		{ ...size(1), opacity: 0.9 },
	], { ...GROW, duration: full * GROW_MS_PER_PX });
}

// Пятно замирает в текущем размере и гаснет
function fade(touch, growth) {
	const { width, height, opacity } = getComputedStyle(touch);

	growth.cancel();
	touch.classList.add("fading");
	touch.animate([
		{ width, height, opacity },
		{ width, height, opacity: 0 },
	], FADE).onfinish = () => touch.remove();
}

export function addLight(element) {
	const light = createSpot("light");
	const hover = createSpot("light-hover");

	light.append(hover);
	element.append(light);

	const place = (spot, event) => {
		const { left, top } = element.getBoundingClientRect();

		spot.style.left = `${event.clientX - left}px`;
		spot.style.top = `${event.clientY - top}px`;
	};
	const follow = (event) => place(hover, event);

	element.addEventListener("pointerenter", follow);
	element.addEventListener("pointermove", follow);
	element.addEventListener("pointerdown", (event) => {
		if (event.button !== 0 || reducedMotion.matches || element.matches(":disabled *, [aria-busy=true]"))
			return;

		// У каждого нажатия своё пятно: прошлое может ещё гаснуть
		const touch = createSpot("light-touch");
		const pressedAt = performance.now();
		const released = new AbortController();

		place(touch, event);
		light.append(touch);

		const growth = grow(touch, element.offsetWidth);
		const release = () => {
			released.abort();
			setTimeout(fade, MIN_PRESS - (performance.now() - pressedAt), touch, growth);
		};

		// На window: кнопку мыши могут отпустить уже за пределами элемента
		for (const type of ["pointerup", "pointercancel", "blur"])
			window.addEventListener(type, release, { signal: released.signal });
	});
}
