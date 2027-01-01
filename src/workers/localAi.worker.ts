/// <reference lib="webworker" />

const TRANSFORMERS_DIST_URL =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/';
const TRANSFORMERS_CDN_URL = `${TRANSFORMERS_DIST_URL}transformers.min.js`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TransformersModule = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  AutoModelForImageTextToText?: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  AutoModelForVision2Seq?: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  AutoProcessor: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  env: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pipeline: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  RawImage: any;
};

let transformersPromise: Promise<TransformersModule> | null = null;

function isLowMemoryDevice(): boolean {
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  return typeof mem === 'number' && mem > 0 && mem <= 4;
}

function loadTransformers(): Promise<TransformersModule> {
  if (!transformersPromise) {
    transformersPromise = (
      import(/* @vite-ignore */ TRANSFORMERS_CDN_URL) as Promise<TransformersModule>
    )
      .then((mod) => {
        mod.env.allowLocalModels = false;
        mod.env.useBrowserCache = true;
        if (mod.env.backends?.onnx?.wasm) {
          mod.env.backends.onnx.wasm.wasmPaths = TRANSFORMERS_DIST_URL;
          // Restrict WASM thread pool on low-RAM mobile browsers to cut peak memory
          if (isLowMemoryDevice()) {
            mod.env.backends.onnx.wasm.numThreads = 1;
          }
        }
        return mod;
      })
      .catch((err) => {
        transformersPromise = null;
        throw err;
      });
  }
  return transformersPromise;
}

type DeviceKind = 'webgpu' | 'wasm';
type ModelStage = 'voice' | 'vision';

const WHISPER_MODEL = 'onnx-community/whisper-tiny.en';
const VISION_MODEL = 'HuggingFaceTB/SmolVLM-256M-Instruct';

const INIT_TIMEOUT_MS = 60_000;

interface DeviceCapabilities {
  device: DeviceKind;
  hasShaderF16: boolean;
}

let cachedCaps: DeviceCapabilities | null = null;
// Only keep ONE heavy model session alive in RAM at a time to prevent mobile OOM crashes.
// Both models stay permanently stored in the browser Cache API on disk.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let transcriberPromise: Promise<{ model: any; device: DeviceKind }> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let visionBundlePromise: Promise<{ processor: any; model: any; device: DeviceKind }> | null = null;

async function safeDispose(obj: unknown): Promise<void> {
  if (!obj || typeof obj !== 'object') return;
  const disposable = obj as { dispose?: () => Promise<void> | void };
  if (typeof disposable.dispose === 'function') {
    try {
      await disposable.dispose();
    } catch {
      // Ignore disposal errors
    }
  }
}

async function releaseVoiceModel(): Promise<void> {
  if (!transcriberPromise) return;
  const prev = transcriberPromise;
  transcriberPromise = null;
  try {
    const bundle = await prev;
    await safeDispose(bundle?.model);
  } catch {
    // Previous load failed; nothing to dispose
  }
}

async function releaseVisionModel(): Promise<void> {
  if (!visionBundlePromise) return;
  const prev = visionBundlePromise;
  visionBundlePromise = null;
  try {
    const bundle = await prev;
    await safeDispose(bundle?.model);
  } catch {
    // Previous load failed; nothing to dispose
  }
}

function isOutOfMemoryError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /out of memory|oom|allocation|bad_alloc|arraybuffer|memory access|offset is out of bounds/i.test(
    msg,
  );
}

