import { useEffect, useState } from 'react';
import { Avatar, Footer, IconButton, Link, Placeholder, Separator, SimpleCell, Spinner } from '@vkontakte/vkui';
import {
	Icon16DropdownOutline,
	Icon20HomeOutline,
	Icon20Stars,
	Icon20UserOutline,
	Icon20Users3Outline,
	Icon24SadFaceOutline,
} from '@vkontakte/icons';
import { OverlayScroll } from './OverlayScroll.jsx';
import { CLAN_LIMIT, loadPlayer } from '../lib/playerApi.js';
import { buildPhrase, dateForm, numberForm, numberSpaces, parseDate } from '../lib/format.js';
import { Actions, Banners } from './Banners.jsx';
import { Hint, Rich } from './Hints.jsx';
import { TableRow } from './PlayerTable.jsx';
import { UserCard, UserIcons } from './UserCard.jsx';
import LOCATIONS from '../data/locations.json';

const RANGS = ['командир', 'офицер', 'сержант', 'рядовой', 'новичок'];
const DAY = 1000 * 60 * 60 * 24;
const people = ['участник', 'участника', 'участников'];
const days = ['день', 'дня', 'дней'];

// Карточка с одним показателем: значение, подпись под ним и необязательная подсказка
function Stat({ label, value, tip, after, rich }) {
	let cell = <SimpleCell hasHover={false} hasActive={false} subtitle={label} after={after}>{value}</SimpleCell>;
	if (rich) cell = <Rich content={rich}>{cell}</Rich>;
	else if (tip) cell = <Hint text={tip}>{cell}</Hint>;
	return <div className="DeadLandScriptStatCard">{cell}</div>;
}

// Ряд карточек: size — сколько их в строке (xs 4, s 3, m 2, l 1)
const GRID_COLUMNS = { xs: 4, s: 3, m: 2, l: 1 };
const Grid = ({ size, children }) => <div className={`DeadLandScriptStatGrid DeadLandScriptStatGrid--columns${GRID_COLUMNS[size]}`}>{children}</div>;

// Раскрывающийся раздел. В раскрытом состоянии одновременно только один (управляет родитель).
// Содержимое создаётся при первом раскрытии, а не заранее: в закрытом составе клана десятки элементов.
function Section({ id, open, onToggle, icon, title, subtitle, children }) {
	const [mounted, setMounted] = useState(open);
	if (open && !mounted) setMounted(true);
	return (
		<div className={open ? 'DeadLandScriptSection DeadLandScriptSection--open' : 'DeadLandScriptSection'}>
			<SimpleCell
				className="DeadLandScriptSection__summary"
				aria-expanded={open}
				onClick={() => onToggle(id, !open)}
				after={<IconButton label="Подробнее"><Icon16DropdownOutline width={16} height={16} style={{ padding: 8 }} /></IconButton>}
				subtitle={subtitle}
				before={<Avatar size={32} className="DeadLandScriptAppAvatar" noBorder>{icon}</Avatar>}
			>
				{title}
			</SimpleCell>
			<div className="DeadLandScriptSection__body">
				<div className="DeadLandScriptSection__content">{mounted && children}</div>
			</div>
		</div>
	);
}

const lines = (list) => list.map((line, index) => <span key={index}>{index ? <br /> : null}{line}</span>);
const daysAgo = (ms) => Math.floor(Number(ms || 0) / DAY);

const memberSorters = [
	(a, b) => (a.rang || 99) - (b.rang || 99),
	(a, b) => b.dmg - a.dmg,
	(a, b) => b.hp - a.hp,
	(a, b) => a.date[1] - b.date[1], // дата — сколько прошло с последнего входа: меньше — недавнее
];

