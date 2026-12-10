import { test, expect, type Page } from "@playwright/test";

// The chat widget with the API mocked (page.route): opening/closing, a normal exchange, error handling, English.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ros_cookie_consent", JSON.stringify({ necessary: true, analytics: false, marketing: false, savedAt: Date.now() })));
});

const launcher = (page: Page) => page.locator(".concierge-fab");
const panel = (page: Page) => page.getByRole("dialog", { name: /Assistente virtuale|Virtual assistant/ });
const mockChat = (page: Page, status: number, body: unknown, headers: Record<string, string> = {}) =>
  page.route("**/api/chat", route => route.fulfill({ status, contentType: "application/json", headers, body: JSON.stringify(body) }));

test("opens, shows the AI welcome, the human contact and the privacy link, closes with Esc and the button", async ({ page }) => {
  await page.goto("/");
  await expect(launcher(page)).toBeVisible();
  await launcher(page).click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toContainText("intelligenza artificiale");
  await expect(panel(page).getByRole("link", { name: /Chiama/ })).toHaveAttribute("href", /^tel:\+39/);
  await expect(panel(page).getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", /wa\.me/);
  await expect(panel(page).getByRole("link", { name: "Informativa privacy" })).toHaveAttribute("href", "/privacy.html");
  await expect(panel(page).getByRole("button", { name: "Quanto costa la sede legale?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(launcher(page)).toBeFocused();
  await launcher(page).click();
  await panel(page).getByRole("button", { name: "Chiudi la chat" }).first().click();
  await expect(panel(page)).toHaveCount(0);
});

test("the chat is the only floating button, at the bottom right, and WhatsApp lives in the Contact page", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".whatsapp-fab")).toHaveCount(0);
  const box = await launcher(page).boundingBox(); const view = page.viewportSize()!;
  expect(box!.x + box!.width).toBeGreaterThan(view.width - 40);
  expect(box!.y + box!.height).toBeGreaterThan(view.height - 40);
  await page.goto("/contatti.html");
  await expect(page.locator(".contact-aside").getByRole("link", { name: "Scrivici su WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/39/);
  await page.goto("/en/contact.html");
  await expect(page.locator(".contact-aside").getByRole("link", { name: "Message us on WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/39/);
});

test("sends a question, sends the right payload, shows the reply with a safe link and no raw HTML", async ({ page }) => {
  let payload: any = null;
  await page.route("**/api/chat", async route => { payload = route.request().postDataJSON(); await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, reply: "Vedi le **tariffe**: [Tariffe](/tariffe.html)\n- <img src=x onerror=window.__xss=1>\n- [Altro](https://evil.example/)" }) }); });
  await page.goto("/");
  await launcher(page).click();
  await panel(page).getByRole("button", { name: "Come si attiva la domiciliazione?" }).click();
  await expect(panel(page).locator(".concierge-msg-assistant").last()).toContainText("Vedi le tariffe");
  expect(payload).toMatchObject({ message: "Come si attiva la domiciliazione?", lang: "it", history: [], website: "" });
  await expect(panel(page).getByRole("link", { name: "Tariffe" })).toHaveAttribute("href", "/tariffe.html");
  await expect(panel(page).getByRole("link", { name: "Altro" })).toHaveCount(0);
  await expect(panel(page).locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  // Second turn carries the first exchange as history.
  await panel(page).getByRole("textbox").fill("E la posta?");
  await panel(page).getByRole("button", { name: "Invia" }).click();
  await expect(panel(page).locator(".concierge-msg-user")).toHaveCount(2);
  expect(payload.history).toHaveLength(2);
  expect(payload.history[0]).toMatchObject({ role: "user", content: "Come si attiva la domiciliazione?" });
});

test("429 shows a gentle message with the human contact and gives the question back", async ({ page }) => {
  await mockChat(page, 429, { ok: false, error: "rate-limited" }, { "Retry-After": "30" });
  await page.goto("/");
  await launcher(page).click();
  await panel(page).getByRole("textbox").fill("Ciao");
  await panel(page).getByRole("button", { name: "Invia" }).click();
  await expect(panel(page).getByRole("alert")).toContainText("molti messaggi");
  await expect(panel(page).getByRole("alert").getByRole("link", { name: /Chiama/ })).toBeVisible();
  await expect(panel(page).getByRole("textbox")).toHaveValue("Ciao");
  await expect(panel(page).locator(".concierge-msg-user")).toHaveCount(0);
});

test("500/503 and a dropped connection show the unavailable message, the page keeps working", async ({ page }) => {
  await mockChat(page, 503, { ok: false, error: "unavailable" });
  await page.goto("/");
  await launcher(page).click();
  await panel(page).getByRole("textbox").fill("Ciao");
  await panel(page).getByRole("button", { name: "Invia" }).click();
  await expect(panel(page).getByRole("alert")).toContainText("non è disponibile");
  await page.unroute("**/api/chat");
  await page.route("**/api/chat", route => route.abort());
  await panel(page).getByRole("button", { name: "Invia" }).click();
  await expect(panel(page).getByRole("alert")).toContainText("Connessione non riuscita");
});

test("English page: English labels, language sent to the API, English privacy link", async ({ page }) => {
  let payload: any = null;
  await page.route("**/api/chat", async route => { payload = route.request().postDataJSON(); await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, reply: "We are at Via Venti Settembre 118." }) }); });
  await page.goto("/en/index.html");
  await launcher(page).click();
  await expect(panel(page)).toContainText("AI");
  await expect(panel(page).getByRole("link", { name: "Privacy notice" })).toHaveAttribute("href", "/en/privacy.html");
  await panel(page).getByRole("button", { name: "Where are you located?" }).click();
  await expect(panel(page).locator(".concierge-msg-assistant").last()).toContainText("Via Venti Settembre 118");
  expect(payload.lang).toBe("en");
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 780 } });
  test("the chat is a full-screen sheet and can be closed", async ({ page }) => {
    await page.goto("/");
    await launcher(page).click();
    const box = await panel(page).boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(389); expect(box!.height).toBeGreaterThanOrEqual(779);
    await panel(page).getByRole("button", { name: "Chiudi la chat" }).first().click();
    await expect(panel(page)).toHaveCount(0);
  });
});
