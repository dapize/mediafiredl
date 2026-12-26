import type { IHeaders } from '../../helpers/headers';
import type { IFileMetadata } from '../FileLink';

export interface IDirectLinkConfig {
	metadata: IFileMetadata;
	headers: IHeaders;
	getMetadata: () => Promise<IFileMetadata | null>;
}
