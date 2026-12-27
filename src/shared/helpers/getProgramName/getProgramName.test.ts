import process from 'node:process';

import { describe, expect, it, vi } from 'vitest';

import { getProgramName } from './getProgramName';

describe('getProgramName Helper Function', () => {
	const execPath = 'C:\\Tools\\mediafiredl.exe';

	it('Should use the running program When none is given', () => {
		const argv0 = vi.spyOn(process, 'argv0', 'get').mockReturnValue('my-program');
		expect(getProgramName()).toBe('my-program');
		argv0.mockRestore();
	});

	it.each(['mediafiredl', '.\\mediafiredl'])('Should keep the name When CMD sends %s', (argv0) => {
		expect(getProgramName({ argv0, execPath, platform: 'win32' }, 'C:\\Tools')).toBe(argv0);
	});

	it.each([
		['C:\\Tools', './mediafiredl.exe'],
		['c:\\tools', './mediafiredl.exe'],
		['C:\\', 'mediafiredl'],
		['D:\\Videos', 'mediafiredl'],
	])('Should replace the full path When the terminal is in %s', (currentPath, expected) => {
		expect(getProgramName({ argv0: execPath, execPath, platform: 'win32' }, currentPath)).toBe(expected);
	});

	it.each(['mediafiredl', './mediafiredl', '/opt/mediafiredl'])('Should keep the name When the platform is linux and it is %s', (argv0) => {
		expect(getProgramName({ argv0, execPath: '/opt/mediafiredl', platform: 'linux' }, '/opt')).toBe(argv0);
	});

	it.each([
		['linux', './my tools/mediafiredl', "'./my tools/mediafiredl'"],
		['win32', '.\\my tools\\mediafiredl', '".\\my tools\\mediafiredl"'],
		['win32', 'C:\\Tools\\my program.exe', '"./my program.exe"'],
	] as const)('Should quote the name with spaces When the platform is %s and it is %s', (platform, argv0, expected) => {
		expect(getProgramName({ argv0, execPath: argv0, platform }, 'C:\\Tools')).toBe(expected);
	});
});
