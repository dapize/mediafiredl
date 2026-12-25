import { getQuickKey } from '../getQuickKey';
import { partialExtension } from '../partialFormat';

// A link can also end with the extension, when someone uploads a partial file
export const isPartialPath = (value: string): boolean => value.toLowerCase().endsWith(partialExtension) && !getQuickKey(value);
