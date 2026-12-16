import { useEffect, useState } from 'react';
import { Avatar, Separator, SimpleCell } from '@vkontakte/vkui';
import { Icon28Users3Outline } from '@vkontakte/icons';
import { send } from '../lib/messaging.js';

const GROUP = { screenName: 'wiki.timetrap', title: 'TIMETRAP: База Знаний', url: 'https://vk.ru/wiki.timetrap' };

// Аватарка сообщества: её достаёт background через API самой страницы ВК (см. vkGroup в public/background.js) и хранит сутки.
// Полученная держится и в памяти: меню настроек создаётся заново при каждом возврате из раздела, и без этого аватарка мигала бы
let memory = '';

function useGroupImage() {
	const [image, setImage] = useState(memory);
	useEffect(() => {
		let alive = true;
		send({ type: 'vk-group', id: GROUP.screenName }).then((result) => {
			if (!alive || !result.ok || !result.image) return;
			memory = result.image;
			setImage(result.image);
		});
		return () => { alive = false; };
	}, []);
	return image;
}

// Сообщество проекта: последний пункт меню окна настроек. Пока аватарки нет, показываем общий значок
export function ProjectLinks() {
	const image = useGroupImage();
	return (
		<>
			<Separator padding />
			<SimpleCell
				href={GROUP.url}
				target="_blank"
				rel="noopener noreferrer"
				before={image ? <Avatar size={28} src={image} /> : <Icon28Users3Outline />}
				subtitle="Сообщество проекта"
				chevron="always"
			>
				{GROUP.title}
			</SimpleCell>
		</>
	);
}
