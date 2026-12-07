import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { recordingChildEnv } from "./workbench-local.mjs";
import { remoteCapabilities } from "./website-recording-service.mjs";

test("local recording environment excludes business credentials and startup injection", () => {
  const env = recordingChildEnv(
    {
      PATH: "/bin",
      HOME: "/private/home",
      AZURE_SPEECH_KEY: "secret",
      QINIU_SECRET_KEY: "secret",
      NODE_OPTIONS: "--import=secret",
      HTTP_PROXY: "secret",
      SCRIPT_LLM_API_KEY: "secret",
    },
    "/tmp/recording",
    "ephemeral",
    "/browsers",
  );
  assert.deepEqual(env, {
    PATH: "/bin",
    HOME: "/tmp/recording",
    TMPDIR: "/tmp/recording",
    WEBSITE_RECORDING_RUNNER_TOKEN: "ephemeral",
    PLAYWRIGHT_BROWSERS_PATH: "/browsers",
  });
});

test("local health requires explicit opt-in; container health still works", async (context) => {
  let isolation = "local-process-v1";
  const server = createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ enabled: true, isolation }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  context.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const env = {
    WEBSITE_RECORDING_RUNNER_URL: `http://127.0.0.1:${server.address().port}`,
    WEBSITE_RECORDING_RUNNER_TOKEN: "test-token",
  };
  assert.equal((await remoteCapabilities(env)).enabled, false);
  assert.equal(
    (await remoteCapabilities({ ...env, WEBSITE_RECORDING_LOCAL: "1" }))
      .enabled,
    true,
  );
  isolation = "container-v1";
  assert.equal((await remoteCapabilities(env)).enabled, true);
});
