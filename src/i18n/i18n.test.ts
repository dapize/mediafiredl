import { beforeEach, describe, expect, it, vi } from 'vitest';

import EnTranslation from './locales/en.json' with { type: 'json' };
import EsTranslation from './locales/es.json' with { type: 'json' };
import { getOsLanguage } from './utils/getOsLanguage';

vi.mock('./utils/getOsLanguage');

describe('i18n', () => {
	beforeEach(() => {
		vi.resetModules();
	});

	it.each([
		['es', EsTranslation],
		['en', EnTranslation],
		['fr', EsTranslation],
	])('Should use the language of the system or Spanish When the system is in %s', async (language, translation) => {
		vi.mocked(getOsLanguage).mockReturnValue(language);
		const { i18n } = await import('./i18n');
		expect(i18n.__('errors.noLinks')).toBe(translation.errors.noLinks);
		expect(i18n.__n('foundFiles', 2)).toBe(translation.foundFiles.other.replace('%s', '2'));
	});

	it('Should have the same texts with the same variables in all the languages', () => {
		// Replaces each text with the list of its variables
		const getVariables = (translation: typeof EsTranslation) =>
			JSON.parse(
				JSON.stringify(translation),
				(_, entry) => (typeof entry === 'string' ? entry.match(/\{\{\{\w+\}\}\}|%s/g)?.sort() : entry) ?? [],
			);
		expect(getVariables(EnTranslation)).toEqual(getVariables(EsTranslation));
	});
});
