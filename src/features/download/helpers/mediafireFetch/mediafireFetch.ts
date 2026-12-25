import process from 'node:process';

import { httpsFetch, type IHttpsFetchOptions } from '../../utils/httpsFetch';

// Replaces the "fetch" of Node.js, used by the legacy binary and blocked by Cloudflare
export const mediafireFetch = (link: string, options?: IHttpsFetchOptions): Promise<Response> => {
	return process.versions.bun ? fetch(link, options) : httpsFetch(link, options);
};
