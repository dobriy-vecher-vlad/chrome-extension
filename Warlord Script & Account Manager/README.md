# Warlord Script & Account Manager

Расширение для Chrome (ВКонтакте, `vk.ru`) из двух независимых частей, которые собираются вместе. Версия расширения — в `public/manifest.json` (Warlord Script в магазине уже опубликован с версией 3.0.4, а Chrome Web Store не принимает версию ниже опубликованной, поэтому объединённое расширение начинается с 4.0.0):

1. **Warlord Account Manager (панель аккаунтов)** — переключение между аккаунтами в игре Warlord, только на странице игры (`content.js`).
2. **Warlord Script (блок характеристик игрока)** — подробные данные игрока и его гильдии на странице профиля (`script.js`). Свои настройки, хранилище (импорт, экспорт и очистка настроек) и справка (окно по шестерёнке в блоке, как у панели аккаунтов), хранятся отдельно (`scriptSettings`). Если поле `scriptUPDATE` в файле статусов (`wl_status.json`) не совпадает с установленной версией (строкой, новее или старее неважно), первым в списке объявлений показывается «Устаревшая версия»; поле нужно обновлять при каждом выпуске.

Интерфейс собран на React и VKUI и живёт в Shadow DOM, поэтому стили страницы ВК ему не мешают.

Импорт и экспорт аккаунтов — текстовый файл, по строке `Название,ключ,номер` (тот же формат, что `game_users` старого Warlord Script).
Если на странице есть панель старого расширения, аккаунты из неё переносятся автоматически, а сама панель скрывается (`src/account_manager/page.css`).

Настройки (окно «Настройки» в панели): аккаунты (порядок, разделители между ними), хранилище (импорт и экспорт отдельно для аккаунтов — `.txt`, оформления и «всех данных» — `.json`, очистка, занятое место), оформление (у каждого блока кнопка сброса к стандартным значениям) и справка. Пока окно настроек открыто, в его затемнении вырезана «дырка» по рамке панели (`clip-path` на подложке, путь считает `App.jsx`), чтобы панель была видна. Оформление: скрытие блоков страницы игры («Игры для вас» по умолчанию, ID под игрой — окно игры ниже на 36px, подвал, шапка над игрой, реклама — окно ниже на 122px; обе высоты вычитаются вместе), исправление `--layout-width`, свободный режим, ширина панели, обводка и фон панели (цвет или своя картинка с затемнением, размытием, яркостью, контрастностью, насыщенностью). Значения хранятся под ключом `settings` в `chrome.storage.local`, картинка фона отдельно, под ключом `panelBackgroundImage`.

«Скрыть панель аккаунтов» (`panelHidden`) выключает панель целиком вместе со всеми правками страницы; вернуть её можно только тумблером в «Общих настройках» Warlord Script (`shared/lib/panelVisibility.js`).

Перенос со старого скрипта (`lib/legacyPanel.js`) не опирается на его классы: ищет элементы с `onclick`, где есть пара «ключ из 32 символов, номер профиля» в кавычках, а контейнер с кнопками прячет сам.

## Оформление, окна и подписи (как в Warlord Helper)

- **«Имя в списке»** (Настройки → Оформление → Панель, поле `listNames`): сегмент из трёх режимов. «Имя и ник» — имя слева у аватарки, игровой ник справа мелким серым; «Только имя» и «Только ник» — единственный текст стоит у аватарки тем же шрифтом, что имя (в режиме «Только ник» пока ник грузится — скелетон, нет его — пусто). Данные игры для списка запрашиваются только в режимах с ником. Раньше был переключатель `showNicknames`: при чтении настроек «включён» превращается в «Имя и ник», «выключен» в «Только имя». В списке «Аккаунты» окна настроек в режиме «Только ник» вместо пустого заголовка показывается имя, пока ника нет.
- **Полоса прокрутки** (`shared/lib/overlayScrollbar.js`, `shared/components/OverlayScroll.jsx`, `shared/hooks/useOverlayScrollbar.js`, стили в `shared/styles.css`) — копия полосы Warlord Helper (`src/components/OverlayScroll.tsx`, `src/modals/useModalScrollbar.ts`): поверх содержимого, выше всего, ползунок размывает то, что под ним (`backdrop-filter`, цвет задаётся прозрачностью цвета, а не `opacity`, иначе размытие гасло бы), в окнах запас прокрутки меньше 8px за прокрутку не считается. Изменения полосы в Helper нужно переносить сюда.
- **Окно «Настройки»** (`components/SettingsModal.jsx`): виды стека (меню, раздел, форма аккаунта) остаются построенными, но скрытыми, пока открыт вид глубже, поэтому раскрытое и введённое в них цело при «Назад»; положение прокрутки каждого вида запоминается при переходе вглубь и возвращается после «Назад» (в Helper то же делают `useModalMemory` и `useKeepScroll`). Новый вид открывается сверху, окно закрыли совсем — следующее открытие начинается с чистого листа.
- **Подписи** (`shared/lib/hintText.js`, то же правило, что `src/lib/hintText.ts` в Helper): окна подтверждения и описания под жирным заголовком всегда с точкой (`hintText`); подпись под строкой настройки или полем ввода — одно предложение без точки, несколько с точкой у последнего (`fieldNote`). Новые подписи пропускаются через эти функции, а не пишутся с точкой или без неё вручную.
- **Перезагрузка расширения при открытой странице.** После обновления или перезагрузки расширения скрипты на уже открытой странице остаются «осиротевшими», и любое обращение к `chrome.*` бросает «Extension context invalidated». Поэтому все вызовы `chrome.storage` и `chrome.runtime` на странице обёрнуты в `try` (в том числе отписка `removeListener`), а `public/bridge.js` перед ответом проверяет `chrome.runtime.id` и, если контекст потерян, снимает свой обработчик. Новые вызовы `chrome.*` в коде страницы делаются так же. Исправляется обновлением страницы.

