import { test } from "node:test";
import assert from "node:assert/strict";
import { appOrigin } from "../src/lib/app-url";

test("production links follow the current Vercel domain after a move", () => {
  assert.equal(appOrigin({
    VERCEL_ENV: "production",
    VERCEL_PROJECT_PRODUCTION_URL: "getoutpost.vercel.app",
    APP_URL: "https://stale.example",
  }), "https://getoutpost.vercel.app");
});

test("preview and standalone links use their own configuration", () => {
  assert.equal(appOrigin({
    VERCEL_ENV: "preview",
    VERCEL_PROJECT_PRODUCTION_URL: "getoutpost.vercel.app",
    APP_URL: "https://preview.example/",
  }), "https://preview.example");
  assert.equal(appOrigin({ APP_URL: "https://example.org/" }), "https://example.org");
  assert.equal(appOrigin({}), "");
});
