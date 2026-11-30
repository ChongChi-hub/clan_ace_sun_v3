export interface CompressBillImageOptions {
  maxWidth?: number;
  quality?: number;
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      if (!img.naturalWidth || !img.naturalHeight) {
        reject(new Error('Không thể đọc kích thước ảnh hoá đơn.'));
        return;
      }
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Không thể đọc dữ liệu ảnh hoá đơn.'));
    };

    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Compresses and proportionally downscales a bill image on the client before uploading to Storage.
 * Exports WebP (`image/webp`) by default and falls back to JPEG (`image/jpeg`) if WebP encoding returns null.
 */
export async function compressBillImage(
  file: File,
  options: CompressBillImageOptions = {}
): Promise<Blob> {
  if (!file || !file.type || !file.type.startsWith('image/')) {
    throw new Error('Chỉ hỗ trợ tệp hình ảnh (PNG, JPG, WEBP...).');
  }

  const maxWidth = options.maxWidth ?? 1280;
  const quality = options.quality ?? 0.8;

  const img = await loadImageFromFile(file);
  const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
  const targetWidth = Math.max(1, Math.round(img.naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xử lý ảnh Canvas.');
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
  if (webpBlob && webpBlob.type === 'image/webp') {
    return webpBlob;
  }

  const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
  if (jpegBlob && jpegBlob.type === 'image/jpeg') {
    return jpegBlob;
  }

  const fallbackBlob = jpegBlob ?? webpBlob;
  if (fallbackBlob) {
    return fallbackBlob;
  }

  throw new Error('Không thể nén ảnh hoá đơn.');
}
