import type { PSM, Worker } from 'tesseract.js';
import { parsePlate } from './plate';

/** What the reader made of an image: the plate if it found one, and the raw text either way. */
export interface PlateReading {
  plate: string | null;
  text: string;
  confidence: number;
}

let worker: Promise<Worker> | null = null;

// Tesseract page segmentation modes (PSM in tesseract.js), as strings it accepts.
const PSM_SINGLE_LINE = '7' as PSM;
const PSM_SPARSE_TEXT = '11' as PSM;

/** One Tesseract worker for the page, created on first use from the files under ocr/ (see vite.config.ts). */
function ocrWorker(): Promise<Worker> {
  worker ??= (async () => {
    const { createWorker, OEM } = await import('tesseract.js');
    const base = new URL(`${import.meta.env.BASE_URL}ocr/`, window.location.origin).href;
    const created = await createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: `${base}worker.min.js`,
      corePath: `${base}tesseract-core-simd-lstm.wasm.js`,
      langPath: base.replace(/\/$/, ''),
      workerBlobURL: false,
    });
    await created.setParameters({
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ',
    });
    return created;
  })().catch((error: unknown) => {
    worker = null;
    throw error;
  });
  return worker;
}

/**
 * Grey, high-contrast copy of the image, dark text on light, at a size Tesseract reads well.
 * Plates come in black on white or yellow and white on green or black, so light text is inverted.
 */
export function prepare(
  source: CanvasImageSource,
  width: number,
  height: number,
): HTMLCanvasElement {
  const scale = Math.min(1, 1600 / width) * Math.max(1, 360 / height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = image.data;
  const grey = new Uint8Array(px.length / 4);
  const histogram = new Array<number>(256).fill(0);
  for (let i = 0; i < grey.length; i++) {
    const g = Math.round(0.299 * px[i * 4]! + 0.587 * px[i * 4 + 1]! + 0.114 * px[i * 4 + 2]!);
    grey[i] = g;
    histogram[g]!++;
  }
  // Otsu's threshold: the grey level that best splits text from background.
  let sum = 0;
  for (let g = 0; g < 256; g++) sum += g * histogram[g]!;
  let below = 0;
  let belowSum = 0;
  let threshold = 128;
  let bestVariance = -1;
  for (let g = 0; g < 256; g++) {
    below += histogram[g]!;
    if (below === 0) continue;
    const above = grey.length - below;
    if (above === 0) break;
    belowSum += g * histogram[g]!;
    const meanBelow = belowSum / below;
    const meanAbove = (sum - belowSum) / above;
    const variance = below * above * (meanBelow - meanAbove) ** 2;
    if (variance > bestVariance) {
      bestVariance = variance;
      threshold = g;
    }
  }
  let dark = 0;
  for (const g of grey) if (g <= threshold) dark++;
  const invert = dark > grey.length / 2;
  for (let i = 0; i < grey.length; i++) {
    const ink = grey[i]! <= threshold !== invert;
    const v = ink ? 0 : 255;
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/**
 * Reads a plate from a camera frame or photo; everything runs in the browser. First as one line of
 * text (a plate cropped by the guide box; Tesseract's own layout guess can miss text inside the
 * plate's frame), then, if no plate turns up, as text anywhere in the picture (a whole photo).
 */
export async function readPlate(image: HTMLCanvasElement): Promise<PlateReading> {
  const ocr = await ocrWorker();
  let reading: PlateReading | null = null;
  for (const mode of [PSM_SINGLE_LINE, PSM_SPARSE_TEXT]) {
    await ocr.setParameters({ tessedit_pageseg_mode: mode });
    const { data } = await ocr.recognize(image);
    reading = { plate: parsePlate(data.text), text: data.text.trim(), confidence: data.confidence };
    if (reading.plate) return reading;
  }
  return reading!;
}
