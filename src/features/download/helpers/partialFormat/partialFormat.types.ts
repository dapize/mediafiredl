import type { ByteRange } from '../../utils/byteRanges';
import type { HashAlgorithm } from '../../utils/getHashAlgorithm';

export interface IPartialMetadata {
	link: string;
	directLink: string;
	quickKey: string | null;
	fileName: string;
	size: number;
	hash: { algorithm: HashAlgorithm; value: string } | null;
	startedAt: string;
}

export interface IPartialHeader {
	metadata: IPartialMetadata;
	// Parts of the real file that are on the disk, without its first bytes, which the header replaces
	received: ByteRange[];
	// Version of mediafiredl that saved it, only when it has a previous format
	previousVersion: string | null;
}