async function detectCapabilities(): Promise<DeviceCapabilities> {
  if (cachedCaps) return cachedCaps;
  try {
    const gpu = (
      navigator as unknown as {
        gpu?: {
          requestAdapter: () => Promise<{ features?: { has?: (f: string) => boolean } } | null>;
        };
      }
    ).gpu;
    if (gpu) {
      const adapter = await gpu.requestAdapter();
      if (adapter) {
        const hasShaderF16 = Boolean(adapter.features?.has?.('shader-f16'));
        cachedCaps = { device: 'webgpu', hasShaderF16 };
        return cachedCaps;
      }
    }
  } catch {
    // Fall back to WASM cleanly
  }
  cachedCaps = { device: 'wasm', hasShaderF16: false };
  return cachedCaps;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function shortFileName(file: string): string {
  const parts = file.split('/');
  return parts[parts.length - 1] || file;
}

function makeProgressTracker(stage: ModelStage) {
  const fileProgress = new Map<string, { loaded: number; total: number; done: boolean }>();

  const emitProgress = (
    phase: 'downloading' | 'initializing',
    pct: number,
    detail: string,
    status: string,
    file: string,
  ) => {
    let loaded = 0;
    let total = 0;
    for (const v of fileProgress.values()) {
      loaded += v.loaded;
      total += v.total;
    }
    self.postMessage({
      type: 'progress',
      stage,
      phase,
      status,
      detail,
      file,
      progress: pct,
      loadedBytes: loaded,
      totalBytes: total,
    });
  };

  const callback = (info: {
    status?: string;
    file?: string;
    loaded?: number;
    total?: number;
    progress?: number;
  }) => {
    const status = info.status ?? 'progress';
    const rawFile = info.file || 'model';
    const label = shortFileName(rawFile);

    if (status === 'ready') {
      emitProgress('initializing', 99, 'Finalizing model session...', 'ready', rawFile);
      return;
    }

    if (status === 'initiate' || status === 'download') {
      if (!fileProgress.has(rawFile)) {
        fileProgress.set(rawFile, { loaded: 0, total: 0, done: false });
      }
    }

    if (typeof info.loaded === 'number' && typeof info.total === 'number' && info.total > 0) {
      fileProgress.set(rawFile, {
        loaded: info.loaded,
        total: info.total,
        done: info.loaded >= info.total,
      });
    } else if (status === 'done') {
      const prev = fileProgress.get(rawFile);
      fileProgress.set(rawFile, {
        loaded: prev?.total && prev.total > 0 ? prev.total : 1,
        total: prev?.total && prev.total > 0 ? prev.total : 1,
        done: true,
      });
    }

    let loaded = 0;
    let total = 0;
    let pendingCount = 0;
    let hasOnnxFile = false;

    for (const [k, v] of fileProgress.entries()) {
      if (k.endsWith('.onnx') || k.endsWith('.onnx_data')) hasOnnxFile = true;
      if (!v.done) pendingCount++;
      if (v.total > 1) {
        loaded += v.loaded;
        total += v.total;
      }
    }

    const rawPct =
      total > 0
        ? Math.round((loaded / total) * 100)
        : typeof info.progress === 'number'
          ? Math.round(info.progress)
          : 0;

    const maxPct = hasOnnxFile ? 99 : Math.min(rawPct, 12);
    const pct = Math.min(maxPct, Math.max(0, rawPct));

    if (hasOnnxFile && pendingCount === 0) {
      emitProgress('initializing', 99, 'Initializing engine on device...', 'initializing', rawFile);
    } else {
      const isWeight = rawFile.endsWith('.onnx') || rawFile.endsWith('.onnx_data');
      const detail = isWeight
        ? `Downloading ${label}`
        : `Loading config (${label})`;
      emitProgress('downloading', pct, detail, status, rawFile);
    }
  };

  return {
    callback,
    notifyInitializing(detail: string) {
      emitProgress('initializing', 99, detail, 'initializing', '');
    },
    resetForFallback() {
      fileProgress.clear();
    },
  };
}

async function getTranscriber() {
  // Always free vision model RAM before loading voice model
  await releaseVisionModel();

  if (!transcriberPromise) {
    const caps = await detectCapabilities();
    const tracker = makeProgressTracker('voice');
    transcriberPromise = (async () => {
      const { pipeline } = await loadTransformers();
      if (caps.device === 'webgpu' && caps.hasShaderF16) {
        try {
          const model = await withTimeout(
            pipeline('automatic-speech-recognition', WHISPER_MODEL, {
              device: 'webgpu',
              dtype: 'fp16',
              progress_callback: tracker.callback,
            }),
            INIT_TIMEOUT_MS,
            'Whisper WebGPU init',
          );
          return { model, device: 'webgpu' as DeviceKind };
        } catch {
          tracker.resetForFallback();
          cachedCaps = { device: 'wasm', hasShaderF16: false };
          self.postMessage({ type: 'device', device: 'wasm' });
        }
      }

      tracker.notifyInitializing('Loading voice model (WASM q8)...');
      const model = await pipeline('automatic-speech-recognition', WHISPER_MODEL, {
        device: 'wasm',
        dtype: 'q8',
        progress_callback: tracker.callback,
      });
      return { model, device: 'wasm' as DeviceKind };
    })().catch((err) => {
      transcriberPromise = null;
      throw err;
    });
  }
  return transcriberPromise;
}

async function getVisionBundle() {
  // Always free voice model RAM before loading vision model
  await releaseVoiceModel();

  if (!visionBundlePromise) {
    const caps = await detectCapabilities();
    const tracker = makeProgressTracker('vision');
    visionBundlePromise = (async () => {
      const mod = await loadTransformers();
      const { AutoProcessor } = mod;
      const VisionModel = mod.AutoModelForImageTextToText ?? mod.AutoModelForVision2Seq;
      const processor = await AutoProcessor.from_pretrained(VISION_MODEL, {
        progress_callback: tracker.callback,
      });

      // Disable multi-tile image splitting on SmolVLM to slash peak RAM & speed up mobile inference
      try {
        if (processor?.image_processor && 'do_image_splitting' in processor.image_processor) {
          processor.image_processor.do_image_splitting = false;
        }
      } catch {
        // Ignore if processor config is frozen
      }

      if (caps.device === 'webgpu' && caps.hasShaderF16) {
        try {
          const model = await withTimeout(
            VisionModel.from_pretrained(VISION_MODEL, {
              dtype: {
                embed_tokens: 'q4f16',
                vision_encoder: 'q4f16',
                decoder_model_merged: 'q4f16',
              },
              device: 'webgpu',
              progress_callback: tracker.callback,
            }),
            INIT_TIMEOUT_MS,
            'SmolVLM WebGPU init',
          );
          return { processor, model, device: 'webgpu' as DeviceKind };
        } catch {
          tracker.resetForFallback();
          cachedCaps = { device: 'wasm', hasShaderF16: false };
          self.postMessage({ type: 'device', device: 'wasm' });
        }
      }

      tracker.notifyInitializing('Switching to compatible WASM engine...');
      // Prefer q8 quantized weights on WASM to keep RAM usage well below mobile tab limits
      const model = await VisionModel.from_pretrained(VISION_MODEL, {
        dtype: {
          embed_tokens: 'q8',
          vision_encoder: 'q8',
          decoder_model_merged: 'q8',
        },
        device: 'wasm',
        progress_callback: tracker.callback,
      });

      return { processor, model, device: 'wasm' as DeviceKind };
    })().catch((err) => {
      visionBundlePromise = null;
      throw err;
    });
  }
  return visionBundlePromise;
}

type WorkerRequest =
  | { id: string; action: 'preload'; loadVision?: boolean; loadVoice?: boolean }
  | { id: string; action: 'transcribe'; audio: Float32Array }
  | { id: string; action: 'describe-image'; imageDataUrl: string }
  | { id: string; action: 'release-memory' };

self.addEventListener('message', async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.action === 'release-memory') {
      await Promise.all([releaseVoiceModel(), releaseVisionModel()]);
      self.postMessage({ id: msg.id, type: 'result', data: { released: true } });
      return;
    }

    if (msg.action === 'preload') {
      const caps = await detectCapabilities();
      const effectiveDevice: DeviceKind =
        caps.device === 'webgpu' && caps.hasShaderF16 ? 'webgpu' : 'wasm';
      self.postMessage({ type: 'device', device: effectiveDevice });

      let finalDevice = effectiveDevice;

      if (msg.loadVoice !== false) {
        const voice = await getTranscriber();
        finalDevice = voice.device;
        self.postMessage({ type: 'stage-ready', stage: 'voice', device: voice.device });
        // Release Whisper from RAM immediately before caching SmolVLM (weights stay cached on disk)
        if (msg.loadVision !== false) {
          await releaseVoiceModel();
        }
      }
      if (msg.loadVision !== false) {
        const vision = await getVisionBundle();
        finalDevice = vision.device;
        self.postMessage({ type: 'stage-ready', stage: 'vision', device: vision.device });
        // Free heavy model RAM right after caching completes; reloads quickly from Cache API when used
        await releaseVisionModel();
      }

      self.postMessage({ id: msg.id, type: 'result', data: { ready: true, device: finalDevice } });
      return;
    }

    if (msg.action === 'transcribe') {
      const { model: transcriber } = await getTranscriber();
      const output = await transcriber(msg.audio, {
        chunk_length_s: 30,
        stride_length_s: 5,
      });
      const text = Array.isArray(output)
        ? output.map((o) => o?.text ?? '').join(' ').trim()
        : String(output?.text ?? '').trim();
      self.postMessage({ id: msg.id, type: 'result', data: { text } });
      return;
    }

    if (msg.action === 'describe-image') {
      const { RawImage } = await loadTransformers();
      const { processor, model } = await getVisionBundle();
      const image = await RawImage.fromURL(msg.imageDataUrl);
      const messages = [
        {
          role: 'user',
          content: [
            { type: 'image' },
            {
              type: 'text',
              text: 'List the foods on this plate in one short sentence.',
            },
          ],
        },
      ];
      const prompt = processor.apply_chat_template(messages, {
        add_generation_prompt: true,
      });

      let inputs: Record<string, { dims?: number[]; dispose?: () => void }> | null = null;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let generatedIds: any = null;
      try {
        inputs = await processor(prompt, [image], { do_image_splitting: false });
        generatedIds = await model.generate({
          ...inputs,
          max_new_tokens: 36,
          do_sample: false,
        });
        const inputLen = inputs?.input_ids?.dims?.at(-1) ?? 0;
        const decoded = processor.batch_decode(
          generatedIds.slice(null, [inputLen, null]),
          { skip_special_tokens: true },
        );
        const caption = String(decoded?.[0] ?? '').trim();
        self.postMessage({ id: msg.id, type: 'result', data: { caption } });
      } finally {
        // Free ONNX input/output tensors immediately to prevent mobile memory buildup
        if (inputs) {
          for (const val of Object.values(inputs)) {
            await safeDispose(val);
          }
        }
        await safeDispose(generatedIds);
        // On low-memory phones, release the vision session right after decoding
        if (isLowMemoryDevice()) {
          await releaseVisionModel();
        }
      }
      return;
    }
  } catch (err) {
    if (isOutOfMemoryError(err)) {
      await Promise.all([releaseVoiceModel(), releaseVisionModel()]);
      self.postMessage({
        id: msg.id,
        type: 'error',
        error:
          'This device ran low on memory while running the photo AI model. Close other browser tabs and try again, or type your meal instead.',
      });
      return;
    }
    const message =
      err instanceof Error ? err.message : 'Local AI task failed on this device.';
    self.postMessage({ id: msg.id, type: 'error', error: message });
  }
});
