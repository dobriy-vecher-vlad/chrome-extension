// Свет под курсором, как у пунктов меню YouTube. Сам вид описан в popup.css
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

export function addLight(element) {
	const light = document.createElement("span");
	const hover = document.createElement("span");
	const touch = document.createElement("span");

	light.className = "light";
	hover.className = "light-hover";
	touch.className = "light-touch";
	light.append(hover, touch);
	element.append(light);

	const follow = (event) => {
		const { left, top } = element.getBoundingClientRect();

		for (const spot of [hover, touch]) {
			spot.style.left = `${event.clientX - left}px`;
			spot.style.top = `${event.clientY - top}px`;
		}
	};

	element.addEventListener("pointerenter", follow);
	element.addEventListener("pointermove", follow);
	element.addEventListener("pointerdown", (event) => {
		if (reducedMotion.matches || element.matches(":disabled *, [aria-busy=true]"))
			return;

		const size = `${element.offsetWidth * 1.5}px`;

		follow(event);
		touch.animate([
			{ width: 0, height: 0, opacity: 1 },
			{ width: size, height: size, opacity: 0 },
		], { duration: 600, easing: "cubic-bezier(0.25, 1, 0.5, 1)" });
	});
}
