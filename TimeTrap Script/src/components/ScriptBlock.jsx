import { createPortal } from 'react-dom';
import { useContext, useRef, useState } from 'react';
import { AdaptivityProvider, AppRoot, Button, ConfigProvider, IconButton, Placeholder, Separator, useModalManager } from '@vkontakte/vkui';
import { Icon20Cancel, Icon20RefreshOutline, Icon28SettingsOutline } from '@vkontakte/icons';
import { Content } from './PlayerContent.jsx';
import { StartPreview } from './StartPreview.jsx';
import { SchemeContext } from '../lib/SchemeContext.js';
import { Toasts } from './Toasts.jsx';
import { ProfileSettingsContext } from '../lib/ScriptSettingsContext.js';
import { ProfileSettingsModal } from './SettingsModal.jsx';
import { useProfileIds } from '../hooks/useProfileIds.js';
import { useScriptSettings } from '../hooks/useScriptSettings.js';
import { DEFAULT_SETTINGS, VERSION } from '../lib/settings.js';
import { ScriptShell } from './ScriptShell.jsx';
import { ErrorBoundary } from './ErrorBoundary.jsx';

const Skeleton = ({ width, height }) => <div className="TimeTrapScriptSkeleton" style={{ width, height }} />;

// Блок характеристик игрока на странице профиля. Сначала в нём макет данных с кнопкой, данные загружаются по нажатию на вкладку.
function Block({ layer, path }) {
	const colorScheme = useContext(SchemeContext);
	const ids = useProfileIds(path);
	const [settings, updateSettings] = useScriptSettings();
	const [stats, setStats] = useState(null); // null — исходный вид, иначе { reload } — данные загружаются или показаны
	const [busy, setBusy] = useState(false);
	const [spin, setSpin] = useState(false); // значок «Обновить» делает один оборот
	const needsReload = useRef(false);
	const ready = Boolean(ids && settings);

	// Окно настроек открывает менеджер модальных окон VKUI; настройки оно получает через контекст
	const [modals, modalHolder] = useModalManager({ noFocusToDialog: true });
	// Уведомления справа снизу, как в панели аккаунтов: подтверждают действия (экспорт, импорт, очистка)
	const alertOpen = useRef(false); // открыто ли подтверждение: Esc тогда относится к нему, а не к окну
	const [toast, setToast] = useState(null);
	const notify = (text, kind = 'success') => setToast({ id: Date.now() + Math.random(), text, kind });
	const clearToast = (id) => setToast((current) => (current && current.id === id ? null : current));
	// Настройки, от которых зависит, что именно загружается (клан и т. д.), применяются к следующей загрузке:
	// закрывая окно настроек, загружаем заново
	const changeSettings = (fields) => {
		needsReload.current = true;
		updateSettings(fields);
	};
	const onSettingsClosed = () => {
		if (needsReload.current && stats) {
			setBusy(true);
			setStats({ reload: Date.now() });
		}
		needsReload.current = false;
	};
	const load = () => {
		if (busy) return;
		setBusy(true);
		setStats({ reload: Date.now() });
	};

	return (
		<AppRoot mode="embedded" portalRoot={layer} scroll="contain">
			<div className="TimeTrapScriptHeader">
				<div className="TimeTrapScriptHeader__row">
					{ready ? (
						<div className="TimeTrapScriptTabs TimeTrapScriptTitle">
							<span className="TimeTrapScriptTitle__name">TimeTrap</span>
							{settings.showVersion && <span className="TimeTrapScriptTabs__version">{VERSION}</span>}
						</div>
					) : (
						<div className="TimeTrapScriptTabs"><Skeleton height={44} width={150} /></div>
					)}
					{ready ? (
						<div className="TimeTrapScriptHeader__actions">
							{stats ? (
								<>
									<IconButton label="Обновить данные" disabled={busy} onClick={() => { setSpin(true); load(); }}>
										<Icon20RefreshOutline className={spin ? 'TimeTrapScriptRefreshIcon--spin' : undefined} width={20} height={20} style={{ padding: 6 }} onAnimationEnd={() => setSpin(false)} />
									</IconButton>
									<IconButton label="Закрыть" onClick={() => { setStats(null); setBusy(false); needsReload.current = false; }}>
										<Icon20Cancel width={20} height={20} style={{ padding: 6 }} />
									</IconButton>
								</>
							) : (
								<IconButton label="Настройки TimeTrap Script" onClick={() => modals.openCustomModalPage({ id: 'settings', component: ProfileSettingsModal })}>
									<Icon28SettingsOutline width={20} height={20} style={{ padding: 6 }} />
								</IconButton>
							)}
						</div>
					) : <div className="TimeTrapScriptHeader__actions"><Skeleton height={32} width={32} /></div>}
				</div>
			</div>
			{ready && (stats ? (
				<Content
					from={ids.from}
					to={ids.to}
					settings={settings}
					reloadKey={stats.reload}
					onLoaded={() => setBusy(false)}
				/>
			) : (
				<StartPreview onLoad={load} busy={busy} />
			))}
			{!ready && <Separator />}
			{ready && (
				<ProfileSettingsContext.Provider value={{ settings, change: changeSettings, reset: () => changeSettings({ ...DEFAULT_SETTINGS }), notify, alertOpen, onClosed: onSettingsClosed }}>
					{/* Окно живёт в отдельном AppRoot внутри верхнего слоя: пока оно открыто, VKUI блокирует прокрутку своего корня
					    (делает его position: absolute), и корень самого блока при этом схлопывался, блок пропадал со страницы */}
					{createPortal(
						// окно и уведомления: платформа vkcom, размеры для касаний, токены цвета VKUI
						<ConfigProvider platform="vkcom">
							<AdaptivityProvider hasPointer={false}>
								<AppRoot mode="embedded" portalRoot={layer} scroll="contain" disableParentTransformForPositionFixedElements>
									{modalHolder}
									<div className={`vkui--vkCom--${colorScheme}`}><Toasts toast={toast} onGone={clearToast} /></div>
								</AppRoot>
							</AdaptivityProvider>
						</ConfigProvider>,
						layer,
					)}
				</ProfileSettingsContext.Provider>
			)}
		</AppRoot>
	);
}

// Вместо блока при ошибке отрисовки: сообщение и кнопка повторной попытки (сама ошибка выводится в консоль, см. ErrorBoundary)
function BlockError({ retry }) {
	return (
		<AppRoot mode="embedded" scroll="contain">
			<Placeholder.Container>
				<Placeholder.Description>Не удалось показать блок</Placeholder.Description>
				<Button size="m" mode="secondary" onClick={retry}>Повторить</Button>
			</Placeholder.Container>
		</AppRoot>
	);
}

export function ScriptBlock({ layer, path, readTokens }) {
	return (
		<ScriptShell layer={layer} readTokens={readTokens}>
			<ErrorBoundary part="TimeTrap Script" fallback={({ retry }) => <BlockError retry={retry} />}>
				<Block layer={layer} path={path} />
			</ErrorBoundary>
		</ScriptShell>
	);
}
