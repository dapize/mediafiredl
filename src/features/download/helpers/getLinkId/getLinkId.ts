import { getQuickKey } from '../getQuickKey';

// Identifies a file by its quick key, the same one in all the formats of its link
export const getLinkId = (link: string): string => getQuickKey(link) ?? link;