function PlayerSections({ data, settings, open, onToggle }) {
	const { profile, clan } = data;
	const clanSections = clan && !clan.hidden && !clan.failed;
	const clanName = profile.clan ? (clanSections ? clan.name : profile.clan) : 'Нет клана';
	return (
		<>
			{settings.showBanners && (
				<>
					{data.statuses.banners.length ? <Banners banners={data.statuses.banners} /> : false}
					{data.statuses.actions.length ? <Actions actions={data.statuses.actions} /> : false}
				</>
			)}
			<Section
				id="profile"
				open={open.has('profile')}
				onToggle={onToggle}
				icon={<Icon20UserOutline />}
				title="Характеристики игрока"
				subtitle={`${profile.name}, ${numberSpaces(profile.lvl)} уровень и ${numberSpaces(profile.dmg)} урона`}
			>
				<Grid size="s">
					<Stat
						label="номер профиля"
						after={<UserIcons user={profile} />}
						rich={<UserCard user={profile} />}
						value={<Link href={`https://vk.ru/id${profile.vkId}`} target="_blank">{profile.id}</Link>}
					/>
					<Stat label="никнейм" value={profile.name} />
					<Stat
						label={profile.clan && !clanSections ? 'номер клана' : 'клан'}
						value={clanName}
						tip={profile.clan
							? lines([`Ранг ${RANGS[profile.rang - 1] || 'неизвестен'}`, `Стаж ${buildPhrase({ number: daysAgo(profile.date[2]), after: days })}`])
							: 'Игрок не состоит в клане'}
					/>
				</Grid>
				<Grid size="xs">
					<Stat label="уровень" value={numberSpaces(profile.lvl)} tip={`${numberSpaces(profile.exp)} опыта`} />
					<Stat label="здоровье" value={numberSpaces(profile.hp)} />
					<Stat label="урон" value={numberSpaces(profile.dmg)} />
					<Stat label="защита" value={numberSpaces(profile.def)} />
				</Grid>
			</Section>
			{settings.showExtra && <ExtraSection profile={profile} open={open.has('extra')} onToggle={onToggle} />}
			{profile.clan && (settings.showClan || settings.showClanPersonnel) ? (
				<>
					<Separator padding />
					{clan?.hidden && <Footer>Информация клана скрыта</Footer>}
					{clan?.failed && <Footer>Не удалось загрузить данные клана</Footer>}
					{clanSections && settings.showClan && <ClanSection clan={clan} open={open.has('clan')} onToggle={onToggle} />}
					{clanSections && settings.showClanPersonnel && <PersonnelSection clan={clan} sorting={settings.sortingClanPersonnel} open={open.has('personnel')} onToggle={onToggle} />}
				</>
			) : false}
		</>
	);
}

function ExtraSection({ profile, open, onToggle }) {
	const firstDays = daysAgo(profile.date[0]);
	const years = Math.floor(firstDays / 365);
	const location = LOCATIONS.find((item) => item.id === profile.location);
	const locationNote = location?.description && location.description.replace(/\.$/, '') !== location.title ? location.description : '';
	return (
		<Section
			id="extra"
			open={open}
			onToggle={onToggle}
			icon={<Icon20Stars />}
			title="Прочие характеристики игрока"
			subtitle={`Первый вход ${buildPhrase({ number: firstDays, after: days })} назад, последний ${dateForm(parseDate(profile.date[1], profile.at), 'large')}`}
		>
			<Grid size="s">
				<Stat
					label={numberForm(firstDays, ['день в игре', 'дня в игре', 'дней в игре'])}
					value={numberSpaces(firstDays)}
					tip={`${buildPhrase({ number: years, after: ['год', 'года', 'лет'] })} и ${buildPhrase({ number: firstDays - 365 * years, after: days })}`}
				/>
				<Stat label="первый вход в игру" value={dateForm(parseDate(profile.date[0], profile.at), 'large')} tip={dateForm(parseDate(profile.date[0], profile.at))} />
				<Stat label="последний вход в игру" value={dateForm(parseDate(profile.date[1], profile.at), 'large')} tip={dateForm(parseDate(profile.date[1], profile.at))} />
			</Grid>
			<Grid size="l">
				<Stat label="текущая локация" value={location?.title || `Локация ${profile.location}`} tip={locationNote || undefined} />
			</Grid>
		</Section>
	);
}

function ClanSection({ clan, open, onToggle }) {
	return (
		<Section
			id="clan"
			open={open}
			onToggle={onToggle}
			icon={<Icon20HomeOutline />}
			title="Характеристики клана"
			subtitle={`${clan.name}, ${numberSpaces(clan.lvl)} уровень и ${buildPhrase({ number: clan.members.length, after: people })} в составе`}
		>
			<Grid size="s">
				<div className="DeadLandScriptStatCard">
					{clan.leader ? (
						<Rich content={<UserCard user={clan.leader} />}>
							<SimpleCell hasHover={false} hasActive={false} subtitle="командир" after={<UserIcons user={clan.leader} />}>
								<Link href={`https://vk.ru/id${clan.leader.vkId}`} target="_blank">{clan.leader.name}</Link>
							</SimpleCell>
						</Rich>
					) : <SimpleCell hasHover={false} hasActive={false} subtitle="командир">Нет командира</SimpleCell>}
				</div>
				<Stat label="номер клана" value={numberSpaces(clan.id)} />
				<Stat label="уровень" value={numberSpaces(clan.lvl)} tip={`${numberSpaces(clan.exp)} опыта`} />
				<Stat label="состав" value={`${clan.members.length} из ${CLAN_LIMIT}`} />
				<Stat label="опыт" value={numberSpaces(clan.exp)} />
				<Stat label="вступление" value={clan.byRequest ? 'По заявке' : 'Свободное'} />
			</Grid>
		</Section>
	);
}

