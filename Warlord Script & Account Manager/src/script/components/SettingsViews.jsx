import { useEffect, useState } from 'react';
import { SimpleCell, Switch } from '@vkontakte/vkui';
import { fieldNote } from '../../shared/lib/hintText.js';
import { loadPanelHidden, savePanelHidden } from '../../shared/lib/panelVisibility.js';
import { SETTINGS_FORM } from '../lib/settings.js';
import { useProfileSettings } from '../lib/ScriptSettingsContext.js';

// Строка с переключателем: нажатие на любую её часть меняет значение (как в настройках панели аккаунтов)
function SwitchRow({ title, description, checked, onChange }) {
	return (
		<SimpleCell
			Component="label"
			multiline
			subtitle={fieldNote(description)}
			after={<Switch checked={checked} onChange={(event) => onChange(event.target.checked)} />}
		>
			{title}
		</SimpleCell>
	);
}

// Раздел «Общие настройки»
export function GeneralView() {
	const { settings, change } = useProfileSettings();
	// панель аккаунтов на странице игры (Warlord Account Manager): здесь её можно вернуть, если скрыли в её настройках
	const [panelHidden, setPanelHidden] = useState(null);
	useEffect(() => {
		let alive = true;
		loadPanelHidden().then((hidden) => alive && setPanelHidden(hidden));
		return () => { alive = false; };
	}, []);
	return (
		<>
			<SwitchRow
				title="Версия расширения"
				description="Отображение версии рядом с названием"
				checked={settings.showVersion}
				onChange={(value) => change({ showVersion: value })}
			/>
			{panelHidden !== null && (
				<SwitchRow
					title="Панель профилей на странице игры"
					description="Список профилей справа от игры и правки страницы игры"
					checked={!panelHidden}
					onChange={(value) => {
						setPanelHidden(!value);
						savePanelHidden(!value);
					}}
				/>
			)}
			<SwitchRow
				title="Закрепить WARLORD: База Знаний"
				description="Группа первой в разделе сообществ левого меню ВКонтакте"
				checked={settings.pinWiki}
				onChange={(value) => change({ pinWiki: value })}
			/>
			<SwitchRow
				title="Закрепить Warlord Helper"
				description="Приложение первым в разделе приложений левого меню ВКонтакте"
				checked={settings.pinHelper}
				onChange={(value) => change({ pinHelper: value })}
			/>
		</>
	);
}

// Раздел «Отображаемые блоки»
export function BlocksView() {
	const { settings, change } = useProfileSettings();
	return SETTINGS_FORM.blocks.map((block) => (
		<SwitchRow
			key={block.id}
			title={block.title}
			description={block.description}
			checked={settings[block.id]}
			onChange={(value) => change({ [block.id]: value })}
		/>
	));
}

// Раздел с выбором одного из вариантов («Сортировка состава», «Сервер игры»): name — ключ в SETTINGS_FORM.
// Переключатели работают как группа: включённый вариант один, включение другого выключает остальные,
// а выключить единственный нельзя
export function ChoiceView({ name }) {
	const { settings, change } = useProfileSettings();
	const { id, options } = SETTINGS_FORM[name];
	return options.map((option, index) => (
		<SwitchRow
			key={option.title}
			title={option.title}
			description={option.description}
			checked={settings[id] === index + 1}
			onChange={() => change({ [id]: index + 1 })}
		/>
	));
}
