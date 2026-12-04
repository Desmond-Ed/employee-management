import api from "../services/api";

function parseFilename(contentDisposition, fallback) {
  if (!contentDisposition) return fallback;
  const match = /filename\*?=(?:UTF-8''|")?([^";\r\n]+)"?/i.exec(contentDisposition);
  return match?.[1]?.trim() || fallback;
}

export async function downloadBlob(url, fallbackFilename) {
  const response = await api.get(url, { responseType: "blob" });
  const disposition = response.headers?.["content-disposition"];
  const filename = parseFilename(disposition, fallbackFilename);
  const blobUrl = window.URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
}
