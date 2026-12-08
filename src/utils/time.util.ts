/** Waits `ms` milliseconds. Dependency-free, so the service worker and the MAIN-world script can use it too. */
export const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
