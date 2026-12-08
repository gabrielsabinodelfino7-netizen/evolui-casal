/**
 * Universal mobile barcode scanner (iOS Safari PWA + Android + Desktop)
 * and Open Food Facts API v2 nutrition lookup.
 *
 * Strategy:
 *  1) Prefer native W3C BarcodeDetector when EAN-13 is supported.
 *  2) Lazy-load `barcode-detector` v3 ESM ponyfill (ZXing-C++ WASM) on iOS Safari / Firefox.
 *  3) Always provide photo capture (`<input capture="environment">`) and manual EAN lookup fallbacks.
 */

const SCAN_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
const PONYFILL_URLS = [
  'https://fastly.jsdelivr.net/npm/barcode-detector@3/dist/es/ponyfill.min.js',
  'https://cdn.jsdelivr.net/npm/barcode-detector@3/dist/es/ponyfill.min.js'
];

let cachedDetectorPromise = null;

export function cleanBarcodeDigits(raw) {
  return String(raw || '').replace(/\D/g, '').slice(0, 14);
}

/**
 * Validates standard GS1 check digits for EAN-8, UPC-A (12), and EAN-13.
 * Returns true for valid check digits to prevent blurry false reads from live video.
 */
export function hasValidGs1CheckDigit(code) {
  const digits = cleanBarcodeDigits(code);
  if (![8, 12, 13, 14].includes(digits.length)) return false;
  const nums = digits.split('').map(Number);
  const check = nums[nums.length - 1];
  let sum = 0;
  for (let i = nums.length - 2, pos = 1; i >= 0; i -= 1, pos += 1) {
    sum += nums[i] * (pos % 2 === 1 ? 3 : 1);
  }
  const expected = (10 - (sum % 10)) % 10;
  return check === expected;
}

export async function getBarcodeDetector() {
  if (cachedDetectorPromise) return cachedDetectorPromise;

  cachedDetectorPromise = (async () => {
    // 1) Native BarcodeDetector (Android Chrome / macOS Chrome)
    if (typeof globalThis.BarcodeDetector === 'function') {
      try {
        const supported = await globalThis.BarcodeDetector.getSupportedFormats();
        const available = SCAN_FORMATS.filter((f) => supported.includes(f));
        if (available.includes('ean_13')) {
          return new globalThis.BarcodeDetector({ formats: available });
        }
      } catch {
        // Fall through to WASM ponyfill
      }
    }

    // 2) Standards-compliant ZXing-C++ WASM ponyfill (iOS Safari PWA, Firefox, desktop)
    let lastError = null;
    for (const url of PONYFILL_URLS) {
      try {
        const mod = await import(url);
        const DetectorCtor = mod.BarcodeDetector || mod.default;
        if (typeof DetectorCtor === 'function') {
          return new DetectorCtor({ formats: SCAN_FORMATS });
        }
      } catch (err) {
        lastError = err;
      }
    }
    cachedDetectorPromise = null;
    throw lastError || new Error('Não foi possível carregar o leitor de código de barras.');
  })();

  return cachedDetectorPromise;
}

/**
 * Decodes an EAN/UPC barcode from a captured photo (File/Blob).
 */
