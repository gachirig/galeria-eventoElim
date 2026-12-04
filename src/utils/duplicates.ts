import type { MediaItem } from '../types/media';

export type DuplicateSensitivity = 'strict' | 'balanced' | 'broad';
export type DuplicateReason = 'exact_md5' | 'exact_size' | 'same_name' | 'visual_match';

export interface VisualSignature {
  dHash: bigint;
  /** Vector RGB normalizado en cuadrícula 4x4 (48 valores 0-255) para evitar falsos positivos */
  colorVector: number[];
}

export interface DuplicateGroup {
  groupId: string;
  reason: DuplicateReason;
  reasonLabel: string;
  similarityPercent: number;
  items: MediaItem[];
  recommendedId: string;
  recommendedReason: string;
  reclaimableBytes: number;
}

const SENSITIVITY_CONFIG: Record<
  DuplicateSensitivity,
  { maxHamming: number; maxColorDiff: number; label: string; description: string }
> = {
  strict: {
    maxHamming: 5,
    maxColorDiff: 18,
    label: 'Estricta',
    description: 'Solo copias prácticamente idénticas (ej. reenviadas por WhatsApp)',
  },
  balanced: {
    maxHamming: 10,
    maxColorDiff: 28,
    label: 'Balanceada',
    description: 'Copias comprimidas y fotos casi iguales tomadas seguidas',
  },
  broad: {
    maxHamming: 15,
    maxColorDiff: 38,
    label: 'Amplia',
    description: 'Incluye ráfagas y encuadres muy parecidos para elegir la mejor',
  },
};

export function getSensitivityPresets() {
  return SENSITIVITY_CONFIG;
}

/**
 * Normaliza el nombre quitando extensión y sufijos de copia comunes:
 * "IMG_2041 (1).jpg", "IMG_2041-copy.jpeg", "IMG_2041_1.jpg" -> "img_2041"
 */
export function normalizeBaseFileName(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '').trim().toLowerCase();
  return withoutExt
    .replace(/\s*\(\d+\)\s*$/, '')
    .replace(/[\s_-]+(?:copy|copia|edited|editado)\s*\d*$/i, '')
    .trim();
}

/**
 * Calcula dHash perceptual de 64 bits + vector de color 4x4 sobre una imagen
 * (preferiblemente data:image/... devuelta por Apps Script para evitar CORS).
 */
export function computeVisualSignature(imageSrc: string): Promise<VisualSignature | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (!imageSrc.startsWith('data:') && !imageSrc.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.referrerPolicy = 'no-referrer';

    let settled = false;
    const finish = (sig: VisualSignature | null) => {
      if (settled) return;
      settled = true;
      resolve(sig);
    };

    const timeout = window.setTimeout(() => finish(null), 5000);

    img.onload = () => {
      window.clearTimeout(timeout);
      try {
        // 1. dHash 64-bit: redimensionar a 9x8 en escala de grises
        const hashCanvas = document.createElement('canvas');
        hashCanvas.width = 9;
        hashCanvas.height = 8;
        const hCtx = hashCanvas.getContext('2d', { willReadFrequently: true });
        if (!hCtx) return finish(null);

        hCtx.drawImage(img, 0, 0, 9, 8);
        const hData = hCtx.getImageData(0, 0, 9, 8).data;

        const gray: number[] = [];
        for (let i = 0; i < hData.length; i += 4) {
          gray.push(0.299 * hData[i] + 0.587 * hData[i + 1] + 0.114 * hData[i + 2]);
        }

        let bits = 0n;
        let bitIndex = 0n;
        for (let y = 0; y < 8; y++) {
          for (let x = 0; x < 8; x++) {
            const left = gray[y * 9 + x];
            const right = gray[y * 9 + x + 1];
            if (left > right) {
              bits |= 1n << bitIndex;
            }
            bitIndex += 1n;
          }
        }

        // 2. Firma de color 4x4 RGB para evitar falsos positivos entre escenas distintas
        const colorCanvas = document.createElement('canvas');
        colorCanvas.width = 4;
        colorCanvas.height = 4;
        const cCtx = colorCanvas.getContext('2d', { willReadFrequently: true });
        if (!cCtx) return finish(null);

        cCtx.drawImage(img, 0, 0, 4, 4);
        const cData = cCtx.getImageData(0, 0, 4, 4).data;
        const colorVector: number[] = [];
        for (let i = 0; i < cData.length; i += 4) {
          colorVector.push(cData[i], cData[i + 1], cData[i + 2]);
        }

        finish({ dHash: bits, colorVector });
      } catch {
        finish(null);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timeout);
      finish(null);
    };

    img.src = imageSrc;
  });
}

