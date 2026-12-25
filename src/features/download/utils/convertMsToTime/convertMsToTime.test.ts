import { describe, expect, it } from 'vitest';

import { convertMsToTime } from './convertMsToTime';

describe('convertMsToTime Utility Function', () => {
	it.each([
		['has only minutes', 142_809, '00:02:22'],
		['is just under a day', 86_399_000, '23:59:59'],
		['is 29 hours', 29 * 3_600_000, '29:00:00'],
		['is more than a day', 153_055_000, '42:30:55'],
		['is more than 99 hours', 125 * 3_600_000, '125:00:00'],
	])('Should show all the hours When the time %s', (_case, ms, expected) => {
		expect(convertMsToTime(ms)).toBe(expected);
	});
});