export async function decodeBarcodeFromFile(file) {
  if (!file) throw new Error('Nenhuma imagem selecionada.');
  const detector = await getBarcodeDetector();

  let bitmap = null;
  try {
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      const found = await detector.detect(bitmap);
      const code = extractBestBarcode(found);
      if (code) return code;
    }
  } catch {
    // Fallback to HTMLImageElement + canvas below
  } finally {
    bitmap?.close?.();
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
      el.src = url;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const found = await detector.detect(canvas);
    const code = extractBestBarcode(found);
    if (!code) {
      throw new Error('Código de barras não encontrado na foto. Tente com mais luz ou digite o número.');
    }
    return code;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function extractBestBarcode(results) {
  if (!Array.isArray(results) || results.length === 0) return null;
  for (const r of results) {
    const digits = cleanBarcodeDigits(r?.rawValue || r?.text || '');
    if (digits.length >= 8 && hasValidGs1CheckDigit(digits)) {
      return digits;
    }
  }
  const fallback = cleanBarcodeDigits(results[0]?.rawValue || results[0]?.text || '');
  return fallback.length >= 8 ? fallback : null;
}

/**
 * Manages live back-camera scanning inside a `<video playsinline muted>` element.
 * Stops all media tracks reliably on `.stop()` or visibility change.
 */
export function createCameraScanner({ videoEl, onDetected, onStatus, onTorchSupport, onError }) {
  let active = false;
  let stream = null;
  let track = null;
  let torchOn = false;
  let rafId = 0;
  let busyFrame = false;
  let lastTick = 0;
  let frameCounter = 0;
  let lastCandidate = '';
  let lastCandidateAt = 0;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  function handleVisibility() {
    if (document.hidden && active) {
      stop();
    }
  }

  function stop() {
    active = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    document.removeEventListener('visibilitychange', handleVisibility);
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      stream = null;
    }
    track = null;
    torchOn = false;
    if (videoEl) {
      try {
        videoEl.pause();
      } catch {
        // Ignore
      }
      videoEl.srcObject = null;
    }
  }

  async function toggleTorch() {
    if (!track || typeof track.applyConstraints !== 'function') return false;
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next }] });
      torchOn = next;
      return torchOn;
    } catch {
      return false;
    }
  }

  async function start() {
    stop();
    if (!navigator.mediaDevices?.getUserMedia) {
      onError?.('Câmera ao vivo indisponível neste navegador. Use a foto ou digite o código abaixo.');
      return;
    }

    active = true;
    document.addEventListener('visibilitychange', handleVisibility);
    onStatus?.('Abrindo câmera…');

    let detector;
    try {
      // Load camera stream & WASM decoder concurrently for faster iPhone start
      const [mediaStream, det] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: false
        }),
        getBarcodeDetector()
      ]);

      if (!active) {
        mediaStream.getTracks().forEach((t) => t.stop());
        return;
      }

      stream = mediaStream;
      detector = det;
      track = stream.getVideoTracks()[0] || null;

      // Detect optional flashlight capability
      let hasTorch = false;
      try {
        hasTorch = Boolean(track?.getCapabilities?.()?.torch);
      } catch {
        hasTorch = false;
      }
      onTorchSupport?.(hasTorch);

      videoEl.setAttribute('playsinline', '');
      videoEl.setAttribute('muted', '');
      videoEl.muted = true;
      videoEl.srcObject = stream;
      await videoEl.play();

      if (!active) {
        stop();
        return;
      }

      onStatus?.('Aponte para o código de barras');

      const loop = (now) => {
        if (!active) return;
        rafId = requestAnimationFrame(loop);
        if (busyFrame || now - lastTick < 180) return;
        if (!videoEl.videoWidth || !videoEl.videoHeight || videoEl.readyState < 2) return;

        lastTick = now;
        busyFrame = true;
        frameCounter += 1;

        const vw = videoEl.videoWidth;
        const vh = videoEl.videoHeight;
        // Crop central guide band on 2 of 3 ticks for fast decoding; full frame every 3rd tick
        const useCrop = frameCounter % 3 !== 0;
        const sx = useCrop ? Math.round(vw * 0.08) : 0;
        const sy = useCrop ? Math.round(vh * 0.24) : 0;
        const sw = useCrop ? Math.round(vw * 0.84) : vw;
        const sh = useCrop ? Math.round(vh * 0.52) : vh;

        const maxW = 960;
        const scale = Math.min(1, maxW / sw);
        const dw = Math.max(1, Math.round(sw * scale));
        const dh = Math.max(1, Math.round(sh * scale));

        if (canvas.width !== dw || canvas.height !== dh) {
          canvas.width = dw;
          canvas.height = dh;
        }
        ctx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, dw, dh);

        detector
          .detect(canvas)
          .then((results) => {
            if (!active) return;
            const code = extractBestBarcode(results);
            if (!code) return;

            const t = performance.now();
            // Accept immediately on verified EAN-13 double-read or matching consecutive read
            const confirmed =
              hasValidGs1CheckDigit(code) ||
              (code === lastCandidate && t - lastCandidateAt < 1500);

            lastCandidate = code;
            lastCandidateAt = t;

            if (confirmed) {
              if (navigator.vibrate) {
                try {
                  navigator.vibrate(40);
                } catch {
                  // Ignore
                }
              }
              stop();
              onDetected?.(code);
            }
          })
          .catch(() => {
            // Skip occasional decode frame error
          })
          .finally(() => {
            busyFrame = false;
          });
      };

      rafId = requestAnimationFrame(loop);
    } catch (err) {
      stop();
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        onError?.('Permissão da câmera negada. Libere nos ajustes do Safari, tire uma foto ou digite o código.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        onError?.('Nenhuma câmera encontrada neste aparelho. Use a foto ou digite o código abaixo.');
      } else if (name === 'NotReadableError') {
        onError?.('A câmera está em uso por outro app. Tente novamente ou digite o código.');
      } else {
        onError?.(err?.message || 'Não foi possível iniciar a câmera. Use a foto ou digite o código.');
      }
    }
  }

  return { start, stop, toggleTorch };
}

