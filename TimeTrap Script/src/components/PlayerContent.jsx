import { useEffect, useState } from 'react';
import { Avatar, Footer, IconButton, Link, Placeholder, Separator, SimpleCell, Spinner } from '@vkontakte/vkui';
import {
	Icon16DropdownOutline,
	Icon20HomeOutline,
	Icon20ShieldLineOutline,
	Icon20Stars,
	Icon20UserOutline,
	Icon20Users3Outline,
	Icon24SadFaceOutline,
} from '@vkontakte/icons';
import { OverlayScroll } from './OverlayScroll.jsx';
import { loadPlayer } from '../lib/playerApi.js';
import { buildPhrase, dateForm, numberForm, numberSpaces, parseDate } from '../lib/format.js';
import { Actions, Banners } from './Banners.jsx';
import { Hint, Rich } from './Hints.jsx';
import { TableRow } from './PlayerTable.jsx';
import { UserCard, UserIcons } from './UserCard.jsx';

const RANGS = ['глава', 'заместитель главы', 'лейтенант', 'капитан', 'сержант', 'рядовой'];
const EPOCHS = ['Средневековье', 'Заражение', 'Война', 'Будущее'];
const DAY = 1000 * 60 * 60 * 24;
const people = ['участник', 'участника', 'участников'];
const days = ['день', 'дня', 'дней'];

// Улучшения клана (u1…u9): название и что даёт уровень
const UPGRADES = [
	{ title: 'обыск', tip: (n) => `На ${n * 10}% больше серебра и инструментов за победу над боссом` },
	{ title: 'дисциплина', tip: (n) => `На ${buildPhrase({ number: n * 2, after: ['место', 'места', 'мест'] })} больше в составе клана` },
	{ title: 'боевой дух', tip: (n) => `На ${n * 10}% больше опыта за победу над боссом` },
	{ title: 'командный дух', tip: (n) => `На ${buildPhrase({ number: n * 5, after: ['минуту', 'минуты', 'минут'] })} быстрее восстановление удара` },
	{ title: 'взрывная волна', tip: (n) => `Урон от разрывных гранат больше на ${numberSpaces(n * 25)}` },
	{ title: 'стена огня', tip: (n) => `Урон от зажигательных гранат больше на ${numberSpaces(n * 30)}` },
	{ title: 'плазменный взрыв', tip: (n) => `Урон от плазменных гранат больше на ${numberSpaces(n * 45)}` },
	{ title: 'ярость', tip: (n) => `Лимит побед над боссом больше на ${numberSpaces(n)}` },
	{ title: 'гладиатор', tip: (n) => `Дневной лимит боёв на арене больше на ${numberSpaces(n)}` },
];

// Карточка с одним показателем: значение, подпись под ним и необязательная подсказка
function Stat({ label, value, tip, after, rich }) {
	let cell = <SimpleCell hasHover={false} hasActive={false} subtitle={label} after={after}>{value}</SimpleCell>;
	if (rich) cell = <Rich content={rich}>{cell}</Rich>;
	else if (tip) cell = <Hint text={tip}>{cell}</Hint>;
	return <div className="TimeTrapScriptStatCard">{cell}</div>;
}

// Ряд карточек: size — сколько их в строке (xs 4, s 3, m 2, l 1)
const GRID_COLUMNS = { xs: 4, s: 3, m: 2, l: 1 };
const Grid = ({ size, children }) => <div className={`TimeTrapScriptStatGrid TimeTrapScriptStatGrid--columns${GRID_COLUMNS[size]}`}>{children}</div>;

// Раскрывающийся раздел. В раскрытом состоянии одновременно только один (управляет родитель).
// Содержимое создаётся при первом раскрытии, а не заранее: в закрытом составе клана десятки элементов.
function Section({ id, open, onToggle, icon, title, subtitle, children }) {
	const [mounted, setMounted] = useState(open);
	if (open && !mounted) setMounted(true);
	return (
		<div className={open ? 'TimeTrapScriptSection TimeTrapScriptSection--open' : 'TimeTrapScriptSection'}>
			<SimpleCell
				className="TimeTrapScriptSection__summary"
				aria-expanded={open}
				onClick={() => onToggle(id, !open)}
				after={<IconButton label="Подробнее"><Icon16DropdownOutline width={16} height={16} style={{ padding: 8 }} /></IconButton>}
				subtitle={subtitle}
				before={<Avatar size={32} className="TimeTrapScriptAppAvatar" noBorder>{icon}</Avatar>}
			>
				{title}
			</SimpleCell>
			<div className="TimeTrapScriptSection__body">
				<div className="TimeTrapScriptSection__content">{mounted && children}</div>
			</div>
		</div>
	);
}