function hammingDistance64(a: bigint, b: bigint): number {
  let xor = a ^ b;
  let dist = 0;
  while (xor > 0n) {
    dist += Number(xor & 1n);
    xor >>= 1n;
  }
  return dist;
}

function averageColorDiff(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 255;
  let total = 0;
  for (let i = 0; i < a.length; i++) {
    total += Math.abs(a[i] - b[i]);
  }
  return total / a.length;
}

/**
 * Puntúa cada foto de un grupo para recomendar automáticamente cuál conservar:
 * 1) Mayor resolución en píxeles (width * height)
 * 2) Mayor tamaño original en bytes (menos compresión)
 * 3) Metadatos más completos (nombre de invitado + descripción)
 * 4) Primera en haberse subido
 */
export function pickBestMediaItem(items: MediaItem[]): {
  best: MediaItem;
  reason: string;
  sorted: MediaItem[];
} {
  const sorted = [...items].sort((a, b) => {
    const pixelsA = (a.width || 0) * (a.height || 0);
    const pixelsB = (b.width || 0) * (b.height || 0);
    if (pixelsA !== pixelsB) return pixelsB - pixelsA;

    if (a.size !== b.size) return b.size - a.size;

    const metaScoreA = (a.guestName.trim() ? 2 : 0) + (a.description.trim() ? 1 : 0);
    const metaScoreB = (b.guestName.trim() ? 2 : 0) + (b.description.trim() ? 1 : 0);
    if (metaScoreA !== metaScoreB) return metaScoreB - metaScoreA;

    return new Date(a.uploadedAt).getTime() - new Date(b.uploadedAt).getTime();
  });

  const best = sorted[0];
  const second = sorted[1];

  let reason = 'Mejor copia recomendada';
  if (best && second) {
    const pixelsBest = (best.width || 0) * (best.height || 0);
    const pixelsSecond = (second.width || 0) * (second.height || 0);

    if (pixelsBest > pixelsSecond && best.size > second.size) {
      reason = 'Mayor resolución y calidad original';
    } else if (pixelsBest > pixelsSecond) {
      reason = 'Mayor resolución en píxeles';
    } else if (best.size > second.size) {
      reason = 'Mayor calidad (menos compresión)';
    } else if (best.guestName.trim() && !second.guestName.trim()) {
      reason = 'Con metadatos más completos';
    } else {
      reason = 'Original subido primero';
    }
  }

  return { best, reason, sorted };
}

/**
 * Agrupa duplicados combinando detección exacta (MD5, tamaño idéntico, nombre repetido)
 * y detección visual perceptual (dHash + firma de color) mediante Union-Find.
 */
