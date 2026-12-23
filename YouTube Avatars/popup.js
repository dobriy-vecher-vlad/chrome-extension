import { SERVERS, loadSettings, saveSettings } from "./servers.js";

// Аватар официального канала YouTube, одинаковый на всех серверах
const PROBE_PATH = "/dGNn7Pvba_vNjZOsQ7mgIBxiRipRV6hresM8ZsYP3fwvEBULYUip7cXyBUa3nx0HK7OwCRYd4w=s400-c-k-c0x00ffffff-no-rj";
const PROBE_TIMEOUT = 8000;

const t = chrome.i18n.getMessage;
const enabledInput = document.getElementById("enabled");
const serversBox = document.getElementById("servers");
const hint = document.getElementById("hint");
const checkButton = document.getElementById("check");

const rows = new Map();
const results = new Map();
let settings = await loadSettings();
let changed = false;
let failed = false;

function createRow({ id, host }) {
	const label = document.createElement("label");
	const input = document.createElement("input");
	const name = document.createElement("span");
	const status = document.createElement("span");

	label.className = "server";
	input.type = "radio";
	input.name = "server";
	input.value = id;
	input.addEventListener("change", () => update({ server: id }));
	name.className = "host";
	name.textContent = host;
	status.className = "status";

	label.append(input, name, status);
	serversBox.append(label);
	rows.set(id, { input, status });
}

function getHint() {
	if (failed)
		return t("saveFailed");
	if (!settings.enabled)
		return t("turnedOff");
	if (results.get(settings.server) === false)
		return t([...results.values()].some(Boolean) ? "chooseAnother" : "allFailed");

	return t(changed ? "reloadPage" : "working");
}

function render() {
	enabledInput.checked = settings.enabled;
	serversBox.disabled = !settings.enabled;

	for (const [id, { input, status }] of rows) {
		const result = results.get(id);

		input.checked = id === settings.server;
		status.classList.toggle("ok", result === true);
		status.classList.toggle("fail", result === false);
		status.textContent = t(result === undefined ? "checking" : result ? "available" : "unavailable");
	}

	hint.textContent = getHint();
}

async function update(patch) {
	const next = { ...settings, ...patch };

	try {
		await saveSettings(next);
		settings = next;
		changed = true;
		failed = false;
	} catch (error) {
		console.error(error);
		failed = true;
	}

	render();
}

// Картинку скачиваем целиком: при замедлении соединение открывается, но файл не доходит
async function probe({ id, host }) {
	try {
		const response = await fetch(`https://${host}${PROBE_PATH}`, {
			cache: "no-store",
			credentials: "omit",
			signal: AbortSignal.timeout(PROBE_TIMEOUT),
		});

		await response.arrayBuffer();
		results.set(id, true);
	} catch {
		results.set(id, false);
	}

	render();
}

async function checkServers() {
	checkButton.disabled = true;
	results.clear();
	render();
	await Promise.all(SERVERS.map(probe));
	checkButton.disabled = false;
}

document.documentElement.lang = chrome.i18n.getUILanguage();
for (const element of document.querySelectorAll("[data-i18n]"))
	element.textContent = t(element.dataset.i18n);

SERVERS.forEach(createRow);
enabledInput.addEventListener("change", () => update({ enabled: enabledInput.checked }));
checkButton.addEventListener("click", checkServers);
checkServers();