## Данные входа в игру (попап и мост для Warlord Helper)

Иконка расширения открывает попап (`popup.html` → `popup.js`, исходники в `src/game_auth/`): список аккаунтов на всех платформах (ВКонтакте, Яндекс, Одноклассники, VK Play, Мой Мир, EXE, Фотострана) с логином и паролем для Warlord Helper. Ничего искать в коде страницы и во вкладке Network не нужно: игра сама присылает логин и пароль в адресе каждого запроса к `game.php`, а `public/background.js` слушает такие запросы (`webRequest`, только `*.geronimo.su`, хосты площадок не нужны) и запоминает данные.

- Записи лежат в `chrome.storage.local` под ключом `gameAuth`: `{ vk1: { login, password, t }, vk2, ya, ok1, ok2, gm, mm1, mm2, ex, fs }`, по одной на сервер (коды как в Warlord Helper), повторный вход обновляет запись. У OK логин и пароль уже составные: `api_uid,UID` и `auth_sig,session_key`. Вкладки, где игра открыта сейчас, — в `chrome.storage.session`, ключ `gameAuthLive` (в попапе у такого аккаунта зелёная точка и он раскрыт).
- Берутся запросы из вкладок, кроме тех, что идут из Warlord Helper (`warlord-helper.website.yandexcloud.net`, мини-приложения `*.vk-apps.com`, GitHub Pages, localhost) и самого расширения: Helper читает чужие данные служебными «пустыми» аккаунтами. Клиент игры грузится с адресов разных площадок, поэтому «белого» списка источников нет. Пустые и недействительные данные (до входа клиент шлёт `auth_key=0`) отбрасываются.
- `public/bridge.js` (стоит на `vk.ru`) отвечает приложению Warlord Helper (`vk.ru/app7787242`, ссылки с `_id` и `/games/` тоже) на `postMessage`: `{ type: 'warlord-helper-request', id, action: 'ping' | 'get' }` → `{ type: 'warlord-extension-response', id, ok, version, accounts? }`. Отвечает только фрейму приложения (origin `https://warlord-helper.website.yandexcloud.net` или локальная разработка: `http://localhost:<любой порт>`, `http://127.0.0.1:<порт>`) на странице приложения, с проверкой, что окно — дочерний iframe страницы.

## ВКонтакте API и диагностика ошибок

Запросы к `api.vk.ru` идут только из `public/background.js` и только у панели аккаунтов (имена и аватарки, значки группы и приложения в её окне); Warlord Script к ВК API не обращается. Вызовы идут через общую очередь (не чаще двух в секунду и не больше 20 за 5 минут), ответы кэшируются в `chrome.storage.local` (`vkCache`: профили на 6 часов, картинки на сутки), одинаковые одновременные запросы делят один вызов. После ошибок лимитов (коды 6, 9, 29), капчи (14), неверного токена (5) и сетевых сбоев ВК не опрашивается, пока не пройдёт пауза (`chrome.storage.session`, ключ `vkPause`); при сбое отдаётся устаревший кэш.

Ошибка отрисовки панели или блока не убирает их молча: `src/shared/components/ErrorBoundary.jsx` показывает запасной вид с кнопкой «Повторить» и выводит ошибку в консоль страницы.

## Клиент игры с правками

Запрос `Game.js` игры (`/client/vk/20221228_1/`, версия в адресе зафиксирована) перенаправляется на нашу копию `public/game/Game.js` (правило в `public/rules.json`, `declarativeNetRequest`). Подмену можно выключить в «Настройки» → «Общие настройки» (поле `replaceGame` настроек панели): `background.js` включает и выключает набор правил `game` через `updateEnabledRulesets` при смене настройки, при запуске service worker и при обновлении расширения. Копия лежит в репозитории готовой и при сборке копируется в `build/` как есть.

Правки относительно оригинала: `R.SESSION_SAULT=T.Rand(1E6)` заменено на `R.SESSION_SAULT=0` (один `sslt` на все окна, как у Warlord Script) и удалена блокировка «игра открыта в нескольких окнах» (метка `one_wnd` в `G.get_answer`).

## Сборка

```bash
npm install
npm run build      # собирает build/ целиком и кладёт в неё build.zip для публикации (манифест в корне архива)
npm run watch      # пересборка при изменениях (и src/, и public/)
```

