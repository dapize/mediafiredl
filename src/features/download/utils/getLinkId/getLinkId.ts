import { getQuickKey } from '../getQuickKey';

// A file has the same quick key in all the formats of its link
export const getLinkId = (link: string): string => getQuickKey(link) ?? link;