const lines = (list) => list.map((line, index) => <span key={index}>{index ? <br /> : null}{line}</span>);
const daysAgo = (ms) => Math.floor(Number(ms || 0) / DAY);

const memberSorters = [
	(a, b) => (a.rang || 99) - (b.rang || 99),
	(a, b) => b.dmg - a.dmg,
	(a, b) => b.eq - a.eq,
	(a, b) => a.date[0] - b.date[0], // дата — сколько прошло с первого входа: меньше — недавнее
];

function PlayerSections({ data, settings, open, onToggle }) {
	const { profile, clan } = data;
	const clanLoaded = clan && !clan.hidden && !clan.failed;
	const clanName = profile.clan ? (clanLoaded ? clan.name : profile.clan) : 'Нет клана';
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
						label={profile.clan && !clanLoaded ? 'номер клана' : 'клан'}
						value={clanName}
						tip={profile.clan
							? lines([`Ранг ${RANGS[profile.rang - 1] || 'неизвестен'}`, `${numberSpaces(profile.clanExp)} опыта для клана`])
							: 'Игрок не состоит в клане'}
					/>
					<Stat label="уровень" value={numberSpaces(profile.lvl)} tip={`${numberSpaces(profile.exp)} опыта`} />
					<Stat label="экипировка" value={numberSpaces(profile.eq)} />
					<Stat label="урон" value={numberSpaces(profile.dmg)} />
				</Grid>
			</Section>
			{settings.showExtra && <ExtraSection profile={profile} open={open.has('extra')} onToggle={onToggle} />}
			{profile.clan && (settings.showClan || settings.showClanUpgrades || settings.showClanPersonnel) ? (
				<>
					<Separator padding />
					{clan?.hidden && <Footer>Информация клана скрыта</Footer>}
					{clan?.failed && <Footer>Не удалось загрузить данные клана</Footer>}
					{clanLoaded && settings.showClan && <ClanSection clan={clan} open={open.has('clan')} onToggle={onToggle} />}
					{clanLoaded && settings.showClanUpgrades && <UpgradesSection clan={clan} open={open.has('upgrades')} onToggle={onToggle} />}
					{clanLoaded && settings.showClanPersonnel && <PersonnelSection clan={clan} sorting={settings.sortingClanPersonnel} open={open.has('personnel')} onToggle={onToggle} />}
				</>
			) : false}
		</>
	);
}

function ExtraSection({ profile, open, onToggle }) {
	const firstDays = daysAgo(profile.date[0]);
	const years = Math.floor(firstDays / 365);
	const epoch = EPOCHS[profile.epoch - 1] || `Эпоха ${profile.epoch}`;
	return (
		<Section
			id="extra"
			open={open}
			onToggle={onToggle}
			icon={<Icon20Stars />}
			title="Прочие характеристики игрока"
			subtitle={`Первый вход ${buildPhrase({ number: firstDays, after: days })} назад, эпоха ${epoch}`}
		>
			<Grid size="s">
				<Stat label="пол персонажа" value={profile.sex === 2 ? 'Мужской' : 'Женский'} />
				<Stat
					label={numberForm(firstDays, ['день в игре', 'дня в игре', 'дней в игре'])}
					value={numberSpaces(firstDays)}
					tip={`${buildPhrase({ number: years, after: ['год', 'года', 'лет'] })} и ${buildPhrase({ number: firstDays - 365 * years, after: days })}`}
				/>
				<Stat label="первый вход в игру" value={dateForm(parseDate(profile.date[0], profile.at), 'large')} tip={dateForm(parseDate(profile.date[0], profile.at))} />
				<Stat label="имя питомца" value={profile.pet.name || 'Нет питомца'} />
				<Stat label="уровень питомца" value={numberSpaces(profile.pet.lvl)} tip={`${numberSpaces(profile.pet.exp)} опыта`} />
				<Stat label="текущая эпоха" value={epoch} tip={`Эпоха ${profile.epoch} из ${EPOCHS.length}`} />
			</Grid>
		</Section>
	);
}

