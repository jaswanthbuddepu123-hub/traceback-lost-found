import multer from "multer";

export function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "image/png";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, true)
});

export const itemUpload = upload.single("image");

export function validateImageMagic(req, res, next) {
  if (!req.file) return next();
  const detected = detectImageType(req.file.buffer);
  if (!detected) {
    return res.status(400).json({
      ok: false,
      error: { code: "INVALID_IMAGE_TYPE", message: "Upload a JPEG, PNG, or WebP image under 5 MB." }
    });
  }
  req.file.detectedContentType = detected;
  req.file.contentType = detected;
  next();
}
    