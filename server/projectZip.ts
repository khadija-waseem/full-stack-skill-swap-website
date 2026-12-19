import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

const EXCLUDED_DIRS = new Set(['node_modules', 'dist', '.git', 'data', '.cache', '.tmp']);
const EXCLUDED_FILES = new Set(['server.js', '.env', '.env.local', '.env.production', '.env.development']);

function addDirRecursive(zipFolder: JSZip, fsDir: string, rootDir: string): void {
  const entries = fs.readdirSync(fsDir, { withFileTypes: true });
  for (const entry of entries) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    if (fsDir === rootDir && EXCLUDED_FILES.has(entry.name)) continue;
    if (entry.name.startsWith('.env.') && entry.name !== '.env.example') continue;
    if (entry.name.endsWith('.db') || entry.name.endsWith('.db-wal') || entry.name.endsWith('.db-shm')) {
      continue;
    }
    const fullPath = path.join(fsDir, entry.name);
    if (entry.isDirectory()) {
      const sub = zipFolder.folder(entry.name);
      if (sub) addDirRecursive(sub, fullPath, rootDir);
    } else if (entry.isFile()) {
      zipFolder.file(entry.name, fs.readFileSync(fullPath));
    }
  }
}

export async function generateFullStackProjectZip(): Promise<Buffer> {
  const rootDir = path.resolve(process.cwd());
  const zip = new JSZip();
  const folder = zip.folder('skillswap-fullstack');
  if (!folder) {
    throw new Error('Unable to create ZIP archive folder.');
  }

  addDirRecursive(folder, rootDir, rootDir);

  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    platform: 'DOS',
  });
}
