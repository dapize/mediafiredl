import process from 'node:process';

import { httpsFetch, type IHttpsFetchOptions } from '@utils/httpsFetch/index.ts';

// Cloudflare blocks the "fetch" of Node.js, which the legacy binary uses, but not the one of Bun
export const mediafireFetch = (link: string, options?: IHttpsFetchOptions): Promise<Response> => {
	return process.versions.bun ? fetch(link, options) : httpsFetch(link, options);
};
