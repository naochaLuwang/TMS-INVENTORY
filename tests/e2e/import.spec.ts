import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("imports a CSV with preview and rejects duplicate SKUs", async ({
  page,
}) => {
  const suffix = Date.now().toString().slice(-6);
  const csv = [
    "product_name,brand_name,track_batches,track_expiry,sku,variant_name,batch_no,expiry_date",
    `E2E Product ${suffix} A,E2E Brand,yes,yes,E2E-IMP-${suffix}-A,Item A,B1,2028-12-31`,
    `E2E Product ${suffix} B,E2E Brand,no,no,E2E-IMP-${suffix}-B,Item B,,`,
  ].join("\n");

  await signIn(page);
  await page.goto("/catalogue/import");

  await page.getByLabel("Catalogue file").setInputFiles({
    name: "catalogue.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });

  await expect(page.getByText("Ready", { exact: true })).toHaveCount(2);
  await page.getByRole("button", { name: "Import 2 row(s)" }).click();
  await expect(page.getByText("Imported 2 row(s).")).toBeVisible();

  await page.goto("/catalogue");
  await expect(
    page.getByText(`E2E-IMP-${suffix}-A`, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(`E2E-IMP-${suffix}-B`, { exact: true }),
  ).toBeVisible();

  await page.goto("/catalogue/import");
  await page.getByLabel("Catalogue file").setInputFiles({
    name: "catalogue.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.getByRole("button", { name: "Import 2 row(s)" }).click();
  await expect(page.getByText("SKU already exists.").first()).toBeVisible();
});
