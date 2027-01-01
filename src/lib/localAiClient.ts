import type {
  NormalizedPlanContext,
  NormalizedScoreContext,
  RefinedPlanOutput,
  RefinedScoreOutput,
} from './aiContext.ts';

export type LocalAIStage = 'idle' | 'voice' | 'vision' | 'ready' | 'error';
export type ModelPhase = 'idle' | 'downloading' | 'initializing' | 'ready' | 'error';

export interface LocalAIState {
  device: 'webgpu' | 'wasm' | null;
  voiceReady: boolean;
  visionReady: boolean;
  voiceProgress: number;
  visionProgress: number;
  voicePhase: ModelPhase;
  visionPhase: ModelPhase;
  voiceDetail: string;
  visionDetail: string;
  stage: LocalAIStage;
  statusMessage: string;
  error: string | null;
  preloadActive: boolean;
  cachedOnDevice: boolean;
}

type StateListener = (state: LocalAIState) => void;

const INITIAL_STATE: LocalAIState = {
  device: null,
  voiceReady: false,
  visionReady: false,
  voiceProgress: 0,
  visionProgress: 0,
  voicePhase: 'idle',
  visionPhase: 'idle',
  voiceDetail: '',
  visionDetail: '',
  stage: 'idle',
  statusMessage: 'Local AI not downloaded yet',
  error: null,
  preloadActive: false,
  cachedOnDevice: false,
};

let worker: Worker | null = null;
let reqSeq = 0;
let state: LocalAIState = { ...INITIAL_STATE };
const listeners = new Set<StateListener>();
const pending = new Map<
  string,
  { resolve: (val: unknown) => void; reject: (err: Error) => void }
>();

function emit() {
  const snapshot = { ...state };
  listeners.forEach((fn) => fn(snapshot));
}

function updateState(patch: Partial<LocalAIState>) {
  state = { ...state, ...patch };
  emit();
}

export function subscribeLocalAI(listener: StateListener): () => void {
  listeners.add(listener);
  listener({ ...state });
  return () => {
    listeners.delete(listener);
  };
}

export function getLocalAIState(): LocalAIState {
  return { ...state };
}

function ensureWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('../workers/localAi.worker.ts', import.meta.url), {
    type: 'module',
  });

  worker.addEventListener('message', (event: MessageEvent) => {
    const msg = event.data;
    if (msg.type === 'device') {
      updateState({ device: msg.device });
      return;
    }
    if (msg.type === 'progress') {
      const phase: ModelPhase =
        msg.phase === 'initializing' ? 'initializing' : 'downloading';
      const detail = typeof msg.detail === 'string' ? msg.detail : '';
      const rawPct = typeof msg.progress === 'number' ? msg.progress : 0;

      if (msg.stage === 'voice') {
        const nextPct =
          phase === 'initializing'
            ? 99
            : Math.max(state.voiceProgress, Math.min(99, rawPct));
        updateState({
          stage: 'voice',
          voicePhase: phase,
          voiceProgress: nextPct,
          voiceDetail: detail,
          statusMessage:
            phase === 'initializing'
              ? 'Initializing voice model...'
              : `Downloading voice model (${nextPct}%)`,
        });
      } else if (msg.stage === 'vision') {
        const nextPct =
          phase === 'initializing'
            ? 99
            : Math.max(state.visionProgress, Math.min(99, rawPct));
        updateState({
          stage: 'vision',
          visionPhase: phase,
          visionProgress: nextPct,
          visionDetail: detail,
          statusMessage:
            phase === 'initializing'
              ? 'Initializing meal vision engine...'
              : `Downloading meal vision model (${nextPct}%)`,
        });
      }
      return;
    }
    if (msg.type === 'stage-ready') {
      if (msg.stage === 'voice') {
        updateState({
          device: msg.device ?? state.device,
          voiceReady: true,
          voicePhase: 'ready',
          voiceProgress: 100,
          voiceDetail: 'Cached & ready',
          statusMessage: state.visionReady
            ? 'Local AI ready offline'
            : 'Voice ready · Preparing meal vision...',
        });
      } else if (msg.stage === 'vision') {
        updateState({
          device: msg.device ?? state.device,
          visionReady: true,
          visionPhase: 'ready',
          visionProgress: 100,
          visionDetail: 'Cached & ready',
          stage: state.voiceReady ? 'ready' : state.stage,
          statusMessage: 'Local AI ready offline',
        });
      }
      return;
    }
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id)!;
      pending.delete(msg.id);
      if (msg.type === 'result') p.resolve(msg.data);
      else p.reject(new Error(msg.error || 'Local AI failed.'));
    }
  });

  worker.addEventListener('error', (err) => {
    updateState({
      stage: 'error',
      preloadActive: false,
      voicePhase: state.voiceReady ? 'ready' : 'error',
      visionPhase: state.visionReady ? 'ready' : 'error',
      error: err.message || 'Local AI worker crashed.',
      statusMessage: 'Local AI encountered an error',
    });
  });

  return worker;
}

