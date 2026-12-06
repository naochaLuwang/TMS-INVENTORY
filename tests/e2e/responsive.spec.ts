import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("key pages fit mobile, tablet and desktop widths", async ({ page }) => {
  await signIn(page);

  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/catalogue", "/stock", "/transfers", "/locations"]) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow, `${path} overflows at ${width}px`).toBeLessThanOrEqual(
        1,
      );
    }
  }
});
