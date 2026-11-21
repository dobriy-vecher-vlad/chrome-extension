import { useEffect, useRef, useState } from 'react';
import { Accordion, AdaptivityProvider, AppRoot, Badge, Button, ConfigProvider, Counter, FormItem, Header, IconButton, Image, Input, Placeholder } from '@vkontakte/vkui';
import { Icon24CopyOutline, Icon24DoneOutline, Icon56GameOutline } from '@vkontakte/icons';
import { ErrorBoundary } from '../shared/components/ErrorBoundary.jsx';
import { OverlayScroll } from '../shared/components/OverlayScroll.jsx';
import { useColorScheme } from '../shared/hooks/useColorScheme.js';
import { fieldsOf, listAccounts, SERVERS } from './servers.js';
import { useGameAuth } from './useGameAuth.js';

const COPIED_MS = 1300;

async function copy(text) {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		return false;
	}
}

// Строка поля: значение для просмотра и кнопка «Копировать» (как поле ключа в форме аккаунта панели)
function Field({ field }) {
	const [copied, setCopied] = useState(false);
	const timer = useRef(0);
	useEffect(() => () => clearTimeout(timer.current), []);
	const onCopy = async () => {
		if (!(await copy(field.value))) return;
		setCopied(true);
		clearTimeout(timer.current);
		timer.current = setTimeout(() => setCopied(false), COPIED_MS);
	};
	return (
		<FormItem top={field.label}>
			<Input
				readOnly
				value={field.value}
				after={(
					<IconButton label="Копировать" onClick={onCopy}>
						{copied ? <Icon24DoneOutline fill="var(--vkui--color_icon_positive)" /> : <Icon24CopyOutline />}
					</IconButton>
				)}
			/>
		</FormItem>
	);
}

function Account({ server, record, live, open, onToggle, onRemove }) {
	const info = SERVERS[server];
	const fields = fieldsOf(record);
	const [copied, setCopied] = useState(false);
	const timer = useRef(0);
	useEffect(() => () => clearTimeout(timer.current), []);
	const copyAll = async () => {
		if (!(await copy(fields.map((field) => `${field.label}: ${field.value}`).join('\n')))) return;
		setCopied(true);
		clearTimeout(timer.current);
		timer.current = setTimeout(() => setCopied(false), COPIED_MS);
	};
	return (
		// Раскрытие — Accordion из VKUI; какой аккаунт открыт, решает список (открыт один), поэтому expanded управляется снаружи
		<Accordion expanded={open} onChange={onToggle} unmountOnCollapsed>
			<Accordion.Summary
				before={<Image size={40} borderRadius="l" src={info.logo} />}
				subtitle={info.platform}
				badgeAfterTitle={live ? <Badge mode="new" className="WarlordGameAuth__live" title="Игра открыта в этой вкладке" /> : undefined}
			>
				{info.name}
			</Accordion.Summary>
			<Accordion.Content>
				<div className="WarlordGameAuth__fields">
					{fields.map((field) => <Field key={field.key} field={field} />)}
					<div className="WarlordGameAuth__actions">
						<Button size="m" stretched onClick={copyAll}>{copied ? 'Скопировано' : 'Копировать'}</Button>
						<Button size="m" stretched mode="primary" appearance="negative" onClick={onRemove}>Удалить</Button>
					</div>
				</div>
			</Accordion.Content>
		</Accordion>
	);
}

function Content() {
	const { accounts, liveServer, remove } = useGameAuth();
	const [openServer, setOpenServer] = useState(undefined); // undefined — по умолчанию раскрыт аккаунт из открытой вкладки
	if (accounts === null) return <div className="WarlordGameAuth__loading" />;

	const list = listAccounts(accounts, liveServer);
	if (!list.length) {
		return (
			<Placeholder.Container>
				<Placeholder.Icon><Icon56GameOutline /></Placeholder.Icon>
				<Placeholder.Title>Откройте игру</Placeholder.Title>
				<Placeholder.Description>Логин и пароль появятся здесь сами</Placeholder.Description>
			</Placeholder.Container>
		);
	}
	const opened = openServer === undefined ? (list[0].live ? list[0].server : null) : openServer;
	return (
		<>
			<Header afterTitle={<Counter size="s" mode="primary" appearance="neutral">{list.length}</Counter>}>Аккаунты</Header>
			{list.map(({ server, record, live }) => (
				<Account
					key={server}
					server={server}
					record={record}
					live={live}
					open={opened === server}
					onToggle={() => setOpenServer(opened === server ? null : server)}
					onRemove={() => remove(server)}
				/>
			))}
		</>
	);
}

export function App() {
	const colorScheme = useColorScheme();
	return (
		<OverlayScroll className={`WarlordGameAuth vkui--vkCom--${colorScheme}`} viewportClassName="WarlordGameAuth__viewport">
			{/* AppRoot в режиме embedded навешивает свои классы (фон, overflow, высоту 100%) на родителя: это отдельная обёртка, а не
			    прокручиваемая область и не блок с фоном окна */}
			<div className="WarlordGameAuth__root">
				<ConfigProvider platform="vkcom" colorScheme={colorScheme}>
					<AdaptivityProvider>
						<AppRoot mode="embedded" scroll="contain">
							<ErrorBoundary part="Warlord popup" fallback={({ retry }) => <Placeholder.Container><Placeholder.Description>Ошибка попапа</Placeholder.Description><Button size="s" onClick={retry}>Повторить</Button></Placeholder.Container>}>
								<Content />
							</ErrorBoundary>
						</AppRoot>
					</AdaptivityProvider>
				</ConfigProvider>
			</div>
		</OverlayScroll>
	);
}
