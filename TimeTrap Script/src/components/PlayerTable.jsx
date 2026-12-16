import { Avatar, SimpleCell } from '@vkontakte/vkui';
import { calcInitialsAvatarColor } from '../lib/format.js';
import { Rich } from './Hints.jsx';

const noop = () => {};

// Строка таблицы: номер, (аватар), ячейки. rows: [{ title, right }]
export function TableRow({ user = {}, index = 0, rows = [], tooltip = false, tooltipSize = 320 }) {
	const hasAvatar = typeof user.avatar !== 'undefined';
	const gap = 8;
	const keyWidth = 32;
	const avatarWidth = 32;
	const nameWidth = 25;
	const rest = rows.length - 1;
	const columns = `${keyWidth}px ${hasAvatar ? `${avatarWidth}px ` : ''}${nameWidth}% repeat(${rest}, calc(${(100 - nameWidth) / rest}% - ${(keyWidth + (hasAvatar ? avatarWidth : 0) + gap * (rows.length + (hasAvatar ? 1 : 0))) / rest}px))`;
	const cell = (
		<SimpleCell {...(user.vkId ? { href: `https://vk.ru/id${user.vkId}`, target: '_blank' } : { onClick: noop })} className="TimeTrapScriptPlayerTable__row">
			<div className="TimeTrapScriptPlayerTable__rowContent" style={{ gridTemplateColumns: columns, gridGap: gap, minHeight: avatarWidth }}>
				<div className="TimeTrapScriptPlayerTable__cell TimeTrapScriptPlayerTable__cell--index" title={String(index)}><span>{index}</span></div>
				{hasAvatar && (
					<div className="TimeTrapScriptPlayerTable__cell TimeTrapScriptPlayerTable__cell--avatar">
						<Avatar className="TimeTrapScriptAppAvatar" size={avatarWidth} gradientColor={calcInitialsAvatarColor(user.vkId || user.id || 0)} initials={user.tag || '#'} />
					</div>
				)}
				{rows.map((row, x) => (
					<div key={x} className="TimeTrapScriptPlayerTable__cell" title={typeof row.title === 'string' ? row.title : undefined} style={{ justifyContent: row.right ? 'flex-end' : 'space-between' }}>
						<span>{row.title}</span>
					</div>
				))}
			</div>
		</SimpleCell>
	);
	return tooltip ? <Rich content={tooltip} size={tooltipSize}>{cell}</Rich> : cell;
}
