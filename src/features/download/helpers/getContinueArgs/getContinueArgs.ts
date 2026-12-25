import fs from 'node:fs';

import { isPartialPath } from '../isPartialPath';
import { splitLinkSpeed } from '../splitLinkSpeed';
import type { ISingleFile } from './getContinueArgs.types';

// Matches all the forms of the output folder: -o ./folder, -o./folder, --output ./folder and --output=./folder. Includes the short one
// joined to `-d`, the only other short option of a download without a value, e.g. -do ./folder
const outputRegex = /^(?:--output|-(d*)o)(.*)$/;

// Detects it by its absence on the disk, as a partial file takes its final name when it finishes
const isFinishedPartial = (arg: string): boolean => {
	const { link } = splitLinkSpeed(arg);
	return isPartialPath(link) && !fs.existsSync(link);
};

// For a single file, replaces the link with its partial file and removes the output folder, as the download always finishes in the folder of
// the partial file. For several, excludes the finished partial files, as they are no longer valid
export const getContinueArgs = (args: string[], singleFile?: ISingleFile): string[] => {
	if (!singleFile) return args.filter((arg) => !isFinishedPartial(arg));

	const { entry, partialPath } = singleFile;
	const { speed } = splitLinkSpeed(entry);
	let isOutputValue = false;
	return args.flatMap((arg) => {
		if (isOutputValue) {
			isOutputValue = false;
			return [];
		}
		if (arg === entry) return speed ? `${partialPath} ${speed}` : partialPath;
		const match = arg.match(outputRegex);
		if (!match) return arg;
		const [, flags, value] = match;
		isOutputValue = !value;
		return flags ? `-${flags}` : [];
	});
};
