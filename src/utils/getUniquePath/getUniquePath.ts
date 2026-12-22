import path from 'node:path';

export const getUniquePath = (filePath: string, usedPaths: Set<string>): string => {
	const { dir, name, ext } = path.parse(filePath);
	let uniquePath = filePath;
	for (let copy = 1; usedPaths.has(uniquePath); copy++) {
		uniquePath = path.join(dir, `${name} (${copy})${ext}`);
	}
	return uniquePath;
};
