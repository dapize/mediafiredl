export interface IHttpsFetchOptions {
	method?: 'GET' | 'HEAD';
	headers?: Record<string, string>;
	redirect?: 'follow' | 'manual';
	signal?: AbortSignal;
}
