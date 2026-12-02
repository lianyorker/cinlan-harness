/** Dependency-free IPC names shared with the sandboxed mandatory-update preload. */
export const MANDATORY_IPC = {
  status: 'clh-desktop:mandatory-status', state: 'clh-desktop:mandatory-state', action: 'clh-desktop:mandatory-action',
} as const
