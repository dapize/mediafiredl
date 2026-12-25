// Defined when compiling, so it does not exist when the source code is executed directly
declare const RELEASE_ASSET: string;

export const getReleaseAssetName = (): string | null => {
	return typeof RELEASE_ASSET === 'undefined' ? null : RELEASE_ASSET;
};
