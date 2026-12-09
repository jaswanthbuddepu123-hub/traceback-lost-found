import test from "node:test";
import assert from "node:assert/strict";
import { logger } from "../src/services/logger.js";

test("logger emits Cloud Logging JSON without recording secret values or error messages", () => {
  const infoLines = [];
  const errorLines = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (line) => infoLines.push(line);
  console.error = (line) => errorLines.push(line);

  try {
    logger.info("TraceBack listening", {
      port: 8080,
      environment: "production",
      apiKey: "sensitive-value"
    });
    logger.error("Unhandled API request error", Object.assign(
      new Error("sensitive-value"),
      { code: "INTERNAL_FAILURE", statusCode: 500 }
    ));
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }

  const info = JSON.parse(infoLines[0]);
  const error = JSON.parse(errorLines[0]);
  assert.equal(info.severity, "INFO");
  assert.equal(info.port, 8080);
  assert.equal(info.environment, "production");
  assert.equal("apiKey" in info, false);
  assert.equal(error.severity, "ERROR");
  assert.equal(error.errorCode, "INTERNAL_FAILURE");
  assert.equal(error.httpStatus, 500);
  assert.doesNotMatch(JSON.stringify([info, error]), /sensitive-value/);
});
