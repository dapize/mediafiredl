import fs from 'node:fs';
import path from 'node:path';

import { getCopyPaths } from '../../helpers/getCopyPaths';
import { getLinkId } from '../../helpers/getLinkId';
import type { IFileInfo } from '../../helpers/parseFileInfo';
import { partialExtension } from '../../helpers/partialFormat';
import { getFileHash } from '../../utils/getFileHash';
import { getUniquePath } from '../../utils/getUniquePath';
import { PartialFile } from '../PartialFile';
import type { ILocalFile } from './LocalFiles.types';

// Resolves the path of each file according to the content of the disk, without overwriting existing files
export class LocalFiles {
	private usedPaths: Set<string>;

	constructor() {
		this.usedPaths = new Set();
	}

	public async find(link: string, output: string, info: IFileInfo): Promise<ILocalFile> {
		const wantedPath = path.resolve(output, info.fileName);
		const completePath = await this.findCompleteFile(wantedPath, info);
		if (completePath) {
			this.usedPaths.add(completePath);
			return { filePath: completePath, isComplete: true, partialFile: null };
		}

		const partialFile = this.findPartialFile(link, wantedPath);
		if (partialFile) return this.usePartialFile(partialFile);
		return { filePath: this.useNewPath(wantedPath), isComplete: false, partialFile: null };
	}

	public usePartialFile(partialFile: PartialFile): ILocalFile {
		const { filePath: wantedPath } = partialFile;
		this.usedPaths.add(wantedPath);
		const filePath = fs.existsSync(wantedPath) ? this.useNewPath(wantedPath) : wantedPath;
		return { filePath, isComplete: false, partialFile };
	}

	private useNewPath(wantedPath: string): string {
		const filePath = getUniquePath(wantedPath, (copyPath) => this.isTaken(copyPath));
		this.usedPaths.add(filePath);
		return filePath;
	}

	private async findCompleteFile(wantedPath: string, info: IFileInfo): Promise<string | null> {
		for (const copyPath of getCopyPaths(wantedPath)) {
			const isSame = !this.usedPaths.has(copyPath) && (await this.isSameFile(copyPath, info));
			// Second check of the path, available to other links during the calculation of the hash
			if (isSame && !this.usedPaths.has(copyPath)) return copyPath;
		}
		return null;
	}

	private async isSameFile(filePath: string, { size, hash }: IFileInfo): Promise<boolean> {
		if (fs.statSync(filePath, { throwIfNoEntry: false })?.size !== size) return false;
		return !hash || (await getFileHash(filePath, hash.algorithm)) === hash.value;
	}

	private findPartialFile(link: string, wantedPath: string): PartialFile | null {
		for (const copyPath of getCopyPaths(wantedPath)) {
			const partialFile = this.usedPaths.has(copyPath) ? null : PartialFile.open(`${copyPath}${partialExtension}`);
			if (partialFile && getLinkId(partialFile.metadata.link) === getLinkId(link)) return partialFile;
		}
		return null;
	}

	private isTaken(filePath: string): boolean {
		return this.usedPaths.has(filePath) || fs.existsSync(filePath) || PartialFile.open(`${filePath}${partialExtension}`) !== null;
	}
}
