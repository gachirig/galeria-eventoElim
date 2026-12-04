/**
 * Detección inteligente del modelo real del teléfono/equipo combinando 3 fuentes:
 * 1. User-Agent Client Hints (HTTPS en Chrome/Edge/Brave Android -> modelo real).
 * 2. User-Agent clásico (Firefox, Samsung Internet, WebViews de WhatsApp/Instagram).
 * 3. Metadatos EXIF (Make + Model) leídos localmente de los primeros 128 KB
 *    de la foto seleccionada (funciona incluso en iPhone Safari y Android sin HTTPS).
 */

interface NavigatorUAData {
  mobile?: boolean;
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<{
    model?: string;
    platform?: string;
  }>;
}

/**
 * Mapa de códigos técnicos frecuentes a nombres comerciales legibles.
 * Si un código no está aquí, se muestra igualmente limpio con su marca (ej. "Samsung SM-A556E").
 */
const KNOWN_MODEL_ALIASES: Record<string, string> = {
  // Xiaomi / POCO / Redmi populares
  M2007J20CG: 'Xiaomi POCO X3 NFC',
  M2007J20CT: 'Xiaomi POCO X3 NFC',
  M2102J20SG: 'Xiaomi POCO X3 Pro',
  '2201116PG': 'Xiaomi POCO X4 Pro 5G',
  '22111317PG': 'Xiaomi POCO X5 5G',
  '22101320G': 'Xiaomi POCO X5 Pro 5G',
  '23122PCD1G': 'Xiaomi POCO X6 5G',
  '2311DRK48G': 'Xiaomi POCO X6 Pro',
  '22021211RG': 'Xiaomi POCO F4',
  '23049PCD8G': 'Xiaomi POCO F5',
  '24069PC21G': 'Xiaomi POCO F6',
  '23129RAA4G': 'Xiaomi Redmi Note 13',
  '2312DRA50G': 'Xiaomi Redmi Note 13 Pro',
  '23021RAAEG': 'Xiaomi Redmi Note 12',
  '2201117TG': 'Xiaomi Redmi Note 11',
  // Samsung Galaxy S / A populares
  'SM-S938B': 'Samsung Galaxy S25 Ultra',
  'SM-S936B': 'Samsung Galaxy S25+',
  'SM-S931B': 'Samsung Galaxy S25',
  'SM-S928B': 'Samsung Galaxy S24 Ultra',
  'SM-S928U': 'Samsung Galaxy S24 Ultra',
  'SM-S926B': 'Samsung Galaxy S24+',
  'SM-S921B': 'Samsung Galaxy S24',
  'SM-S918B': 'Samsung Galaxy S23 Ultra',
  'SM-S918U': 'Samsung Galaxy S23 Ultra',
  'SM-S916B': 'Samsung Galaxy S23+',
  'SM-S911B': 'Samsung Galaxy S23',
  'SM-S908B': 'Samsung Galaxy S22 Ultra',
  'SM-S901B': 'Samsung Galaxy S22',
  'SM-G998B': 'Samsung Galaxy S21 Ultra',
  'SM-G991B': 'Samsung Galaxy S21',
  'SM-A556E': 'Samsung Galaxy A55',
  'SM-A556B': 'Samsung Galaxy A55',
  'SM-A546E': 'Samsung Galaxy A54',
  'SM-A546B': 'Samsung Galaxy A54',
  'SM-A536E': 'Samsung Galaxy A53',
  'SM-A536B': 'Samsung Galaxy A53',
  'SM-A356E': 'Samsung Galaxy A35',
  'SM-A346E': 'Samsung Galaxy A34',
  'SM-A256E': 'Samsung Galaxy A25',
  'SM-A155M': 'Samsung Galaxy A15',
  'SM-A145M': 'Samsung Galaxy A14',
};

const GENERIC_LABELS = new Set([
  '',
  'Teléfono Android',
  'Dispositivo móvil',
  'iPhone',
  'iPad',
  'Mac',
  'PC Windows',
  'PC Linux',
]);

export function isGenericDeviceName(label: string): boolean {
  return GENERIC_LABELS.has(label.trim());
}

