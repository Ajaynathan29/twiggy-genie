import { chromium, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
const origin = "http://localhost:3000";
const high = process.argv.includes("--high");
const out = "test-results/refined" + (high ? "-high" : "");
async function main() {
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.name));
  page.setDefaultTimeout(22000);
  const email = randomUUID() + "@example.invalid",
    password = randomUUID();
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  const shot = async (name: string) => {
    await page.evaluate(() => document.fonts.ready);
    if (["09-limits", "05-checkout", "10-high-value"].includes(name)) {
      await expect(page.locator(".decision .primary")).toBeInViewport({ ratio: 1 });
      const button = await page.locator(".decision .primary").boundingBox();
      expect(button!.y + button!.height).toBeLessThan((await page.locator(".composer").boundingBox())!.y);
    }
    await page.screenshot({ path: out + "/" + name + ".png" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    console.log("Captured", name);
  };
  const wait = async () => {
    await expect(page.locator(".desktopnav .new")).toBeEnabled({ timeout: 60000 });
  };
  const enter = async (message: string) => {
    await page.getByLabel("Message Genie").fill(message);
    await page.getByLabel("Message Genie").press("Enter");
    await wait();
  };
  async function credentials() {
    await page.locator("input[name=email]").fill(email);
    await page.locator("input[name=password]").fill(password);
  }
  try {
    if (high) await page.clock.install();
    await page.goto(origin);
    await expect(btn("Sign in")).toBeVisible({ timeout: 45000 });
    await shot("01-authentication");
    await btn("Create account").click();
    await page.getByLabel("Full name").fill("Asha Sharma");
    await credentials();
    await btn("Create account").click();
    await page.getByLabel("Delivery address").fill("Test neighbourhood");
    await page.getByRole("button", { name: /peanut/i }).click();
    await btn("Start chatting").click();
    await expect(page.locator(".welcome")).toBeVisible();
    await wait();
    await btn("Dietary preferences").click();
    await page.getByLabel("Budget (₹)").fill("600");
    await btn("Save preferences").click();
    await expect(btn("Dismiss")).toBeVisible();
    await btn("Dismiss").click();
    await btn("New conversation").click();
    await wait();
    await shot("02-workspace");
    await page.setViewportSize({ width: 390, height: 844 });
    await shot("07-mobile-chat");
    await btn("Open navigation").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await btn("Close").click();
    await page.setViewportSize({ width: 1366, height: 768 });
    await enter("Make it two");
    await expect(page.locator(".reply")).toContainText("Your cart is empty. Which dish");
    await btn("New conversation").click();
    await wait();
    const real = process.argv.includes("--gemini");
    await page.evaluate(() => {
      const original = window.fetch;
      window.fetch = async (...args) => {
        const response = await original(...args);
        if (args[0] === "/api/chat" && args[1]?.method === "POST") {
          void response
            .clone()
            .text()
            .then((text) => {
              const meta = text.split("event: done\ndata: ")[1]?.split("\n")[0];
              if (meta) document.body.dataset.metrics = meta;
            });
        }
        return response;
      };
    });
    await enter(real ? "Find spicy vegetarian food under ₹300 without peanuts." : "Peanuts nahi chahiye");
    await expect(page.locator(".activity").last()).toContainText("search_restaurants");
    if (real) {
      const meta = JSON.parse((await page.locator("body").getAttribute("data-metrics")) ?? "{}");
      console.log("Provider", meta);
      expect(meta.totalTokens).toBeGreaterThan(0);
    }
    await expect(page.locator(".dish").first()).toBeVisible();
    await expect(page.locator(".recent button").first()).toContainText(real ? "Find spicy" : "Peanuts nahi");
    await page.locator(".activity summary").first().click();
    await shot("03-recommendations");
    const finalAction = btn("Add to cart").last();
    await finalAction.scrollIntoViewIfNeeded();
    const bounds = await finalAction.boundingBox();
    expect(bounds!.y + bounds!.height).toBeLessThan((await page.locator(".composer").boundingBox())!.y);
    await btn("Add to cart").first().click();
    await wait();
    await expect(page.locator(".line")).toHaveCount(1);
    await shot("04-populated-cart");
    await page.setViewportSize({ width: 390, height: 844 });
    await btn("Open cart").click();
    await expect(page.locator("dialog .line")).toHaveCount(1);
    await shot("08-mobile-cart");
    await page.locator("dialog button[aria-label^=Increase]").click();
    await wait();
    await expect(page.locator("dialog .stepper")).toHaveText("2");
    await btn("Close").click();
    await page.setViewportSize({ width: 1366, height: 768 });
    const ordinary = page.getByRole("button", { name: /^Confirm ₹.+ order$/ });
    if (high) {
      await enter("Make it 40");
      const approve = btn("Approve ₹3,080 increase");
      await expect(approve).toBeVisible();
      await expect(page.locator(".proposalTotal")).toContainText("₹3,680");
      await expect(btn("Checkout")).toHaveCount(0);
      await shot("09-limits");
      await page.setViewportSize({ width: 390, height: 844 });
      await btn("Open cart").click();
      await page.locator("dialog .saved summary").click();
      await expect(page.locator("dialog .saved")).toContainText("₹184");
      await shot("12-mobile-proposal");
      await btn("Close").click();
      await btn("Keep original budget").click();
      await wait();
      await page.setViewportSize({ width: 1366, height: 768 });
      await expect(page.locator(".totals")).toContainText("₹184");
      await expect(page.locator(".proposalTotal")).toHaveCount(0);
      await enter("Make it 40");
      await expect(approve).toBeVisible();
      await page.clock.fastForward("00:11:00");
      await expect(approve).toHaveCount(0);
      await expect(page.locator(".totals")).toContainText("₹184");
      await expect(btn("Refresh preview")).toBeVisible();
      await page.clock.setSystemTime(new Date());
      await enter("Make it 40");
      await approve.click();
      await wait();
    } else {
      await btn("Checkout").click();
      await wait();
      await expect(ordinary).toBeVisible();
      await page.locator(".desktopcart button[aria-label^=Decrease]").click();
      await wait();
      await expect(ordinary).toHaveCount(0);
      await page.locator(".desktopcart button[aria-label^=Increase]").click();
      await wait();
      await page.setViewportSize({ width: 390, height: 844 });
      await btn("Open cart").click();
      await page.getByRole("dialog").getByRole("button", { name: "Checkout" }).click();
      await wait();
      await expect(page.getByRole("dialog", { name: "Order review" })).toBeVisible();
      await shot("11-mobile-checkout");
      await btn("Close").click();
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.reload();
      await expect(ordinary).toBeVisible();
      await wait();
    }
    await expect(ordinary).toBeVisible();
    await shot("05-checkout");
    let confirms = 0;
    page.on("request", (r) => {
      if (r.url().endsWith("/api/chat") && r.method() === "POST" && r.postDataJSON()?.button?.approve)
        confirms++;
    });
    await ordinary.evaluate((el) => {
      (el as HTMLButtonElement).click();
      (el as HTMLButtonElement).click();
    });
    await wait();
    if (high) {
      expect(confirms).toBe(1);
      await expect(page.getByText("One more confirmation")).toBeVisible();
      await shot("10-high-value");
      await page.getByRole("button", { name: /Confirm ₹/ }).click();
      await wait();
    }
    await expect(btn("Cancel order")).toBeVisible();
    await expect(page.locator(".tracking")).toContainText(/Order #TG-[0-9A-F]{8}/);
    await expect(page.locator(".tracking time").first()).toBeVisible();
    await expect(page.locator(".turn").last()).not.toContainText(
      /[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}/i,
    );
    await expect(page.locator(".desktopcart .empty")).toBeVisible();
    expect(confirms).toBe(high ? 2 : 1);
    await page.locator(".quote").last().scrollIntoViewIfNeeded();
    await shot("06-tracking");
    await btn("Cancel order").click();
    await wait();
    await btn("Yes, cancel order").click();
    await wait();
    await expect(page.locator(".status").last()).toHaveText("cancelled");
    await shot("13-cancelled");
    await page.reload();
    await expect(page.locator(".status").last()).toHaveText("cancelled");
    await btn("Order history").click();
    await expect(page.locator(".past")).toHaveCount(1);
    await btn("Close").click();
    await btn("New conversation").click();
    await wait();
    await page.locator(".recent button").first().click();
    await wait();
    await expect(page.locator(".turn")).not.toHaveCount(0);
    await btn("Sign out").click();
    await credentials();
    await btn("Sign in").click();
    await expect(page.locator(".turn").first()).toBeVisible();
    await wait();
    await btn("Sign out").click();
    await expect(btn("Sign in")).toBeVisible();
    expect(errors).toEqual([]);
    console.log(
      "PASS registration, profile, cart, streaming, mobile, checkout, tracking, history, session and logout",
    );
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(
    String(e)
      .replace(/[\w-]{36}@example.invalid/g, "[test email]")
      .slice(0, 800),
  );
  process.exitCode = 1;
});
