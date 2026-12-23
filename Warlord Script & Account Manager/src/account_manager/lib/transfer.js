import { isAuthKey, isSeparator } from './storage.js';

// Файл обмена — обычный текст, по аккаунту в строке: `Название,ключ,номер`.
// Это тот же формат, что у списка game_users в старом расширении Warlord Script, поэтому его файл тоже подходит для импорта.
// Строки в кавычках и с запятой в конце (как в game_users) читаются так же.
// Название — только своё, заданное человеком. Нет его — поле пустое: имя из ВК в файле стало бы после импорта названием, заданным
// вручную, и больше не менялось бы вслед за ВК.
// Разделитель между аккаунтами записывается строкой «---».
const SEPARATOR_LINE = /^\s*-{3,}\s*$/;
const LINE = /^\s*['"`]?\s*(.*?)\s*,\s*([0-9a-f]{32})\s*,\s*(\d{1,12})\s*['"`]?\s*,?\s*$/i;

export const EXPORT_FILE_NAME = 'warlord-account-manager-accounts.txt';

// Запятая и перенос строки в названии сломали бы строку файла
const cleanLabel = (value) => String(value || '').replace(/[\s,]+/g, ' ').trim();

export function serializeAccounts(accounts) {
	return accounts.map((account) => (
		isSeparator(account) ? '---' : `${cleanLabel(account.label)},${account.authKey},${account.id}`
	)).join('\n') + '\n';
}

// Возвращает { items: [{ id, authKey, label } или { separator: true }], bad: число непонятных строк }
export function parseAccounts(text) {
	const items = [];
	let bad = 0;
	for (const line of String(text).replace(/^﻿/, '').split(/\r?\n/)) {
		if (!line.trim()) continue;
		if (SEPARATOR_LINE.test(line)) {
			items.push({ separator: true });
			continue;
		}
		const match = LINE.exec(line);
		if (!match || !isAuthKey(match[2]) || !Number(match[3])) {
			bad += 1;
			continue;
		}
		items.push({ id: Number(match[3]), authKey: match[2].toLowerCase(), label: match[1] });
	}
	return { items, bad };
}
