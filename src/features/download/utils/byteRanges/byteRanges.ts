import type { ByteRange } from './byteRanges.types';

// Sorts the ranges and joins the ones that touch or overlap
export const joinRanges = (ranges: ByteRange[]): ByteRange[] => {
	const joined: ByteRange[] = [];
	for (const [start, end] of [...ranges].sort(([first], [second]) => first - second)) {
		const last = joined.at(-1);
		if (last && start <= last[1]) last[1] = Math.max(last[1], end);
		else if (start < end) joined.push([start, end]);
	}
	return joined;
};

// Parts of a file of the given size that are not in the ranges
export const getMissingRanges = (ranges: ByteRange[], size: number): ByteRange[] => {
	const missing: ByteRange[] = [];
	let position = 0;
	for (const [start, end] of joinRanges(ranges)) {
		if (position < Math.min(start, size)) missing.push([position, Math.min(start, size)]);
		position = end;
	}
	if (position < size) missing.push([position, size]);
	return missing;
};

export const getRangesSize = (ranges: ByteRange[]): number => ranges.reduce((total, [start, end]) => total + end - start, 0);
