import { describe, expect, it } from 'vitest';

import { getMissingRanges, getRangesSize, joinRanges, splitRanges } from './byteRanges';
import type { ByteRange } from './byteRanges.types';

describe('byteRanges Utility Functions', () => {
	it.each<[string, ByteRange[], ByteRange[]]>([
		['there are none', [], []],
		[
			'they are separated and out of order',
			[
				[50, 60],
				[0, 10],
			],
			[
				[0, 10],
				[50, 60],
			],
		],
		[
			'they touch',
			[
				[10, 20],
				[0, 10],
				[20, 30],
			],
			[[0, 30]],
		],
		[
			'they overlap or are repeated',
			[
				[0, 15],
				[10, 20],
				[0, 15],
				[12, 14],
			],
			[[0, 20]],
		],
		[
			'some are empty',
			[
				[5, 5],
				[10, 20],
				[30, 30],
			],
			[[10, 20]],
		],
	])('Should join the ranges When %s', (_case, ranges, expected) => {
		expect(joinRanges(ranges)).toEqual(expected);
	});

	it('Should not change the original ranges When it joins them', () => {
		const ranges: ByteRange[] = [
			[0, 10],
			[10, 20],
		];
		joinRanges(ranges);
		expect(ranges).toEqual([
			[0, 10],
			[10, 20],
		]);
	});

	it.each<[string, ByteRange[], number, ByteRange[]]>([
		['there is nothing', [], 100, [[0, 100]]],
		['the file is empty', [], 0, []],
		[
			'there are gaps',
			[
				[10, 20],
				[50, 60],
			],
			100,
			[
				[0, 10],
				[20, 50],
				[60, 100],
			],
		],
		['it starts with a range', [[0, 40]], 100, [[40, 100]]],
		[
			'the file is complete',
			[
				[0, 40],
				[40, 100],
			],
			100,
			[],
		],
		[
			'the ranges exceed the size',
			[
				[10, 200],
				[300, 400],
			],
			100,
			[[0, 10]],
		],
		['a range starts after the end', [[150, 200]], 100, [[0, 100]]],
	])('Should return the missing parts When %s', (_case, ranges, size, expected) => {
		expect(getMissingRanges(ranges, size)).toEqual(expected);
	});

	it('Should divide the ranges at the multiples of the size', () => {
		expect(
			splitRanges(
				[
					[0, 4],
					[15, 40],
					[60, 70],
				],
				16,
			),
		).toEqual([
			[0, 4],
			[15, 16],
			[16, 32],
			[32, 40],
			[60, 64],
			[64, 70],
		]);
		expect(splitRanges([[0, 48]], 16)).toEqual([
			[0, 16],
			[16, 32],
			[32, 48],
		]);
		expect(splitRanges([], 16)).toEqual([]);
	});

	it('Should add the size of all the ranges', () => {
		expect(getRangesSize([])).toBe(0);
		expect(
			getRangesSize([
				[0, 10],
				[50, 55],
			]),
		).toBe(15);
	});
});
