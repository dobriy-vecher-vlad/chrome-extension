import { addLight } from "./light.js";
import { SERVERS, getIcons, loadSettings } from "./servers.js";

// Аватар официального канала YouTube, одинаковый на всех серверах
const PROBE_PATH = "/dGNn7Pvba_vNjZOsQ7mgIBxiRipRV6hresM8ZsYP3fwvEBULYUip7cXyBUa3nx0HK7OwCRYd4w=s400-c-k-c0x00ffffff-no-rj";
const PROBE_TIMEOUT = 8000;

const t = chrome.i18n.getMessage;
const icon = document.getElementById("icon");
const logo = document.getElementById("logo");
const enabledInput = document.getElementById("enabled");
const serversBox = document.getElementById("servers");
const checkButton = document.getElementById("check");
const rowTemplate = document.getElementById("server");

const rows = new Map();
const settings = await loadSettings();

function createRow({ id, host }) {
	const row = rowTemplate.content.firstElementChild.cloneNode(true);
	const input = row.querySelector("input");

	input.addEventListener("change", () => update({ server: id }));
	row.querySelector(".label").textContent = host;

	addLight(row);
	serversBox.append(row);
	rows.set(id, { input, status: row.querySelector(".status") });
}

function render() {
	icon.src = getIcons(settings.enabled)[48];
	logo.title = t(settings.enabled ? "turnOff" : "turnOn");
	enabledInput.checked = settings.enabled;
	serversBox.disabled = !settings.enabled;
	rows.get(settings.server).input.checked = true;
}

function update(patch) {
	Object.assign(settings, patch);
	chrome.storage.local.set(patch);
	render();
}

function setStatus(id, state) {
	const { status } = rows.get(id);

	status.className = `status ${state}`;
	status.textContent = t(state);
}

// Картинку скачиваем целиком: при замедлении соединение открывается, но файл не доходит
async function probe({ id, host }) {
	setStatus(id, "checking");

	try {
		const response = await fetch(`https://${host}${PROBE_PATH}`, {
			cache: "no-store",
			credentials: "omit",
			signal: AbortSignal.timeout(PROBE_TIMEOUT),
		});

		// 404 значит, что канал сменил аватар, сам сервер при этом работает
		if (!response.ok && response.status !== 404)
			throw new Error(response.status);

		await response.arrayBuffer();
		setStatus(id, "available");
	} catch {
		setStatus(id, "unavailable");
	}
}

async function checkServers() {
	// Не disabled: отключённая кнопка теряет фокус клавиатуры
	if (checkButton.ariaBusy === "true")
		return;

	checkButton.ariaBusy = "true";
	await Promise.all(SERVERS.map(probe));
	checkButton.ariaBusy = "false";
}

document.documentElement.lang = t("lang");
for (const element of document.querySelectorAll("[data-i18n]"))
	element.textContent = t(element.dataset.i18n);

enabledInput.setAttribute("aria-label", t("replace"));
serversBox.setAttribute("aria-label", t("serverTitle"));

SERVERS.forEach(createRow);
addLight(checkButton);
addLight(logo);
enabledInput.addEventListener("change", () => update({ enabled: enabledInput.checked }));
checkButton.addEventListener("click", checkServers);

render();
checkServers();
