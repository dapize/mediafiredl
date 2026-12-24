// Defined when compiling, so it does not exist when the source code is executed directly
declare const RELEASE_ASSET: string;

// Name that the running binary has in the GitHub releases
export const getReleaseAssetName = (): string | null => {
	return typeof RELEASE_ASSET === 'undefined' ? null : RELEASE_ASSET;
};
