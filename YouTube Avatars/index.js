import { SERVERS, getIcons, loadSettings } from "./servers.js";

// Динамическое правило версии 1.0.0, само оно при обновлении не исчезает
const OLD_RULE_ID = 1001;

async function applySettings() {
	const { enabled, server } = await loadSettings();
	const active = enabled ? [server] : [];

	await chrome.declarativeNetRequest.updateEnabledRulesets({
		enableRulesetIds: active,
		disableRulesetIds: SERVERS.map(({ id }) => id).filter((id) => !active.includes(id)),
	});
	await chrome.action.setIcon({ path: getIcons(enabled) });
}

// Окошко только сохраняет настройки, применяются они здесь: его могут закрыть в любой момент
chrome.storage.local.onChanged.addListener(applySettings);

// После перезапуска браузера иконка может вернуться к обычной
chrome.runtime.onStartup.addListener(applySettings);

// При обновлении расширения Chrome сбрасывает выбор набора правил к значениям из манифеста
chrome.runtime.onInstalled.addListener(() => {
	applySettings();
	chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [OLD_RULE_ID] });
});
