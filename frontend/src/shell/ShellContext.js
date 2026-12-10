import { createContext, useContext, useEffect } from 'react';

// True for anything rendered inside <AppShell>. Older page parts (the module
// header, the in-page area tabs) read it to step aside for the shell's own
// header and navigation.
export const ShellContext = createContext(false);

export function useInShell() {
  return useContext(ShellContext);
}

// A page can take over the shell's sidebar (the workbench puts its collections
// there). While the page is mounted the sidebar shows what the page portals
// into the returned element in place of the section's page list.
export const ShellSidebarContext = createContext({ element: null, claim: () => () => {} });

/** Take over the sidebar while mounted. Returns the element to portal into, or null while it is hidden. */
export function useShellSidebar() {
  const { element, claim } = useContext(ShellSidebarContext);
  useEffect(() => claim(), [claim]);
  return element;
}
