export interface IUpgraderConfig {
	binaryPath: string;
	assetName: string | null;
}

export interface IReleaseAsset {
	url: string;
	size: number;
	digest: string;
}

export interface IRelease {
	version: string;
	notesUrl: string;
	asset: IReleaseAsset;
}

export interface IGithubRelease {
	tag_name: string;
	html_url: string;
	assets: {
		name: string;
		size: number;
		digest: string;
		browser_download_url: string;
	}[];
}
