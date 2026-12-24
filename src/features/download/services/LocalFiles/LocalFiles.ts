import path from 'node:path';

import { getCopyPaths } from '../../utils/getCopyPaths';
import { getLinkId } from '../../utils/getLinkId';
import { getUniquePath } from '../../utils/getUniquePath';
import { partialExtension } from '../../utils/partialFormat';
import { PartialFile } from '../PartialFile';
import type { ILocalFile } from './LocalFiles.types.ts';

// Decides where each file is saved, according to what is already on disk
export class LocalFiles {
	private usedPaths: Set<string>;

	constructor() {
		this.usedPaths = new Set();
	}

	public find(link: string, output: string, fileName: string): ILocalFile {
		const wantedPath = path.resolve(output, fileName);
		const partialFile = this.findPartialFile(link, wantedPath);
		// Different links can share the file name and the output folder
		const filePath = partialFile?.filePath ?? getUniquePath(wantedPath, (copyPath) => this.isTaken(copyPath));
		this.usedPaths.add(filePath);
		return { filePath, partialFile };
	}

	private findPartialFile(link: string, wantedPath: string): PartialFile | null {
		for (const copyPath of getCopyPaths(wantedPath)) {
			const partialFile = this.usedPaths.has(copyPath) ? null : PartialFile.open(`${copyPath}${partialExtension}`);
			if (partialFile && getLinkId(partialFile.metadata.link) === getLinkId(link)) return partialFile;
		}
		return null;
	}

	private isTaken(filePath: string): boolean {
		return this.usedPaths.has(filePath) || PartialFile.open(`${filePath}${partialExtension}`) !== null;
	}
}
