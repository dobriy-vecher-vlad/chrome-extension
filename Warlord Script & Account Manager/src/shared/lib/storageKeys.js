// Ключ настроек Warlord Script в chrome.storage: панель аккаунтов при очистке своих данных его не трогает
export const SCRIPT_SETTINGS_KEY = 'scriptSettings';

// Настройки панели аккаунтов. Warlord Script читает и меняет из них только panelHidden (вернуть скрытую панель)
export const ACCOUNT_MANAGER_SETTINGS_KEY = 'settings';
// Картинка фона панели { data, luminance } хранится отдельно от настроек: она большая, а настройки пишутся при каждом движении панели
export const PANEL_BACKGROUND_IMAGE_KEY = 'panelBackgroundImage';

// Данные входа в игру, пойманные из запросов (public/background.js): { сервер: { login, password, uid?, t } }, и вкладки, где игра открыта сейчас
export const GAME_AUTH_KEY = 'gameAuth';
export const GAME_AUTH_LIVE_KEY = 'gameAuthLive';
// Удалённые в попапе аккаунты { сервер: «логин|пароль» } (chrome.storage.session): background не записывает их снова
export const GAME_AUTH_IGNORED_KEY = 'gameAuthIgnored';
