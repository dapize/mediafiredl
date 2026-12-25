import fs from 'node:fs';
import path from 'node:path';

import { partialExtension } from '../partialFormat';

// The files on disk, complete or partial, that can come from the given one: "pack.png", "pack (1).png"...
export const getCopyPaths = (filePath: string): string[] => {
	const { dir, base, name, ext } = path.parse(filePath);
	if (!fs.existsSync(dir)) return [];

	const isCopy = (fileName: string) => {
		const file = path.parse(fileName);
		return fileName === base || (file.ext === ext && file.name.replace(/ \(\d+\)$/, '') === name);
	};
	const fileNames = fs
		.readdirSync(dir)
		.map((entry) => (entry.endsWith(partialExtension) ? entry.slice(0, -partialExtension.length) : entry));
	return [...new Set(fileNames)]
		.filter(isCopy)
		.sort((first, second) => first.length - second.length || first.localeCompare(second))
		.map((fileName) => path.join(dir, fileName));
};
