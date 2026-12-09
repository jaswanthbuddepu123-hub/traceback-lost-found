const SAFE_FIELDS = new Set(["port", "environment", "signal", "setting"]);

function logRecord(severity, message, fields = {}) {
  const record = {
    severity,
    message,
    timestamp: new Date().toISOString()
  };
  for (const [key, value] of Object.entries(fields)) {
    if (SAFE_FIELDS.has(key) && ["string", "number", "boolean"].includes(typeof value)) {
      record[key] = value;
    }
  }
  return JSON.stringify(record);
}

export const logger = Object.freeze({
  info(message, fields) {
    console.log(logRecord("INFO", message, fields));
  },
  warn(message, fields) {
    console.warn(logRecord("WARNING", message, fields));
  },
  error(message, error) {
    const record = {
      severity: "ERROR",
      message,
      timestamp: new Date().toISOString()
    };
    if (typeof error?.code === "string" && /^[A-Z0-9_]{1,80}$/.test(error.code)) {
      record.errorCode = error.code;
    }
    if (Number.isInteger(error?.statusCode)) record.httpStatus = error.statusCode;
    console.error(JSON.stringify(record));
  }
});
