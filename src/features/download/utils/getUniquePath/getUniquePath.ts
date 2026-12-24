import path from 'node:path';

export const getUniquePath = (filePath: string, isTaken: (filePath: string) => boolean): string => {
	const { dir, name, ext } = path.parse(filePath);
	let uniquePath = filePath;
	for (let copy = 1; isTaken(uniquePath); copy++) {
		uniquePath = path.join(dir, `${name} (${copy})${ext}`);
	}
	return uniquePath;
};
