import JSZip from 'jszip';

const ROOT_RAW_FILES = import.meta.glob(
  [
    '/package.json',
    '/index.html',
    '/tsconfig.json',
    '/vite.config.ts',
    '/vercel.json',
    '/netlify.toml',
    '/metadata.json',
    '/server.ts',
    '/.env.example',
    '/SETUP_GUIDE.md',
    '/README.md',
    '/TESTING_REPORT.md',
  ],
  { query: '?raw', import: 'default', eager: true }
) as Record<string, string>;

const SERVER_RAW_FILES = import.meta.glob('/server/**/*', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const SRC_RAW_FILES = import.meta.glob('/src/**/*', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const PUBLIC_ASSET_PATHS = [
  '/data/skillswap-data.json',
  '/404.html',
  '/assets/aistudio/hero_9a3f9840.jpg',
  '/assets/aistudio/mentorship_8123f007.jpg',
  '/assets/aistudio/resources_58c4d699.jpg',
];

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}

function isZipSignature(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 4) return false;
  const bytes = new Uint8Array(buffer);
  return bytes[0] === 0x50 && bytes[1] === 0x4b;
}

async function buildClientZipBlob(): Promise<Blob> {
  const zip = new JSZip();
  const root = zip.folder('skillswap-fullstack');
  if (!root) throw new Error('Unable to initialize ZIP folder.');

  Object.entries(ROOT_RAW_FILES).forEach(([path, content]) => {
    root.file(path.replace(/^\//, ''), content);
  });

  Object.entries(SERVER_RAW_FILES).forEach(([path, content]) => {
    root.file(path.replace(/^\//, ''), content);
  });

  Object.entries(SRC_RAW_FILES).forEach(([path, content]) => {
    root.file(path.replace(/^\//, ''), content);
  });

  await Promise.all(
    PUBLIC_ASSET_PATHS.map(async (assetPath) => {
      try {
        const res = await fetch(assetPath, { credentials: 'include' });
        if (!res.ok) return;
        const buf = await res.arrayBuffer();
        root.file(`public${assetPath}`, buf);
      } catch {
        // Ignore individual asset fetch failures during fallback build
      }
    })
  );

  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    platform: 'DOS',
  });
}

export async function downloadProjectZip(): Promise<{ sizeMb: string; source: 'server' | 'client' }> {
  const filename = 'skillswap-fullstack.zip';

  try {
    const res = await fetch('/api/download-project', { credentials: 'include' });
    if (res.ok) {
      const buffer = await res.arrayBuffer();
      if (isZipSignature(buffer)) {
        const blob = new Blob([buffer], { type: 'application/zip' });
        triggerBlobDownload(blob, filename);
        return { sizeMb: (blob.size / (1024 * 1024)).toFixed(2), source: 'server' };
      }
    }
  } catch {
    // Fall back to in-browser ZIP synthesis
  }

  const fallbackBlob = await buildClientZipBlob();
  triggerBlobDownload(fallbackBlob, filename);
  return { sizeMb: (fallbackBlob.size / (1024 * 1024)).toFixed(2), source: 'client' };
}