export function formatDeviceModel(rawModel: string, rawMake = ''): string {
  const model = rawModel.replace(/\0/g, '').replace(/\s+/g, ' ').trim();
  const make = rawMake.replace(/\0/g, '').replace(/\s+/g, ' ').trim();

  if (!model || model.toUpperCase() === 'K' || model.toLowerCase() === 'android') {
    return '';
  }

  const upperModel = model.toUpperCase();
  if (KNOWN_MODEL_ALIASES[upperModel]) {
    return KNOWN_MODEL_ALIASES[upperModel];
  }

  // Coincidencia por prefijo Samsung (ej. SM-S918E -> SM-S918B)
  if (/^SM-[A-Z0-9]{4,5}/i.test(upperModel)) {
    const prefix = upperModel.slice(0, 7);
    const matchedKey = Object.keys(KNOWN_MODEL_ALIASES).find((k) => k.startsWith(prefix));
    if (matchedKey) return KNOWN_MODEL_ALIASES[matchedKey];
    return `Samsung ${upperModel}`;
  }

  // Apple: evitar "Apple iPhone 16" y dejar directo "iPhone 16"
  if (/^iPhone|^iPad/i.test(model)) {
    return model;
  }

  if (/^Pixel\b/i.test(model)) {
    return `Google ${model}`;
  }

  if (make) {
    const normalizedMake =
      make.toLowerCase() === 'samsung'
        ? 'Samsung'
        : make.toLowerCase() === 'xiaomi'
        ? 'Xiaomi'
        : make.toLowerCase() === 'motorola'
        ? 'Motorola'
        : make.toLowerCase() === 'huawei'
        ? 'Huawei'
        : make.toLowerCase() === 'honor'
        ? 'Honor'
        : make.toLowerCase() === 'oppo'
        ? 'OPPO'
        : make.toLowerCase() === 'realme'
        ? 'Realme'
        : make.toLowerCase() === 'oneplus'
        ? 'OnePlus'
        : make.toLowerCase() === 'google'
        ? 'Google'
        : make;

    // No duplicar marca si el modelo ya empieza por la marca (ej. "Xiaomi Redmi..." o "motorola edge...")
    if (model.toLowerCase().startsWith(normalizedMake.toLowerCase())) {
      return model;
    }
    return `${normalizedMake} ${model}`;
  }

  return model;
}

export function getDefaultDeviceNameSync(): string {
  if (typeof navigator === 'undefined') return '';
  const ua = navigator.userAgent || '';

  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) return 'iPad';

  if (/Android/i.test(ua)) {
    // 1. Formato estándar "...; <Modelo> Build/..."
    const buildMatch = ua.match(/Android[^;]*;\s*([^;)]+?)\s+Build\//i);
    if (buildMatch && buildMatch[1]) {
      const formatted = formatDeviceModel(buildMatch[1]);
      if (formatted) return formatted;
    }

    // 2. Formato sin Build/ (ej. Samsung Internet o WebViews)
    const tokenMatch = ua.match(
      /;\s*((?:SM-[A-Z0-9]+|Pixel\s+[0-9a-zA-Z ]+|Redmi\s+[^;)]+|POCO\s+[^;)]+|moto\s+[^;)]+|CPH\d+|RMX\d+|M\d{4}[A-Z0-9]+|2[1-9]\d{2}[A-Z0-9]+))\s*[;)]/i
    );
    if (tokenMatch && tokenMatch[1]) {
      const formatted = formatDeviceModel(tokenMatch[1]);
      if (formatted) return formatted;
    }

    return 'Teléfono Android';
  }

  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'PC Windows';
  if (/Linux/i.test(ua)) return 'PC Linux';

  return 'Dispositivo móvil';
}

export async function detectDeviceName(): Promise<string> {
  const fallback = getDefaultDeviceNameSync();
  if (typeof navigator === 'undefined') return fallback;

  const uaData = (navigator as Navigator & { userAgentData?: NavigatorUAData }).userAgentData;
  if (uaData?.getHighEntropyValues) {
    try {
      const hints = await uaData.getHighEntropyValues(['model', 'platform']);
      if (hints.model) {
        const formatted = formatDeviceModel(hints.model);
        if (formatted) return formatted;
      }
      if (hints.platform && isGenericDeviceName(fallback)) {
        if (/android/i.test(hints.platform)) return 'Teléfono Android';
        if (/ios/i.test(hints.platform)) return 'iPhone';
        if (/macos/i.test(hints.platform)) return 'Mac';
        if (/windows/i.test(hints.platform)) return 'PC Windows';
      }
    } catch {
      // Continuar con fallback
    }
  }

  return fallback;
}