function PersonnelSection({ clan, sorting, open, onToggle }) {
	const members = clan.members;
	let body;
	if (!members.length) {
		body = <Footer>нет участников в составе</Footer>;
	} else {
		const total = (key) => members.map((member) => member[key] || 0).reduce((x, y) => x + y, 0);
		const sumLvl = total('lvl');
		const sumHp = total('hp');
		const sumDmg = total('dmg');
		body = (
			<>
				<Grid size="xs">
					<Stat label="состав" value={`${members.length} из ${CLAN_LIMIT}`} />
					<Stat label="средний уровень" value={numberSpaces(Math.floor(sumLvl / members.length))} tip={`${numberSpaces(sumLvl)} суммарный уровень`} />
					<Stat label="среднее здоровье" value={numberSpaces(Math.floor(sumHp / members.length))} tip={`${numberSpaces(sumHp)} суммарное здоровье`} />
					<Stat label="средний урон" value={numberSpaces(Math.floor(sumDmg / members.length))} tip={`${numberSpaces(sumDmg)} суммарный урон`} />
				</Grid>
				<OverlayScroll className="DeadLandScriptPlayerTable">
					{members.slice().sort(memberSorters[sorting - 1] || memberSorters[0]).map((member, x) => (
						<TableRow
							key={member.id}
							user={member}
							index={x + 1}
							rows={[
								{ title: member.name },
								{ title: RANGS[member.rang - 1] || '' },
								{ title: `${numberSpaces(member.hp)} HP` },
								{ title: `${numberSpaces(member.dmg)} DMG` },
								{ title: parseDate(member.date[1], member.at).toLocaleDateString('ru'), right: true },
							]}
							tooltip={<UserCard user={member} />}
						/>
					))}
				</OverlayScroll>
			</>
		);
	}
	return (
		<Section
			id="personnel"
			open={open}
			onToggle={onToggle}
			icon={<Icon20Users3Outline />}
			title="Состав клана"
			subtitle={`${buildPhrase({ number: members.length, after: people })} в составе`}
		>
			{body}
		</Section>
	);
}

// Содержимое блока: загружает данные игрока и показывает их, а пока грузит или при ошибке показывает подсказку.
// reloadKey меняется, когда нужно загрузить заново.
export function Content({ from, to, settings, reloadKey, onLoaded }) {
	const [hint, setHint] = useState('Загружаем данные');
	const [error, setError] = useState(null);
	const [data, setData] = useState(null);
	const [open, setOpen] = useState(() => new Set());

	useEffect(() => {
		let alive = true;
		const cancel = new AbortController();
		setHint('Загружаем данные');
		setError(null);
		setData(null);
		setOpen(new Set());
		(async () => {
			try {
				const result = await loadPlayer({ from, to, settings, signal: cancel.signal, onHint: (text) => alive && setHint(text) });
				if (!alive) return;
				setData(result);
				setOpen(new Set(['profile'])); // сначала раскрыты характеристики игрока
			} catch (failure) {
				if (!alive) return;
				setError(failure?.message || 'Ошибка при чтении данных');
			}
			if (alive) onLoaded?.();
		})();
		return () => {
			alive = false;
			cancel.abort();
		};
	}, [to, reloadKey]);

	if (data) {
		// раскрывая раздел, закрываем остальные
		const toggle = (id, opened) => setOpen((current) => {
			if (opened === current.has(id)) return current;
			if (opened) return new Set([id]);
			const next = new Set(current);
			next.delete(id);
			return next;
		});
		return <PlayerSections data={data} settings={settings} open={open} onToggle={toggle} />;
	}
	return (
		<Placeholder.Container stretched>
			<Placeholder.Icon>{error ? <Icon24SadFaceOutline /> : <Spinner size="m" />}</Placeholder.Icon>
			<Placeholder.Description>{error || hint}</Placeholder.Description>
		</Placeholder.Container>
	);
}
