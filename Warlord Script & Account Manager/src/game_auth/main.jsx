import { createRoot } from 'react-dom/client';
import vkuiCss from '@vkontakte/vkui/dist/vkui.css';
import sharedCss from '../shared/styles.css';
import ownCss from './styles.css';
import { App } from './App.jsx';

// Попап (popup.html): данные входа в игру на всех платформах. Обычная страница расширения, поэтому стили подключаем в <head>
// (Shadow DOM, как у панели на странице ВК, здесь не нужен).
// Плотность VKUI (compact/regular) выбирают media-запросы по высоте окна, а окно попапа подгоняется под содержимое: чем больше
// полей, тем выше окно, и размеры шрифтов и полей «прыгали» бы от аккаунта к аккаунту. Закрепляем компактную плотность
// (как у панели на странице ВК на компьютере): «компактный» запрос действует всегда, «обычный» (по высоте от 415px) никогда.
const fixedDensityCss = vkuiCss
	.replace(/@media\s*\(max-height:\s*414\.9px\)\s*,\s*\(pointer:\s*fine\)\s*and\s*\(min-width:\s*768px\)/g, '@media all')
	.replace(/@media\s*\(max-width:\s*767\.9px\)\s*and\s*\(min-height:\s*415px\)[^{]*/g, '@media not all ');

const style = document.createElement('style');
style.textContent = fixedDensityCss + sharedCss + ownCss;
document.head.append(style);

createRoot(document.getElementById('root')).render(<App />);
