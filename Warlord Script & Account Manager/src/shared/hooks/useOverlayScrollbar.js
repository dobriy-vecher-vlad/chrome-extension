import { useCallback, useEffect, useRef } from 'react';
import { attachOverlayScrollbar } from '../lib/overlayScrollbar.js';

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
		scrollbar.current = element ? attachOverlayScrollbar(element) : null;
	}, []);
}
