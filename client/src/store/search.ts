import { atom } from 'recoil';

export type SearchState = {
  enabled: boolean | null;
  query: string;
  debouncedQuery: string;
  isSearching: boolean;
  isTyping: boolean;
};

export const search = atom<SearchState>({
  key: 'search',
  default: {
    enabled: null,
    query: '',
    debouncedQuery: '',
    isSearching: false,
    isTyping: false,
  },
});

/** Message a search result was opened for; its branch is shown once the conversation renders */
export const searchTargetMessageId = atom<string | null>({
  key: 'searchTargetMessageId',
  default: null,
});

export default {
  search,
  searchTargetMessageId,
};