function ClanSection({ clan, open, onToggle }) {
	const upgrades = clan.upgrades.reduce((x, y) => x + y, 0);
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
				<div className="TimeTrapScriptStatCard">
					{clan.leader ? (
						<Rich content={<UserCard user={clan.leader} />}>
							<SimpleCell hasHover={false} hasActive={false} subtitle="глава" after={<UserIcons user={clan.leader} />}>
								<Link href={`https://vk.ru/id${clan.leader.vkId}`} target="_blank">{clan.leader.name}</Link>
							</SimpleCell>
						</Rich>
					) : <SimpleCell hasHover={false} hasActive={false} subtitle="глава">Нет главы</SimpleCell>}
				</div>
				<Stat label="номер клана" value={numberSpaces(clan.id)} />
				<Stat label="уровень" value={numberSpaces(clan.lvl)} tip={`${numberSpaces(clan.exp)} опыта`} />
				<Stat label="очки навыков" value={numberSpaces(clan.skillPoints)} tip={buildPhrase({ number: upgrades, after: ['улучшение', 'улучшения', 'улучшений'] })} />
				<Stat
					label="состав"
					value={`${clan.members.length} из ${clan.limit}`}
					tip={lines(['+10 стандартных мест', `+${buildPhrase({ number: clan.upgrades[1] * 2, after: ['место', 'места', 'мест'] })} за ${clan.upgrades[1]} уровень «Дисциплины»`])}
				/>
				<Stat label={numberForm(clan.invitations, ['приглашение', 'приглашения', 'приглашений'])} value={numberSpaces(clan.invitations)} />
			</Grid>
		</Section>
	);
}

function UpgradesSection({ clan, open, onToggle }) {
	const total = clan.upgrades.reduce((x, y) => x + y, 0);
	return (
		<Section
			id="upgrades"
			open={open}
			onToggle={onToggle}
			icon={<Icon20ShieldLineOutline />}
			title="Улучшения клана"
			subtitle={`${buildPhrase({ number: total, before: ['Прокачен', 'Прокачено', 'Прокачено'], after: ['уровень', 'уровня', 'уровней'] })}, ${buildPhrase({ number: clan.skillPoints, after: ['очко', 'очка', 'очков'] })} навыков свободно`}
		>
			<Grid size="s">
				{UPGRADES.map((upgrade, index) => (
					<Stat key={upgrade.title} label={upgrade.title} value={numberSpaces(clan.upgrades[index])} tip={upgrade.tip(clan.upgrades[index])} />
				))}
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
		const sumEq = total('eq');
		const sumDmg = total('dmg');
		body = (
			<>
				<Grid size="xs">
					<Stat label="состав" value={`${members.length} из ${clan.limit}`} />
					<Stat label="средний уровень" value={numberSpaces(Math.floor(sumLvl / members.length))} tip={`${numberSpaces(sumLvl)} суммарный уровень`} />
					<Stat label="средняя экипировка" value={numberSpaces(Math.floor(sumEq / members.length))} tip={`${numberSpaces(sumEq)} суммарная экипировка`} />
					<Stat label="средний урон" value={numberSpaces(Math.floor(sumDmg / members.length))} tip={`${numberSpaces(sumDmg)} суммарный урон`} />
				</Grid>
				<OverlayScroll className="TimeTrapScriptPlayerTable">
					{members.slice().sort(memberSorters[sorting - 1] || memberSorters[0]).map((member, x) => (
						<TableRow
							key={member.id}
							user={member}
							index={x + 1}
							rows={[
								{ title: member.name },
								{ title: RANGS[member.rang - 1] || '' },
								{ title: `${numberSpaces(member.eq)} EQ` },
								{ title: `${numberSpaces(member.dmg)} DMG` },
								{ title: parseDate(member.date[0], member.at).toLocaleDateString('ru'), right: true },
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
