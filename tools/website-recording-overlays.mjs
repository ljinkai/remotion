import { fault } from "./website-recording-store.mjs";

// Inspect visible modal surfaces, never remove page content or submit forms.
export const inspectRecordingOverlay = () => {
  const visible = (node) => {
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      Number(style.opacity) !== 0
    );
  };
  const surfaces = [
    ...document.querySelectorAll(
      '[role="dialog"], [aria-modal="true"], dialog[open], body *',
    ),
  ].filter((node) => {
    if (!visible(node)) return false;
    if (node.matches('[role="dialog"], [aria-modal="true"], dialog[open]'))
      return true;
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return (
      style.position === "fixed" &&
      Number(style.zIndex) >= 10 &&
      rect.width * rect.height > innerWidth * innerHeight * 0.25 &&
      rect.left <= innerWidth / 2 &&
      rect.right >= innerWidth / 2 &&
      rect.top <= innerHeight / 2 &&
      rect.bottom >= innerHeight / 2
    );
  });
  // Nested wrappers belong to one overlay; inspect the outermost visible one.
  const surface = surfaces
    .filter(
      (node) =>
        !surfaces.some((other) => other !== node && other.contains(node)),
    )
    .sort(
      (a, b) =>
        (Number(getComputedStyle(b).zIndex) || 0) -
        (Number(getComputedStyle(a).zIndex) || 0),
    )[0];
  if (!surface) return { blocked: false };
  const text = surface.innerText || "";
  if (
    surface.querySelector(
      'input[type="password"], input[autocomplete="one-time-code"], iframe[src*="captcha"], [class*="captcha"], [id*="captcha"]',
    ) ||
    /verify you are human|checking your browser|sign in|log in|登录|请完成验证|人机验证/.test(
      text.toLowerCase(),
    )
  )
    return { blocked: true, protected: true };
  const controls = [
    ...surface.querySelectorAll(
      'button, [role="button"], input[type="button"]',
    ),
  ].filter(visible);
  const close = controls.find((button) => {
    if (button.disabled || button.getAttribute("aria-disabled") === "true")
      return false;
    const labels = [
      button.getAttribute("aria-label"),
      button.getAttribute("title"),
      button.innerText || button.value,
    ]
      .filter(Boolean)
      .map((text) => text.trim());
    return (
      labels.some((label) =>
        /^(?:close(?: (?:dialog|modal|popup|promotion|offer))?|dismiss|no thanks|not now|maybe later|关闭(?:弹窗|窗口|活动)?|暂不|暂时不要|稍后再说|不了谢谢|[×✕✖x])$/i.test(
          label,
        ),
      ) ||
      (!labels.length &&
        button.querySelector(
          'svg.lucide-x, svg[data-lucide="x"], [data-icon="close"], [data-testid="CloseIcon"]',
        ))
    );
  });
  if (!close) return { blocked: true };
  const rect = close.getBoundingClientRect();
  const x = rect.left + rect.width / 2,
    y = rect.top + rect.height / 2;
  const top = document.elementFromPoint(x, y);
  return {
    blocked: true,
    close: top && (close === top || close.contains(top)) ? { x, y } : null,
  };
};

export async function dismissRecordingOverlays(
  page,
  { signal, deadline = Date.now() + 5000 } = {},
) {
  // Allow common delayed promotional overlays to appear before checking.
  await page.waitForTimeout(1200);
  for (let attempt = 0; attempt < 5; attempt++) {
    signal?.throwIfAborted();
    const overlay = await page.evaluate(inspectRecordingOverlay);
    if (!overlay.blocked) return;
    if (overlay.protected)
      throw fault("LOGIN_OR_CHALLENGE", "网站需要登录或验证，请使用原截图");
    if (Date.now() >= deadline) break;
    if (overlay.close) await page.mouse.click(overlay.close.x, overlay.close.y);
    else if (attempt === 0) await page.keyboard.press("Escape");
    else break;
    await page.waitForTimeout(350);
  }
  const remaining = await page.evaluate(inspectRecordingOverlay);
  if (remaining.blocked)
    throw fault(
      "OVERLAY_BLOCKED",
      "活动弹窗未能关闭，遮挡页面，请使用原截图或更换网址后重录",
    );
}

export async function assertRecordingUnobstructed(page) {
  const overlay = await page.evaluate(inspectRecordingOverlay);
  if (overlay.blocked)
    throw fault("OVERLAY_BLOCKED", "录制时出现遮挡弹窗，请重录或使用原截图");
}
