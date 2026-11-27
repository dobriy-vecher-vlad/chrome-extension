import logoExe from './logos/exe.svg';
import logoFotostrana from './logos/fotostrana.svg';
import logoMail from './logos/mail.svg';
import logoOk from './logos/ok.svg';
import logoVk from './logos/vk.svg';
import logoVkPlay from './logos/vkplay.svg';
import logoYandex from './logos/yandex.svg';

// Серверы игры. Коды те же, что в Warlord Helper (vk1, vk2, ya, ok1, ok2, gm, mm1, mm2, ex, fs), порядок — как в приложении. Логотипы площадок — квадратные
// версии из media/images/main приложения (logo_*.svg): Avatar сам скругляет их (у приложения свои, logo_*_superellipse.svg).
export const SERVERS = {
	vk1: { name: 'Эрмун', platform: 'ВКонтакте', logo: logoVk },
	vk2: { name: 'Антарес', platform: 'ВКонтакте', logo: logoVk },
	ya: { name: 'Эрмун', platform: 'Яндекс', logo: logoYandex },
	ok1: { name: 'Эрмун', platform: 'Одноклассники', logo: logoOk },
	ok2: { name: 'Антарес', platform: 'Одноклассники', logo: logoOk },
	gm: { name: 'Эрмун', platform: 'VK Play', logo: logoVkPlay },
	mm1: { name: 'Эрмун', platform: 'Мой Мир', logo: logoMail },
	mm2: { name: 'Антарес', platform: 'Мой Мир', logo: logoMail },
	ex: { name: 'Эрмун', platform: 'EXE', logo: logoExe },
	fs: { name: 'Эрмун', platform: 'Фотострана', logo: logoFotostrana },
};

const ORDER = Object.keys(SERVERS);

// Поля аккаунта для показа и копирования
export const fieldsOf = (record) => [
	{ key: 'login', label: 'Логин', value: record.login },
	{ key: 'password', label: 'Пароль', value: record.password },
];

// Список для показа: сначала аккаунт из открытой вкладки, дальше недавно использованные; неизвестные коды отбрасываются
export function listAccounts(accounts, liveServer) {
	return ORDER.filter((server) => accounts && accounts[server] && accounts[server].login && accounts[server].password)
		.map((server) => ({ server, record: accounts[server], live: server === liveServer }))
		.sort((a, b) => Number(b.live) - Number(a.live) || (b.record.t || 0) - (a.record.t || 0));
}