/* ============================================================================
 * LECTOR EXIF ULTRA-LIGERO (Make 0x010F + Model 0x0110)
 * Lee solo los primeros 128 KB de una foto JPEG local (< 2 ms) para obtener
 * el modelo exacto del celular (ej. "iPhone 16 Pro", "Xiaomi POCO X3 NFC",
 * "Samsung Galaxy S23") incluso en Safari iOS o Android sin HTTPS.
 * ============================================================================ */

function readAscii(view: DataView, offset: number, length: number): string {
  if (offset < 0 || length <= 0 || offset + length > view.byteLength) return '';
  let out = '';
  const limit = Math.min(length, 128);
  for (let i = 0; i < limit; i++) {
    const code = view.getUint8(offset + i);
    if (code === 0) break;
    if (code >= 32 && code <= 126) {
      out += String.fromCharCode(code);
    }
  }
  return out.trim();
}

function parseExifMakeAndModel(buffer: ArrayBuffer): { make: string; model: string } | null {
  const view = new DataView(buffer);
  if (view.byteLength < 12) return null;

  // Verificar cabecera JPEG (0xFFD8)
  if (view.getUint16(0, false) !== 0xffd8) return null;

  let offset = 2;
  while (offset + 4 < view.byteLength) {
    if (view.getUint8(offset) !== 0xff) break;
    const marker = view.getUint8(offset + 1);
    offset += 2;

    // Marcadores sin longitud o inicio de datos de imagen (SOS)
    if (marker === 0xda || marker === 0xd9) break;
    if (marker >= 0xd0 && marker <= 0xd7) continue;

    if (offset + 2 > view.byteLength) break;
    const segmentLength = view.getUint16(offset, false);
    if (segmentLength < 2 || offset + segmentLength > view.byteLength) break;

    // Segmento APP1 (0xE1) con firma "Exif\0\0"
    if (marker === 0xe1 && segmentLength >= 14) {
      const exifHeader = readAscii(view, offset + 2, 4);
      if (exifHeader === 'Exif') {
        const tiffStart = offset + 8;
        if (tiffStart + 8 > view.byteLength) return null;

        const byteOrder = view.getUint16(tiffStart, false);
        const littleEndian = byteOrder === 0x4949; // "II"
        if (!littleEndian && byteOrder !== 0x4d4d) return null; // "MM"

        if (view.getUint16(tiffStart + 2, littleEndian) !== 0x002a) return null;
        const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
        const ifdStart = tiffStart + firstIfdOffset;
        if (ifdStart + 2 > view.byteLength) return null;

        const entriesCount = view.getUint16(ifdStart, littleEndian);
        let make = '';
        let model = '';

        for (let i = 0; i < entriesCount; i++) {
          const entryOffset = ifdStart + 2 + i * 12;
          if (entryOffset + 12 > view.byteLength) break;

          const tag = view.getUint16(entryOffset, littleEndian);
          if (tag !== 0x010f && tag !== 0x0110) continue;

          const type = view.getUint16(entryOffset + 2, littleEndian);
          const count = view.getUint32(entryOffset + 4, littleEndian);
          if (type !== 2 || count === 0) continue; // Tipo 2 = ASCII

          const valueOffset =
            count <= 4
              ? entryOffset + 8
              : tiffStart + view.getUint32(entryOffset + 8, littleEndian);

          const text = readAscii(view, valueOffset, count);
          if (tag === 0x010f) make = text;
          if (tag === 0x0110) model = text;
          if (make && model) break;
        }

        if (make || model) {
          return { make, model };
        }
        return null;
      }
    }

    offset += segmentLength;
  }

  return null;
}

export async function extractDeviceModelFromFiles(files: FileList | File[]): Promise<string | null> {
  const list = Array.from(files);
  // Revisar hasta las primeras 3 fotos JPEG seleccionadas (lectura local < 2 ms)
  const candidates = list
    .filter((file) => {
      const lowerName = file.name.toLowerCase();
      return (
        file.type === 'image/jpeg' ||
        file.type === 'image/jpg' ||
        lowerName.endsWith('.jpg') ||
        lowerName.endsWith('.jpeg')
      );
    })
    .slice(0, 3);

  for (const file of candidates) {
    try {
      const slice = file.slice(0, 131072);
      const buffer = await slice.arrayBuffer();
      const parsed = parseExifMakeAndModel(buffer);
      if (parsed && parsed.model) {
        const formatted = formatDeviceModel(parsed.model, parsed.make);
        if (formatted) return formatted;
      }
    } catch {
      // Ignorar errores de lectura y probar siguiente archivo
    }
  }

  return null;
}
