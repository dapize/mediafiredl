import process from 'node:process';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getOsLanguage } from './getOsLanguage';

describe('getOsLanguage', () => {
	const mockSystem = (platform: NodeJS.Platform, locale: string) => {
		vi.spyOn(process, 'platform', 'get').mockReturnValue(platform);
		vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
			locale,
			calendar: 'gregory',
			numberingSystem: 'latn',
			timeZone: 'UTC',
		});
	};

	beforeEach(() => {
		for (const name of ['LC_ALL', 'LC_MESSAGES', 'LANG']) vi.stubEnv(name, undefined);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
	});

	it.each([
		['en-US', 'en'],
		['es-ES', 'es'],
		['fr-CA', 'fr'],
		['en', 'en'],
	])('Should return the language of the locale When it is %s', (locale, expected) => {
		mockSystem('win32', locale);
		expect(getOsLanguage()).toBe(expected);
	});

	it('Should ignore the environment variables When it is not Linux', () => {
		mockSystem('win32', 'es-ES');
		vi.stubEnv('LANG', 'en_US.UTF-8');
		expect(getOsLanguage()).toBe('es');
	});

	describe('Linux', () => {
		it.each([
			[{ LANG: 'es_ES.UTF-8' }, 'es'],
			[{ LANG: 'es' }, 'es'],
			[{ LANG: 'en_US.UTF-8' }, 'en'],
			[{ LANG: 'en_US.UTF-8', LC_MESSAGES: 'es_PE.UTF-8' }, 'es'],
			[{ LANG: 'en_US.UTF-8', LC_MESSAGES: 'en_US.UTF-8', LC_ALL: 'es_ES.UTF-8' }, 'es'],
			[{ LANG: 'es_ES.UTF-8', LC_ALL: '' }, 'es'],
		])('Should return the language of the environment When it is %o', (env, expected) => {
			mockSystem('linux', 'en-US');
			for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
			expect(getOsLanguage()).toBe(expected);
		});

		it.each([undefined, 'C', 'C.UTF-8', 'POSIX'])('Should return the language of the locale When LANG is %s', (lang) => {
			mockSystem('linux', 'en-US');
			vi.stubEnv('LANG', lang);
			expect(getOsLanguage()).toBe('en');
		});
	});
});
