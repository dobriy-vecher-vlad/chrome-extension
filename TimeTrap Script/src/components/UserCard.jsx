import { Avatar, Button, ButtonGroup, Link, SimpleCell } from '@vkontakte/vkui';
import { Icon16Cancel, Icon16ChevronOutline, Icon16Crown, Icon16Done, Icon16Flash, Icon16User } from '@vkontakte/icons';
import { calcInitialsAvatarColor } from '../lib/format.js';
import { Hint } from './Hints.jsx';

// Значки игрока: порядочный, недобросовестный, разработчик, заместитель и глава клана
export const UserIcons = ({ user = {}, embedded = false }) => (
	<>
		{user.isVerified && <Hint embedded={embedded} maxWidth={240} text="Порядочный игрок"><Icon16Done /></Hint>}
		{user.isBad && <Hint embedded={embedded} maxWidth={240} text="Недобросовестный игрок"><Icon16Cancel /></Hint>}
		{user.isAdmin && <Hint embedded={embedded} maxWidth={240} text="Разработчик расширения"><Icon16Flash /></Hint>}
		{user.isDeputy && <Hint embedded={embedded} maxWidth={240} text="Заместитель главы клана"><Icon16User /></Hint>}
		{user.isLeader && <Hint embedded={embedded} maxWidth={240} text="Глава клана"><Icon16Crown /></Hint>}
	</>
);

// Карточка игрока в подсказке: имя, ссылка, номера на других площадках и кнопки «Открыть» и «Написать»
export const UserCard = ({ user }) => (
	<div className="TimeTrapScriptUserCard">
		<SimpleCell
			hasHover={false}
			hasActive={false}
			before={<Avatar className="TimeTrapScriptAppAvatar" size={48} gradientColor={calcInitialsAvatarColor(user.vkId || user.id || 0)} initials={user.tag || '#'} />}
			badgeAfterTitle={<span className="TimeTrapScriptUserBadges"><UserIcons user={user} embedded /></span>}
			subtitle={<Link href={`https://vk.ru/id${user.vkId}`} target="_blank">vk.ru/id{user.vkId}</Link>}
		>
			{user.name}
		</SimpleCell>
		{user.platforms?.length > 1 ? (
			<div className="TimeTrapScriptUserCard__platforms">
				{user.platforms.map((item) => `${item.title}: ${item.id}`).join(' · ')}
			</div>
		) : false}
		<ButtonGroup mode="horizontal" gap="s" stretched>
			<Button href={`https://vk.ru/id${user.vkId}`} target="_blank" after={<Icon16ChevronOutline />} appearance="accent" mode="secondary" size="m" stretched>Открыть</Button>
			<Button href={`https://vk.ru/im?sel=${user.vkId}`} target="_blank" after={<Icon16ChevronOutline />} appearance="accent" mode="secondary" size="m" stretched>Написать</Button>
		</ButtonGroup>
	</div>
);
