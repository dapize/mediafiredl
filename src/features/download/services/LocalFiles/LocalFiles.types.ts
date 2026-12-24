import type { PartialFile } from '../PartialFile';

export interface ILocalFile {
	filePath: string;
	partialFile: PartialFile | null;
}
