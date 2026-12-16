const GOOGLE_DRIVE_HOSTS = new Set(["drive.google.com"]);
const GOOGLE_DRIVE_FILE_ID = /^[A-Za-z0-9_-]+$/;

export function getGoogleDriveFileId(value) {
  if (typeof value !== "string" || !value.trim()) return null;

  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || !GOOGLE_DRIVE_HOSTS.has(url.hostname)) return null;

    const pathMatch = url.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]+)(?:\/|$)/);
    const fileId = pathMatch?.[1] || url.searchParams.get("id");
    return fileId && GOOGLE_DRIVE_FILE_ID.test(fileId) ? fileId : null;
  } catch {
    return null;
  }
}

export function normalizeGoogleDriveUrl(value) {
  const fileId = getGoogleDriveFileId(value);
  return fileId ? `https://drive.google.com/file/d/${fileId}/view` : null;
}