function parseServingInfo(servingSizeStr, servingQtyRaw, quantityStr) {
  const combined = `${servingSizeStr || ''} ${quantityStr || ''}`.toLowerCase();
  const isLiquid = /\b\d+(?:[.,]\d+)?\s*(?:ml|l|litro|litros)\b/.test(combined);
  const unitMode = isLiquid ? 'ml' : 'g';

  let servingGrams = Number(servingQtyRaw) || 0;
  if (!servingGrams && servingSizeStr) {
    const m = String(servingSizeStr).match(/(\d+(?:[.,]\d+)?)\s*(g|ml)\b/i);
    if (m) {
      servingGrams = Number(m[1].replace(',', '.')) || 0;
    }
  }
  servingGrams = servingGrams > 0 && servingGrams <= 2000 ? Math.round(servingGrams * 10) / 10 : 0;

  let unitLabel = '';
  if (servingGrams > 0) {
    const s = String(servingSizeStr || '').toLowerCase();
    if (s.includes('pote')) unitLabel = 'pote';
    else if (s.includes('lata')) unitLabel = 'lata';
    else if (s.includes('copo')) unitLabel = 'copo';
    else if (s.includes('fatia')) unitLabel = 'fatia';
    else if (s.includes('colher')) unitLabel = 'col.';
    else if (s.includes('barra')) unitLabel = 'barra';
    else if (s.includes('un')) unitLabel = 'un';
    else unitLabel = 'porção';
  }

  return { unitMode, servingGrams, unitLabel, rawServing: String(servingSizeStr || '').trim() };
}

function extractKcalPer100(nutriments, servingGrams) {
  if (!nutriments || typeof nutriments !== 'object') return null;

  const direct = Number(nutriments['energy-kcal_100g']);
  if (Number.isFinite(direct) && direct >= 0) {
    return Math.round(direct * 10) / 10;
  }

  const kj = Number(nutriments['energy-kj_100g']);
  if (Number.isFinite(kj) && kj >= 0) {
    return Math.round((kj / 4.184) * 10) / 10;
  }

  const energy = Number(nutriments.energy_100g);
  if (Number.isFinite(energy) && energy >= 0) {
    const unit = String(nutriments.energy_unit || 'kJ').toLowerCase();
    const kcal = unit === 'kcal' ? energy : energy / 4.184;
    return Math.round(kcal * 10) / 10;
  }

  const servingKcal = Number(nutriments['energy-kcal_serving']);
  if (Number.isFinite(servingKcal) && servingKcal >= 0 && servingGrams > 0) {
    return Math.round(((servingKcal * 100) / servingGrams) * 10) / 10;
  }

  return null;
}

/**
 * Fetches product nutrition from Open Food Facts API v2 (public CORS simple GET; no User-Agent header).
 */
export async function lookupOpenFoodFacts(rawCode, externalSignal = null) {
  const code = cleanBarcodeDigits(rawCode);
  if (code.length < 8) {
    throw new Error('Digite um código de barras válido (8 a 14 dígitos).');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  if (externalSignal) {
    externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  try {
    const fields =
      'code,product_name,product_name_pt,brands,nutriments,serving_size,serving_quantity,quantity';
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${fields}`;
    const res = await fetch(url, { method: 'GET', signal: controller.signal });

    if (res.status === 404) {
      return { found: false, code, reason: 'not_found' };
    }
    if (!res.ok) {
      throw new Error(`Servidor indisponível (HTTP ${res.status}).`);
    }

    const payload = await res.json();
    if (payload.status !== 1 || !payload.product) {
      return { found: false, code, reason: 'not_found' };
    }

    const p = payload.product;
    const rawName = String(p.product_name_pt || p.product_name || '').trim();
    const firstBrand = String(p.brands || '').split(',')[0].trim();
    const displayName =
      rawName && firstBrand && !rawName.toLowerCase().includes(firstBrand.toLowerCase())
        ? `${rawName} (${firstBrand})`.slice(0, 70)
        : (rawName || firstBrand || `Produto ${code}`).slice(0, 70);

    const serving = parseServingInfo(p.serving_size, p.serving_quantity, p.quantity);
    const kcalPer100 = extractKcalPer100(p.nutriments, serving.servingGrams);

    if (kcalPer100 === null) {
      return {
        found: true,
        missingKcal: true,
        code,
        name: displayName,
        unitMode: serving.unitMode,
        unitLabel: serving.unitLabel,
        unitGrams: serving.servingGrams,
        rawServing: serving.rawServing
      };
    }

    return {
      found: true,
      missingKcal: false,
      code,
      name: displayName,
      kcalPer100,
      unitMode: serving.unitMode,
      unitLabel: serving.unitLabel,
      unitGrams: serving.servingGrams,
      defaultQty: serving.servingGrams > 0 ? 1 : 100,
      defaultUnit: serving.servingGrams > 0 ? 'unit' : serving.unitMode,
      rawServing: serving.rawServing,
      source: 'openfoodfacts'
    };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Tempo esgotado ao consultar o produto. Verifique a internet ou cadastre manualmente.');
    }
    throw new Error('Sem conexão para buscar o código. Você pode cadastrar o produto manualmente.');
  } finally {
    clearTimeout(timer);
  }
}