export function findDuplicateGroups(
  items: MediaItem[],
  visualSignatures: Record<string, VisualSignature> = {},
  sensitivity: DuplicateSensitivity = 'balanced'
): DuplicateGroup[] {
  if (items.length < 2) return [];

  const n = items.length;
  const parent = Array.from({ length: n }, (_, i) => i);

  const find = (x: number): number => {
    let root = x;
    while (parent[root] !== root) root = parent[root];
    let curr = x;
    while (parent[curr] !== root) {
      const next = parent[curr];
      parent[curr] = root;
      curr = next;
    }
    return root;
  };

  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  interface EdgeMeta {
    reason: DuplicateReason;
    similarity: number;
  }

  const pairReasons = new Map<string, EdgeMeta>();
  const registerMatch = (i: number, j: number, reason: DuplicateReason, similarity: number) => {
    union(i, j);
    const key = i < j ? `${i}:${j}` : `${j}:${i}`;
    const existing = pairReasons.get(key);
    if (!existing || similarity > existing.similarity) {
      pairReasons.set(key, { reason, similarity });
    }
  };

  // 1. Duplicados exactos por MD5 de Google Drive
  const md5Map = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const md5 = items[i].md5Checksum?.trim();
    if (!md5) continue;
    const prev = md5Map.get(md5);
    if (prev !== undefined) {
      registerMatch(prev, i, 'exact_md5', 100);
    } else {
      md5Map.set(md5, i);
    }
  }

  // 2. Duplicados exactos por tamaño en bytes idéntico + mismo mediaType (respaldo cuando falta MD5)
  const sizeMap = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const size = items[i].size;
    if (!size || size < 10_000) continue; // Ignorar archivos diminutos para evitar colisiones
    const key = `${items[i].mediaType}:${size}`;
    const prev = sizeMap.get(key);
    if (prev !== undefined) {
      // Si ambos tienen MD5 distintos, NO son duplicados exactos por tamaño
      const md5A = items[prev].md5Checksum;
      const md5B = items[i].md5Checksum;
      if (!md5A || !md5B || md5A === md5B) {
        registerMatch(prev, i, 'exact_size', 99);
      }
    } else {
      sizeMap.set(key, i);
    }
  }

  // 3. Mismo nombre normalizado (ej. IMG_2041.jpg y IMG_2041 (1).jpg)
  const nameMap = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const base = normalizeBaseFileName(items[i].fileName);
    // Ignorar nombres demasiado genéricos cortos (ej. "image", "photo", "1")
    if (!base || base.length < 5 || /^(image|photo|foto|video|img|dsc)$/.test(base)) continue;
    const key = `${items[i].mediaType}:${base}`;
    const prev = nameMap.get(key);
    if (prev !== undefined) {
      registerMatch(prev, i, 'same_name', 95);
    } else {
      nameMap.set(key, i);
    }
  }

  // 4. Similitud visual (dHash 64-bit + firma de color 4x4) para fotos
  const { maxHamming, maxColorDiff } = SENSITIVITY_CONFIG[sensitivity];
  const signedIndices: number[] = [];
  for (let i = 0; i < n; i++) {
    if (items[i].mediaType === 'image' && visualSignatures[items[i].driveFileId]) {
      signedIndices.push(i);
    }
  }

  for (let a = 0; a < signedIndices.length; a++) {
    const idxA = signedIndices[a];
    const sigA = visualSignatures[items[idxA].driveFileId];
    for (let b = a + 1; b < signedIndices.length; b++) {
      const idxB = signedIndices[b];
      const sigB = visualSignatures[items[idxB].driveFileId];

      const hDist = hammingDistance64(sigA.dHash, sigB.dHash);
      if (hDist > maxHamming) continue;

      const cDiff = averageColorDiff(sigA.colorVector, sigB.colorVector);
      if (cDiff > maxColorDiff) continue;

      const similarity = Math.max(70, Math.min(99, Math.round((1 - hDist / 64) * 100)));
      registerMatch(idxA, idxB, 'visual_match', similarity);
    }
  }

  // Construir grupos finales con >= 2 elementos
  const clusters = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    const list = clusters.get(root);
    if (list) list.push(i);
    else clusters.set(root, [i]);
  }

  const groups: DuplicateGroup[] = [];

  clusters.forEach((indices) => {
    if (indices.length < 2) return;

    let topReason: DuplicateReason = 'visual_match';
    let topSimilarity = 0;

    for (let a = 0; a < indices.length; a++) {
      for (let b = a + 1; b < indices.length; b++) {
        const key =
          indices[a] < indices[b]
            ? `${indices[a]}:${indices[b]}`
            : `${indices[b]}:${indices[a]}`;
        const meta = pairReasons.get(key);
        if (meta && meta.similarity >= topSimilarity) {
          topSimilarity = meta.similarity;
          topReason = meta.reason;
        }
      }
    }

    const groupItems = indices.map((idx) => items[idx]);
    const { best, reason: recommendedReason, sorted } = pickBestMediaItem(groupItems);

    const reclaimableBytes = sorted
      .slice(1)
      .reduce((sum, item) => sum + Number(item.size || 0), 0);

    const reasonLabel =
      topReason === 'exact_md5'
        ? 'Archivo 100% idéntico'
        : topReason === 'exact_size'
        ? 'Duplicado exacto (mismo peso)'
        : topReason === 'same_name'
        ? 'Mismo nombre de archivo'
        : `Fotos muy similares (${topSimilarity}%)`;

    groups.push({
      groupId: sorted.map((i) => i.driveFileId).sort().join('__'),
      reason: topReason,
      reasonLabel,
      similarityPercent: topSimilarity || 95,
      items: sorted,
      recommendedId: best.driveFileId,
      recommendedReason,
      reclaimableBytes,
    });
  });

  // Ordenar mostrando primero los grupos más seguros y que liberan más espacio
  groups.sort((a, b) => {
    if (b.similarityPercent !== a.similarityPercent) {
      return b.similarityPercent - a.similarityPercent;
    }
    return b.reclaimableBytes - a.reclaimableBytes;
  });

  return groups;
}
