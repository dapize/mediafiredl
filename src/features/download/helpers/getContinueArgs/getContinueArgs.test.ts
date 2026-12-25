import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getContinueArgs } from './getContinueArgs';

describe('getContinueArgs Helper Function', () => {
	describe('Single file', () => {
		const entry = 'https://www.mediafire.com/file/xedfdiwm2roanbb/video.mp4/file';
		const partialPath = 'C:\\My folder\\video.mp4.mfdl';
		const singleFile = { entry, partialPath };

		it('Should replace the link and keep the other options When there is no output folder', () => {
			const args = ['-d', '-m', '7', '--no-verify', '-H', './headers-o.txt'];
			expect(getContinueArgs([...args, entry], singleFile)).toEqual([...args, partialPath]);
		});

		it.each([[['-o', './folder']], [['-o./folder']], [['--output', './folder']], [['--output=./folder']], [['-o', '-other']]])(
			'Should remove the output folder When it is %j',
			(output) => {
				expect(getContinueArgs(['--details', ...output, '-s', '10mb', entry], singleFile)).toEqual([
					'--details',
					'-s',
					'10mb',
					partialPath,
				]);
				expect(getContinueArgs([entry, '-m', '7', ...output], singleFile)).toEqual([partialPath, '-m', '7']);
			},
		);

		it.each([[['-do', './folder']], [['-do./folder']]])('Should keep the details When the output folder is %j', (output) => {
			expect(getContinueArgs([...output, entry], singleFile)).toEqual(['-d', partialPath]);
		});

		it.each([
			[`${entry} 500K`, `${partialPath} 500K`],
			['video.mp4.mfdl 2M', `${partialPath} 2M`],
			['video.mp4.mfdl', partialPath],
		])('Should use the full path and keep the speed When the entry is %s', (otherEntry, expected) => {
			expect(getContinueArgs([otherEntry, '-d'], { entry: otherEntry, partialPath })).toEqual([expected, '-d']);
		});
	});

	describe('Several files', () => {
		let folder: string;

		beforeEach(() => {
			folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mediafiredl-'));
		});

		afterEach(() => {
			fs.rmSync(folder, { recursive: true, force: true });
		});

		it('Should keep all the arguments When there are no partial files', () => {
			const args = ['--details', '-m', '7', '-o', 'C:/My folder', 'https://www.mediafire.com/folder/n1s8fmweopwc1/My_pack 2M'];
			expect(getContinueArgs(args)).toEqual(args);
		});

		it('Should exclude the finished partial files When there are several', () => {
			const pending = path.join(folder, 'part 1.rar.mfdl');
			const finished = path.join(folder, 'part 2.rar.mfdl');
			fs.writeFileSync(pending, '');
			expect(getContinueArgs(['-d', finished, `${pending} 500K`, `${finished} 500K`])).toEqual(['-d', `${pending} 500K`]);
		});
	});
});
