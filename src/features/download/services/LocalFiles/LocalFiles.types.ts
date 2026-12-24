import type { PartialFile } from '../PartialFile';

export interface ILocalFile {
	filePath: string;
	isComplete: boolean;
	partialFile: PartialFile | null;
}
