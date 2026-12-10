import { createContext, useContext } from 'react';

// True for anything rendered inside <AppShell>. Older page parts (the module
// header, the in-page area tabs) read it to step aside for the shell's own
// header and navigation.
export const ShellContext = createContext(false);

export function useInShell() {
  return useContext(ShellContext);
}
