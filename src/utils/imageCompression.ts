const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export const CONTENT_BLOCK_IMAGE_MAX_RAW_BYTES = 10 * 1024 * 1024;
export const CONTENT_BLOCK_IMAGE_MAX_DATA_URL_LENGTH = 550_000;

export function isValidContentBlockImageUrl(raw: string): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed.length <= 2000 && !/[\u0000-\u001F\s]/.test(trimmed);
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= CONTENT_BLOCK_IMAGE_MAX_DATA_URL_LENGTH;
  }
  return false;
}

export async function compressImageFileToDataUrl(file: File): Promise<string> {
  if (!file || !file.type) {
    throw new Error('File gambar tidak valid.');
  }
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type.toLowerCase())) {
    throw new Error('Format gambar harus PNG, JPG, WebP, atau GIF.');
  }
  if (file.size > CONTENT_BLOCK_IMAGE_MAX_RAW_BYTES) {
    throw new Error('Ukuran file gambar maksimal 10 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  if (
    file.type.toLowerCase() === 'image/gif' &&
    rawDataUrl.length <= CONTENT_BLOCK_IMAGE_MAX_DATA_URL_LENGTH
  ) {
    return rawDataUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('File gambar tidak dapat dimuat.'));
    image.src = rawDataUrl;
  });

  const maxDim = 1200;
  let targetWidth = img.naturalWidth || img.width || 800;
  let targetHeight = img.naturalHeight || img.height || 600;

  if (targetWidth > maxDim || targetHeight > maxDim) {
    const ratio = Math.min(maxDim / targetWidth, maxDim / targetHeight);
    targetWidth = Math.max(1, Math.round(targetWidth * ratio));
    targetHeight = Math.max(1, Math.round(targetHeight * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar.');
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const tryEncode = (mime: string, quality: number) =>
    canvas.toDataURL(mime, quality);

  let encoded = tryEncode('image/webp', 0.82);
  if (!encoded.startsWith('data:image/webp')) {
    encoded = tryEncode('image/jpeg', 0.82);
  }

  if (encoded.length > CONTENT_BLOCK_IMAGE_MAX_DATA_URL_LENGTH) {
    encoded = tryEncode('image/jpeg', 0.65);
  }

  if (encoded.length > CONTENT_BLOCK_IMAGE_MAX_DATA_URL_LENGTH) {
    throw new Error('Gambar terlalu besar setelah kompresi. Gunakan gambar lebih kecil.');
  }

  return encoded;
}