function callWorker<T>(payload: Record<string, unknown>): Promise<T> {
  const id = `req_${++reqSeq}`;
  const w = ensureWorker();
  return new Promise<T>((resolve, reject) => {
    pending.set(id, {
      resolve: resolve as (val: unknown) => void,
      reject,
    });
    w.postMessage({ id, ...payload });
  });
}

export async function verifyBrowserCachePresent(): Promise<boolean> {
  try {
    if (!('caches' in window)) return false;
    const names = await caches.keys();
    const transformersCaches = names.filter((n) =>
      n.toLowerCase().includes('transformers'),
    );
    if (transformersCaches.length === 0) return false;
    for (const name of transformersCaches) {
      const cache = await caches.open(name);
      const keys = await cache.keys();
      if (keys.length >= 2) return true;
    }
  } catch {
    // ignore storage access errors
  }
  return false;
}

export async function preloadLocalAI(): Promise<void> {
  if (state.preloadActive || (state.voiceReady && state.visionReady)) return;

  try {
    if (navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => {});
    }
  } catch {
    // Storage persistence optional
  }

  const alreadyCached = hasLocalAICacheFlag() || (await verifyBrowserCachePresent());

  updateState({
    preloadActive: true,
    error: null,
    stage: 'voice',
    cachedOnDevice: alreadyCached,
    voicePhase: state.voiceReady ? 'ready' : 'downloading',
    visionPhase: state.visionReady ? 'ready' : 'idle',
    statusMessage: alreadyCached
      ? 'Restoring cached offline AI...'
      : 'Checking device acceleration...',
  });

  try {
    const res = await callWorker<{ ready: boolean; device: 'webgpu' | 'wasm' }>({
      action: 'preload',
      loadVoice: true,
      loadVision: true,
    });
    updateState({
      device: res.device,
      voiceReady: true,
      visionReady: true,
      voicePhase: 'ready',
      visionPhase: 'ready',
      voiceProgress: 100,
      visionProgress: 100,
      voiceDetail: 'Cached & ready',
      visionDetail: 'Cached & ready',
      stage: 'ready',
      preloadActive: false,
      cachedOnDevice: true,
      statusMessage: 'Local AI ready offline',
    });
    try {
      localStorage.setItem('pulsetrack_local_ai_cached', '1');
    } catch {
      // ignore storage errors
    }
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Unable to download local AI models.';
    updateState({
      stage: 'error',
      preloadActive: false,
      voicePhase: state.voiceReady ? 'ready' : 'error',
      visionPhase: state.visionReady ? 'ready' : 'error',
      error: msg,
      statusMessage: 'Download interrupted — tap to retry',
    });
  }
}

export function hasLocalAICacheFlag(): boolean {
  try {
    return localStorage.getItem('pulsetrack_local_ai_cached') === '1';
  } catch {
    return false;
  }
}

export async function clearLocalAICache(): Promise<void> {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  pending.clear();
  try {
    if ('caches' in window) {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => n.toLowerCase().includes('transformers'))
          .map((n) => caches.delete(n)),
      );
    }
    localStorage.removeItem('pulsetrack_local_ai_cached');
  } catch {
    // ignore cleanup failures
  }
  state = { ...INITIAL_STATE };
  emit();
}

