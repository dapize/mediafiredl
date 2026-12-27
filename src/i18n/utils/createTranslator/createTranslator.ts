import type { ICatalog, PluralKey, TextKey, Values } from './createTranslator.types';

// Lists the texts with their full key, e.g. "errors.noLinks"
const flatten = (catalog: ICatalog, prefix = ''): [string, string][] =>
	Object.entries(catalog).flatMap(([key, entry]) =>
		typeof entry === 'string' ? [[`${prefix}${key}`, entry]] : flatten(entry, `${prefix}${key}.`),
	);

const fill = (text: string, values: Values = {}): string => text.replace(/\{\{\{(\w+)\}\}\}/g, (_, name: string) => values[name]);

export const createTranslator = <T extends ICatalog>(catalog: T) => {
	const texts = Object.fromEntries(flatten(catalog));

	return {
		__: (key: TextKey<T>, values?: Values): string => fill(texts[key], values),
		__n: (key: PluralKey<T>, count: number, values?: Values): string => {
			const text = texts[`${key}.${count === 1 ? 'one' : 'other'}`];
			return fill(text.replace('%s', String(count)), values);
		},
	};
};
