import crypto from "node:crypto";

export function createStorageService({ bucket }) {
  async function uploadImage(buffer, contentType, itemId) {
    if (!bucket) throw new TypeError("Cloud Storage bucket is required.");
    if (!Buffer.isBuffer(buffer)) throw new TypeError("Image buffer is required.");
    const extension = contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
    const path = `items/${itemId}/${crypto.randomUUID()}.${extension}`;
    await bucket.file(path).save(buffer, { contentType, resumable: false, metadata: { contentType } });
    return path;
  }
  async function readImageStream(path) {
    return bucket.file(path).createReadStream();
  }
  async function readImageBuffer(path) {
    if (!bucket) throw new TypeError("Cloud Storage bucket is required.");
    const [buffer] = await bucket.file(path).download();
    return buffer;
  }
  return { uploadImage, readImageStream, readImageBuffer };
}