Папка `build` генерируется (в git не хранится) и содержит готовое расширение: `chrome://extensions` → «Режим разработчика» → «Загрузить распакованное расширение».

## Структура

```
src/
  account_manager/   Warlord Account Manager (точка входа main.jsx → content.js)
    components/      окно настроек и его разделы, форма аккаунта, строка аккаунта
    hooks/           аккаунты, настройки, фрейм игры, положение панели, перенос из старого расширения
    lib/             игровой API, хранилище, импорт и экспорт, адрес фрейма, положение панели на странице
    App.jsx, ManagerContext.js, styles.css, page.css
  script/            Warlord Script (точка входа main.jsx → script.js, probe.js → probe.js)
    components/      блок на странице профиля, разделы, подсказки, таблицы, баннеры, окно настроек и его разделы
    hooks/           настройки скрипта, номера профилей со страницы ВК
    lib/             запросы к серверам игры и разбор ответов, форматирование, настройки, контексты
    data/            справочники игры (боссы, лиги, питомцы, звания, локации, фоны)
    styles.css
  game_auth/         попап с данными входа в игру (точка входа main.jsx → popup.js)
  shared/            то, что нужно обеим частям: наблюдатель за DOM, обмен с background, ключи хранилища,
                     скачивание файла, хаб игры, ссылки на проект, тосты, хуки темы, картинок VK и занятого места
public/              статичные файлы расширения, копируются в build/ как есть: manifest.json, background.js (сетевые запросы,
                     вставка скриптов), game-frame.js (скрывает рекламный блок во фрейме игры), icons/
scripts/             сборка: build.mjs и purgeCss.mjs (вырезает из vkui.css правила компонентов, которых нет в бандле)
build/               результат сборки (public/ + content.js, script.js, probe.js, build.zip), его не редактируют
```

Тяжёлый `script.js` (React и VKUI) на страницы ВК заранее не ставится: лёгкий `probe.js` следит за страницей и просит background вставить его, когда появляется профиль. `page.css` — правки страницы ВК (высота фрейма игры, скрытие панели старого расширения): вшивается в `content.js` и подключается только пока панель на странице.

Имена файлов: компоненты — PascalCase (`AccountForm.jsx`), хуки — `useЧто-то.js`, остальные модули — camelCase (`gameApi.js`), контексты — PascalCase (`ManagerContext.js`), точки входа — `main.jsx`.

## Имена

Все наши имена начинаются с `Warlord`, чтобы не пересечься с классами, id и переменными самой страницы ВК и других расширений. Вложенные имена сохраняют префикс родителя: у Warlord Script всё начинается с `WarlordScript`, у Warlord Account Manager с `WarlordAccountManager`. Общие компоненты (`src/shared/`) принадлежат обеим частям, поэтому у них только `Warlord`.

- **Классы** — PascalCase + BEM: `Блок__элемент--модификатор`, элементы и модификаторы из нескольких слов в camelCase, без сокращений (`WarlordAccountManagerPanel__rowNickname`, `WarlordScriptSection--open`, `WarlordScriptStatGrid--columns3`). Классы VKUI (`vkui…`) и страницы ВК не трогаем.
- **Warlord Account Manager:** `WarlordAccountManager` (обёртка с темой), `WarlordAccountManagerLayer` (верхний слой), `WarlordAccountManagerPanel` (колонка со списком), `WarlordAccountManagerProfilePreview`, `WarlordAccountManagerForm`, `WarlordAccountManagerAccountsView`, `WarlordAccountManagerSettingsModal`, `WarlordAccountManagerHelpView`, `WarlordAccountManagerStorageView`.
- **Warlord Script:** `WarlordScript` (корень, темы `--dark`/`--light`), `WarlordScriptLayer` (слой подсказок), `WarlordScriptHeader`, `WarlordScriptTabs`, `WarlordScriptSection` (раскрывающийся раздел), `WarlordScriptStatGrid`, `WarlordScriptStatCard`, `WarlordScriptPlayerTable`, `WarlordScriptUserCard`, `WarlordScriptUserBadges`, `WarlordScriptRaidCard`, `WarlordScriptRichPopover`, `WarlordScriptAnnouncementList`, `WarlordScriptBannerGallery`, `WarlordScriptSettingsModal`, `WarlordScriptStorageView`, `WarlordScriptHelpList`, `WarlordScriptAppAvatar`, `WarlordScriptSkeleton`.
- **Общие:** `WarlordToast`, `WarlordToastList`.
- **id, data-атрибуты, пользовательские свойства CSS, анимации** — kebab-case с префиксом части (`warlord-account-manager-host`, `warlord-script-layer`, `data-warlord-account-manager-compact-game-page`, `--warlord-script-muted`, `--warlord-script-player-table-rows`, `warlord-script-skeleton-shimmer`); глобальные переменные скриптов — `window.__warlordAccountManager`, `__warlordScript`, `__warlordScriptProbe`; файлы экспорта — `warlord-account-manager-accounts.txt` и `warlord-script-settings.json`.
