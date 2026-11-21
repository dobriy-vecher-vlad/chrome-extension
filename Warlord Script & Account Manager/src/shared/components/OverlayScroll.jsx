import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { attachOverlayScrollbar } from '../lib/overlayScrollbar.js';

// Прокручиваемый блок с полосой поверх содержимого (как в Warlord Helper). Сама полоса — shared/lib/overlayScrollbar.js; для
// окон VKUI, где прокручивает не наш блок, есть хук shared/hooks/useOverlayScrollbar.js.
// className — внешний блок (его height, max-height, min-height и поля; прокручиваемая область берёт высоты у него по наследству),
// viewportClassName — раскладка содержимого, locked — без прокрутки. Ref отдаёт прокручиваемую область.
export const OverlayScroll = forwardRef(function OverlayScroll({ className, style, viewportClassName, locked = false, onScroll, children }, ref) {
	const view = useRef(null);
	const scrollbar = useRef(null);
	useImperativeHandle(ref, () => view.current, []);

	useLayoutEffect(() => {
		scrollbar.current = attachOverlayScrollbar(view.current, { locked });
		return () => {
			scrollbar.current.destroy();
			scrollbar.current = null;
		};
		// locked читается при подключении, дальше его меняет эффект ниже
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	useEffect(() => {
		scrollbar.current?.setLocked(locked);
	}, [locked]);
	// Содержимое могло измениться глубже, чем видят наблюдатели: перерисовка проверяет размеры в ближайшем кадре
	useEffect(() => {
		scrollbar.current?.measure();
	});

	return (
		<div className={`WarlordOverlayScroll ${className || ''}`} style={style}>
			<div ref={view} className={`WarlordOverlayScroll__viewport ${viewportClassName || ''}`} onScroll={onScroll}>
				{children}
			</div>
		</div>
	);
});
