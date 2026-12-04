export const workspaceFileBucket = 'cbc-workspace-files';
export const workspaceFileLimit = 4 * 1024 * 1024;

const formats = [
  { extension: /\.pdf$/i, mime: 'application/pdf', signature: [37, 80, 68, 70, 45] },
  { extension: /\.png$/i, mime: 'image/png', signature: [137, 80, 78, 71, 13, 10, 26, 10] },
  { extension: /\.jpe?g$/i, mime: 'image/jpeg', signature: [255, 216, 255] },
];

export function workspaceFileType(name: string, bytes: Uint8Array) {
  return formats.find(format => format.extension.test(name) && format.signature.every((byte, index) => bytes[index] === byte))?.mime;
}

export function canUploadWorkspaceFile(role: string) {
  return ['admin', 'staff', 'finance'].includes(role);
}

export function workspaceFileName(original: string) {
  return Array.from(original.normalize('NFC').replace(/[\x00-\x1f\x7f/\\]/g, '').trim()).slice(0, 180).join('');
}
