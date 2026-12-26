import fs from 'node:fs';
import path from 'node:path';

import { getCopyPaths } from '../../helpers/getCopyPaths';
import { getLinkId } from '../../helpers/getLinkId';
import type { IFileInfo } from '../../helpers/parseFileInfo';
import { partialExtension } from '../../helpers/partialFormat';
import { getFileHash } from '../../utils/getFileHash';
import { getUniquePath } from '../../utils/getUniquePath';
import { NewerPartialError, PartialFile } from '../PartialFile';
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
		const partialPaths = getCopyPaths(wantedPath)
			.filter((copyPath) => !this.usedPaths.has(copyPath))
			.map((copyPath) => `${copyPath}${partialExtension}`);
		for (const partialPath of partialPaths) {
			const partialFile = PartialFile.open(partialPath);
			if (partialFile && getLinkId(partialFile.metadata.link) === getLinkId(link)) return partialFile;
		}
		// Rejects the link if any of them is from a newer version, as it can be its own one: the link that it has inside is unknown
		for (const partialPath of partialPaths) {
			const newerVersion = PartialFile.getNewerVersion(partialPath);
			if (newerVersion !== null) throw new NewerPartialError(partialPath, newerVersion);
		}
		return null;
	}

	private isTaken(filePath: string): boolean {
		const partialPath = `${filePath}${partialExtension}`;
		if (this.usedPaths.has(filePath) || fs.existsSync(filePath)) return true;
		return PartialFile.open(partialPath) !== null || PartialFile.getNewerVersion(partialPath) !== null;
	}
}
