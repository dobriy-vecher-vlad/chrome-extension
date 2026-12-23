import { applySettings, loadSettings } from "./servers.js";

// Динамическое правило версии 1.0.0, само оно при обновлении не исчезает
const OLD_RULE_ID = 1001;

chrome.runtime.onInstalled.addListener(async () => {
	await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [OLD_RULE_ID] });

	// При обновлении расширения Chrome сбрасывает выбор набора правил к значениям из манифеста
	await applySettings(await loadSettings());
});
