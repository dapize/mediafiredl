import { getQuickKey } from '../getQuickKey';
import { partialExtension } from '../partialFormat';

// Excludes the links to partial files uploaded to MediaFire, which have the same extension
export const isPartialPath = (value: string): boolean => value.toLowerCase().endsWith(partialExtension) && !getQuickKey(value);