export async function decodeAudioBlobTo16k(blob: Blob): Promise<Float32Array> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const targetRate = 16000;
    const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate));
    const offline = new OfflineAudioContext(1, frameCount, targetRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function transcribeAudioLocally(blob: Blob): Promise<string> {
  const pcm16k = await decodeAudioBlobTo16k(blob);
  const res = await callWorker<{ text: string }>({
    action: 'transcribe',
    audio: pcm16k,
  });
  return (res.text ?? '').trim();
}

export function isLowMemoryDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  return typeof mem === 'number' && mem > 0 && mem <= 4;
}

export async function releaseLocalAIMemory(): Promise<void> {
  if (!worker) return;
  try {
    await callWorker<{ released: boolean }>({ action: 'release-memory' });
  } catch {
    // Ignore release errors when worker is idle or restarting
  }
}

export async function resizeImageFileToDataUrl(
  file: File,
  maxSize = 384,
): Promise<string> {
  // Fast low-RAM path using createImageBitmap so raw 12 MP camera files are never decoded as full-size base64
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    const canvas = document.createElement('canvas');
    try {
      bitmap = await createImageBitmap(file);
      const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0, w, h);
        return canvas.toDataURL('image/jpeg', 0.78);
      }
    } catch {
      // Fall through to object URL path below
    } finally {
      bitmap?.close();
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  // Fallback low-RAM path using object URL (released immediately after draw)
  const objectUrl = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode selected photo.'));
      el.src = objectUrl;
    });
    const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas unavailable on this browser.');
    }
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.78);
  } finally {
    URL.revokeObjectURL(objectUrl);
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function describeMealImageLocally(dataUrl: string): Promise<string> {
  const res = await callWorker<{ caption: string }>({
    action: 'describe-image',
    imageDataUrl: dataUrl,
  });
  return (res.caption ?? '').trim();
}

function callWorkerWithTimeout<T>(
  payload: Record<string, unknown>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(new Error('Local AI coaching skipped.'));
  }
  const id = `req_${++reqSeq}`;
  const w = ensureWorker();
  return new Promise<T>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      cleanup();
      pending.delete(id);
      reject(new Error('Local AI coaching skipped.'));
    };
    const timer = setTimeout(() => {
      cleanup();
      pending.delete(id);
      reject(new Error('Local AI coaching timed out.'));
    }, timeoutMs);
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    pending.set(id, {
      resolve: (val: unknown) => {
        cleanup();
        resolve(val as T);
      },
      reject: (err: Error) => {
        cleanup();
        reject(err);
      },
    });
    w.postMessage({ id, ...payload });
  });
}

export async function isLocalAICachedOnDevice(): Promise<boolean> {
  if (state.visionReady || state.cachedOnDevice || hasLocalAICacheFlag()) {
    return true;
  }
  return verifyBrowserCachePresent();
}

export async function refineScoreCoachingLocally(
  context: NormalizedScoreContext,
  timeoutMs = 25_000,
  signal?: AbortSignal,
): Promise<RefinedScoreOutput | null> {
  try {
    const available = await isLocalAICachedOnDevice();
    if (!available || signal?.aborted) return null;
    const res = await callWorkerWithTimeout<{ refined: RefinedScoreOutput }>(
      { action: 'refine-score', context },
      timeoutMs,
      signal,
    );
    return res?.refined ?? null;
  } catch {
    return null;
  }
}

export async function refinePlanLocally(
  context: NormalizedPlanContext,
  timeoutMs = 25_000,
  signal?: AbortSignal,
): Promise<RefinedPlanOutput | null> {
  try {
    const available = await isLocalAICachedOnDevice();
    if (!available || signal?.aborted) return null;
    const res = await callWorkerWithTimeout<{ refined: RefinedPlanOutput }>(
      { action: 'refine-plan', context },
      timeoutMs,
      signal,
    );
    return res?.refined ?? null;
  } catch {
    return null;
  }
}
