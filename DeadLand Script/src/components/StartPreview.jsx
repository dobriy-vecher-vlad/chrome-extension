import { Button } from '@vkontakte/vkui';

const Skeleton = ({ width, height, radius }) => <div className="DeadLandScriptSkeleton" style={{ width, height, borderRadius: radius }} />;

// Строка свёрнутого раздела: значок и две строки текста
function SectionRow({ title, subtitle }) {
	return (
		<div className="DeadLandScriptStartPreview__row">
			<Skeleton width={32} height={32} radius="50%" />
			<div className="DeadLandScriptStartPreview__lines">
				<Skeleton width={title} height={12} />
				<Skeleton width={subtitle} height={10} />
			</div>
		</div>
	);
}

// Стартовый вид блока: макет будущих данных (раскрытый раздел с карточками и несколько свёрнутых) и поверх него кнопка загрузки.
// Макет показывает, что именно появится, а кнопка — что для этого нужно нажать.
export function StartPreview({ onLoad, busy }) {
	return (
		<div className="DeadLandScriptStartPreview">
			<div className="DeadLandScriptStartPreview__mock" aria-hidden="true">
				<SectionRow title={110} subtitle={170} />
				<div className="DeadLandScriptStartPreview__grid">
					{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} height={44} radius={10} />)}
				</div>
				<SectionRow title={90} subtitle={140} />
				<SectionRow title={130} subtitle={110} />
			</div>
			<div className="DeadLandScriptStartPreview__action">
				<Button size="l" mode="primary" loading={busy} onClick={onLoad}>Показать характеристики</Button>
			</div>
		</div>
	);
}
