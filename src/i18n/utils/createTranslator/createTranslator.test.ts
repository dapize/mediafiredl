import { describe, expect, it } from 'vitest';

import { createTranslator } from './createTranslator';

describe('createTranslator', () => {
	const { __, __n } = createTranslator({
		title: 'Descargas',
		errors: { noLinks: 'Sin enlaces', lost: 'Se perdió {{{fileName}}}: {{{reason}}} ({{{fileName}}})' },
		files: { one: '{{{folder}}}: %s archivo', other: '{{{folder}}}: %s archivos' },
	});

	it('Should return the text When the key is at the first level or inside a section', () => {
		expect(__('title')).toBe('Descargas');
		expect(__('errors.noLinks')).toBe('Sin enlaces');
	});

	it('Should replace all the variables When the text has several', () => {
		expect(__('errors.lost', { fileName: 'video.mp4', reason: 'timeout' })).toBe('Se perdió video.mp4: timeout (video.mp4)');
	});

	it.each(['a & b <c> "d"', '$& $1 $$', '{{{reason}}}', 'C:\\Tmp\\ñandú', '100% %s', ''])(
		'Should keep the value as it is When it is %j',
		(fileName) => {
			expect(__('errors.lost', { fileName, reason: 'timeout' })).toBe(`Se perdió ${fileName}: timeout (${fileName})`);
		},
	);

	it.each([
		[0, 'Videos: 0 archivos'],
		[1, 'Videos: 1 archivo'],
		[2, 'Videos: 2 archivos'],
		[1_000_000, 'Videos: 1000000 archivos'],
	])('Should use the form of the count When it is %i', (count, expected) => {
		expect(__n('files', count, { folder: 'Videos' })).toBe(expected);
	});

	it('Should not confuse the value with the count When it has a "%s"', () => {
		expect(__n('files', 2, { folder: '%s' })).toBe('%s: 2 archivos');
	});
});
