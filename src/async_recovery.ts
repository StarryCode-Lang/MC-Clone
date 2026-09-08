export interface ReadyState { ready: boolean }
export type LoadResult = 'loaded' | 'failed' | 'skipped';
export interface OptionalLoadState extends ReadyState { loading?: boolean; error?: string }

export async function initializeWithRecovery(
  state: ReadyState,
  init: () => Promise<unknown>,
  setStatus: (status: 'initializing' | 'ready' | 'failed') => void,
  onFailure: (error: unknown) => void,
): Promise<boolean> {
  state.ready = false;
  setStatus('initializing');
  try {
    await init();
    state.ready = true;
    setStatus('ready');
    return true;
  } catch (error) {
    state.ready = false;
    setStatus('failed');
    onFailure(error);
    return false;
  }
}

export async function loadOptionalWithRetry(state: OptionalLoadState, enabled: boolean, load: () => Promise<void>): Promise<LoadResult> {
  if (!enabled || state.loading) return 'skipped';
  state.loading = true;
  try {
    await load();
    state.ready = true;
    delete state.error;
    return 'loaded';
  } catch (error) {
    state.ready = false;
    state.error = String(error);
    return 'failed';
  } finally {
    state.loading = false;
  }
}
