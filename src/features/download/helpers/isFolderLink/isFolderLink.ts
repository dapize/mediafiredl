import { isPartialPath } from '../isPartialPath';

// Excludes the partial files saved in a directory called "folder"
export const isFolderLink = (link: string): boolean => link.includes('/folder/') && !isPartialPath(link);
