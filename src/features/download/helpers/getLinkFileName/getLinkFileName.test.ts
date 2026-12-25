import { describe, expect, it } from 'vitest';

import { getLinkFileName } from './getLinkFileName';

describe('getLinkFileName Helper Function', () => {
	const key = 'yk4df25tarcjvd7';

	it.each([
		[`https://www.mediafire.com/file/${key}/pack.png/file`, 'pack.png'],
		[`https://www.mediafire.com/file/${key}/pack.png`, 'pack.png'],
		[`https://www.mediafire.com/file_premium/${key}/pack.png/file`, 'pack.png'],
		[`https://www.mediafire.com/view/${key}/pack.png/file?dkey=1`, 'pack.png'],
		[`https://www.mediafire.com/download/${key}/pack.png#top`, 'pack.png'],
		[`https://www.mediafire.com/file/${key}/file/file`, 'file'],
		[`https://www.mediafire.com/file/${key}/file.zip/file`, 'file.zip'],
	])('Should get the name When the link is %s', (link, expected) => {
		expect(getLinkFileName(link)).toBe(expected);
	});

	it.each([
		['serenity_%2528final%2529.mp4', 'serenity_(final).mp4'],
		['read_me_%25F0%259F%2591%2589.txt', 'read_me_👉.txt'],
		['canci%C3%B3n+1.mp3', 'canción 1.mp3'],
		['100%25_real.zip', '100%_real.zip'],
		['100%_real.zip', '100%_real.zip'],
	])('Should decode the name When it is %s', (name, expected) => {
		expect(getLinkFileName(`https://www.mediafire.com/file/${key}/${name}/file`)).toBe(expected);
	});

	it('Should remove the control characters When the link has them encoded', () => {
		expect(getLinkFileName(`https://www.mediafire.com/file/${key}/%1b%5B2Jpack.png/file`)).toBe('[2Jpack.png');
	});

	it.each([
		`https://www.mediafire.com/file/${key}/file`,
		`https://www.mediafire.com/file/${key}`,
		`https://www.mediafire.com/download/${key}/`,
		`https://www.mediafire.com/download.php?${key}`,
		`http://www.mediafire.com/?${key}`,
	])('Should return the key When the link has no name, as %s', (link) => {
		expect(getLinkFileName(link)).toBe(key);
	});

	it('Should return the link itself When it has no key', () => {
		expect(getLinkFileName('https://example.com/pack.png')).toBe('https://example.com/pack.png');
	});
});
