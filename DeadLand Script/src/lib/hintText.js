// Знаки в конце описаний, как в Warlord Helper (src/lib/hintText.ts): везде одно правило, чтобы на одном экране не шли подряд описания
// то с точкой, то без.

// Больше одного предложения: после знака конца идёт пробел и новое предложение с большой буквы
const SEVERAL = /[.!?…]["»)]?\s+[А-ЯЁA-Z«"(]/;
// Текст уже кончается знаком конца предложения (точка, многоточие, «!», «?»), возможно, перед закрывающей кавычкой или скобкой
const ENDS = /[.!?…]["»)]?$/;

// Окно подтверждения и серое описание под жирным заголовком: всегда с точкой в конце. Многоточие, «!» и «?» остаются как есть
export function hintText(text) {
	if (typeof text !== 'string') return text;
	const trimmed = text.trimEnd();
	return ENDS.test(trimmed) ? trimmed : `${trimmed}.`;
}

// Подпись под строкой настройки и под полем ввода: одно короткое предложение без точки, несколько предложений с точкой у последнего
export function fieldNote(text) {
	if (typeof text !== 'string') return text;
	const trimmed = text.trimEnd();
	if (!SEVERAL.test(trimmed)) return trimmed.replace(/(?<!\.)\.$/, '');
	return ENDS.test(trimmed) ? trimmed : `${trimmed}.`;
}
