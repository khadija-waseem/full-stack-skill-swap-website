export const MAX_RESOURCE_FILE_BYTES = 512_000; // 500 KB raw (~667 KB base64)
export const MAX_RESOURCE_BASE64_CHARS = 700_000;

export interface UploadedResourceFile {
  name: string;
  type: string;
  size: number;
  dataBase64: string;
}

const ACTIVE_MIME_TYPES = new Set([
  'text/html',
  'text/javascript',
  'application/javascript',
  'application/x-javascript',
  'application/xhtml+xml',
  'image/svg+xml',
  'text/xml',
  'application/xml',
]);

export function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .replace(/[\\/\0<>:"|?*]/g, '_')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim();
  if (!cleaned) return 'document';
  return cleaned.slice(0, 180);
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function fileToUploadedPayload(file: File): Promise<UploadedResourceFile> {
  if (file.size <= 0) {
    return Promise.reject(new Error('Selected file is empty.'));
  }
  if (file.size > MAX_RESOURCE_FILE_BYTES) {
    return Promise.reject(
      new Error(
        `File is too large (${formatFileSize(file.size)}). Max direct upload size is 500 KB — for larger files, upload to Google Drive or OneDrive and paste the link below.`
      )
    );
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      if (!base64 || base64.length > MAX_RESOURCE_BASE64_CHARS) {
        reject(
          new Error(
            'File encoding exceeded the 500 KB direct upload limit. Please share a Drive/OneDrive link instead.'
          )
        );
        return;
      }
      resolve({
        name: sanitizeFileName(file.name),
        type: (file.type || 'application/octet-stream').slice(0, 120),
        size: file.size,
        dataBase64: base64,
      });
    };
    reader.readAsDataURL(file);
  });
}

export function triggerBase64Download(
  base64: string,
  fileName: string,
  mimeType: string
): void {
  const binaryStr = window.atob(base64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i += 1) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  const normalizedMime = (mimeType || '').toLowerCase().split(';')[0].trim();
  const safeMime =
    !normalizedMime || ACTIVE_MIME_TYPES.has(normalizedMime)
      ? 'application/octet-stream'
      : normalizedMime;
  const blob = new Blob([bytes], { type: safeMime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = sanitizeFileName(fileName);
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
