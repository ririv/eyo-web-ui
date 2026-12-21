/**
 * Refresh only known live terminals; their natural exit does not have a dedicated server notification.
 */
export function startBackgroundTerminalStatusPolling(options: {
  readThreadIds: () => readonly string[];
  visible: () => boolean;
  refresh: (threadId: string) => Promise<void>;
  onError: (error: unknown) => void;
}): () => void {
  let checking = false;
  const timer = setInterval(async () => {
    if (checking || !options.visible()) return;
    const ids = options.readThreadIds();
    if (ids.length === 0) return;
    checking = true;
    try {
      await Promise.all(ids.map((id) => options.refresh(id).catch(options.onError)));
    } finally {
      checking = false;
    }
  }, 2_000);
  return () => clearInterval(timer);
}
