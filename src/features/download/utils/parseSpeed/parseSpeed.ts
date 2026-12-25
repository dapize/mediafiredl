import { convertToBytes } from '../convertToBytes';

// Bytes per second of a speed like "500K", "1.5M" or "2MB", or null if its format is not valid. Without a unit, it is in K
export const parseSpeed = (speed: string): number | null => {
	const match = speed.match(/^(\d+(?:\.\d+)?)(?:([KMG])B?)?$/i);
	return match && convertToBytes(`${match[1]}${match[2] ?? 'K'}B`);
};
