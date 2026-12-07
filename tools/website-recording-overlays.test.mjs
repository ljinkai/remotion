import test from "node:test";
import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import {
  dismissRecordingOverlays,
  inspectRecordingOverlay,
  assertRecordingUnobstructed,
} from "./website-recording-overlays.mjs";

// Real browser fixture: no network navigation or personal browser profile.
test("recording dismisses promotions but refuses login, unknown and late obstructions", async (t) => {
  let chromium,
    options = {};
  try {
    ({ chromium } = await import("playwright"));
    try {
      await stat(chromium.executablePath());
    } catch {
      await stat(
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      );
      options = { channel: "chrome" };
    }
  } catch {
    t.skip("Install Chromium or Chrome to run overlay browser fixtures");
    return;
  }
  const browser = await chromium.launch({ ...options, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const fixture = (body) =>
    `<style>#overlay{position:fixed;inset:0;background:#000a;z-index:100;display:grid;place-items:center}.modal{background:white;padding:30px}</style><main>Product website content</main>${body}`;
  await page.setContent(
    fixture(
      '<div id="overlay" role="dialog"><div class="modal">Black Friday <button aria-label="Close" onclick="document.getElementById(\'overlay\').remove()">×</button></div></div>',
    ),
  );
  await dismissRecordingOverlays(page);
  assert.equal((await page.evaluate(inspectRecordingOverlay)).blocked, false);
  assert.equal(
    await page.locator("main").innerText(),
    "Product website content",
  );
  await page.setContent(
    fixture(
      '<div id="overlay"><div class="modal">Special offer <button onclick="document.getElementById(\'overlay\').remove()"><svg class="lucide-x"></svg></button></div></div>',
    ),
  );
  // Give the icon button a visible hit target.
  await page.addStyleTag({ content: "button{width:32px;height:32px}" });
  await dismissRecordingOverlays(page);
  assert.equal((await page.evaluate(inspectRecordingOverlay)).blocked, false);
  await page.setContent(
    fixture(
      '<div id="overlay" role="dialog">Log in <input type="password"><button onclick="document.getElementById(\'overlay\').remove()">Close</button></div>',
    ),
  );
  await assert.rejects(dismissRecordingOverlays(page), {
    code: "LOGIN_OR_CHALLENGE",
  });
  assert.equal(await page.locator("#overlay").count(), 1);
  await page.setContent(
    fixture(
      '<div id="overlay" role="dialog"><button onclick="window.purchased=true">Buy now</button></div>',
    ),
  );
  await assert.rejects(dismissRecordingOverlays(page), {
    code: "OVERLAY_BLOCKED",
  });
  assert.equal(await page.evaluate(() => window.purchased), undefined);
  await assert.rejects(assertRecordingUnobstructed(page), {
    code: "OVERLAY_BLOCKED",
  });
  await page.setContent(
    fixture(
      '<script>setTimeout(()=>{const d=document.createElement("div");d.id="overlay";d.setAttribute("role","dialog");d.innerHTML="<button onclick=\\"this.parentElement.remove()\\">Not now</button>";document.body.appendChild(d)},300)</script>',
    ),
  );
  await dismissRecordingOverlays(page);
  assert.equal((await page.evaluate(inspectRecordingOverlay)).blocked, false);
});
