import { SimpleCell, Switch } from '@vkontakte/vkui';
import { fieldNote } from '../lib/hintText.js';
import { SETTINGS_FORM } from '../lib/settings.js';
import { useProfileSettings } from '../lib/ScriptSettingsContext.js';

// Строка с переключателем: нажатие на любую её часть меняет значение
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
	return (
		<>
			<SwitchRow
				title="Версия расширения"
				description="Отображение версии рядом с названием"
				checked={settings.showVersion}
				onChange={(value) => change({ showVersion: value })}
			/>
			<SwitchRow
				title="Закрепить TIMETRAP: База Знаний"
				description="Группа в разделе сообществ левого меню ВКонтакте"
				checked={settings.pinWiki}
				onChange={(value) => change({ pinWiki: value })}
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

// Раздел с выбором одного из вариантов («Сортировка состава»): name — ключ в SETTINGS_FORM.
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
