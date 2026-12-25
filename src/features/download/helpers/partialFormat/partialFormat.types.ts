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
