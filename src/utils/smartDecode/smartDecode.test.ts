import { describe, expect, it } from 'vitest';

import { smartDecode } from './smartDecode.ts';

describe('SmartDecode util', () => {
	it('Should return the content equal was passed When is not a string', () => {
		expect(smartDecode(null)).toBe(null);
		expect(smartDecode(undefined)).toBe(undefined);
		expect(smartDecode(123)).toBe(123);
		expect(smartDecode({})).toEqual({});
	});

	it('Should correct incorrectly encoded strings When have accented characters.', () => {
		// á = Ã¡, é = Ã©, í = Ã­, ó = Ã³, ú = Ãº
		expect(smartDecode('Ã¡rbol')).toBe('árbol');
		expect(smartDecode('cafÃ©')).toBe('café');
		expect(smartDecode('mÃºsica')).toBe('música');
	});

	it('Should manage multiple characters hidden together', () => {
		const input = '\uFEFFHola\u200B\u00A0Mundo\uFEFF';
		expect(smartDecode(input)).toBe('Hola Mundo');
	});

	it('Should decode the name correctly When the name is encoded', () => {
		const flatName = 'España';
		const nameDecoded = smartDecode('EspaÃ±a');
		expect(nameDecoded).toEqual(flatName);
	});

	it('Should keep the name When it is already correct', () => {
		expect(smartDecode('SÃO PAULO.mp3')).toBe('SÃO PAULO.mp3');
		expect(smartDecode('CANÇÃO 👉.zip')).toBe('CANÇÃO 👉.zip');
	});

	it('Should decode emojis and letters that contain a non-breaking space When they are incorrectly encoded', () => {
		const asLatin1 = (text: string) => String.fromCharCode(...new TextEncoder().encode(text));
		expect(smartDecode(asLatin1('voilà ÑANDÚ 👉.txt'))).toBe('voilà ÑANDÚ 👉.txt');
	});
});
