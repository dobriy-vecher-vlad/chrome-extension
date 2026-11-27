import { useCallback, useEffect, useRef } from 'react';
import { attachOverlayScrollbar } from '../lib/overlayScrollbar.js';

// Меньший запас прокрутки (пиксели округления и поля раскладки) в окне за прокрутку не считается: полосы нет, как нет и что листать
const MODAL_MIN_RANGE = 8;

// Полоса поверх содержимого для прокручиваемого элемента, который создаёт не мы (окно ModalPage из VKUI).
// Возвращает ref-функцию: <ModalPage getModalContentRef={useOverlayScrollbar()} />. Полоса кладётся в ближайший позиционированный
// родитель элемента, поэтому у него должен быть position (у окон VKUI он есть).
export function useOverlayScrollbar() {
	const scrollbar = useRef(null);
	useEffect(() => () => {
		scrollbar.current?.destroy();
		scrollbar.current = null;
	}, []);
	return useCallback((element) => {
		scrollbar.current?.destroy();
		scrollbar.current = element ? attachOverlayScrollbar(element, { minRange: MODAL_MIN_RANGE }) : null;
	}, []);
}
