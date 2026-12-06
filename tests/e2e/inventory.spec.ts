import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("catalogue, stock and transfer vertical slice", async ({ page }) => {
  const suffix = Date.now().toString().slice(-6);
  const productName = `E2E Product ${suffix}`;
  const sku = `E2E-${suffix}`;
  const barcode = `BC-${suffix}`;
  const extraBarcode = `BC2-${suffix}`;
  const branchCode = `BR-${suffix}`;

  await signIn(page);

  await page.goto("/catalogue/new");
  await page.getByLabel("Product name").fill(productName);
  await page.getByLabel("Brand (optional)").fill("E2E Brand");
  await page.getByLabel("SKU").fill(sku);
  await page.getByLabel("Track batches").check();
  await page.getByLabel("Track expiry").check();
  await page.getByLabel("Barcode (optional)").fill(barcode);
  await page.getByLabel("Batch number").fill("E2E-B1");
  await page.getByLabel("Expiry date").fill("2028-12-31");
  await page.getByRole("button", { name: "Create product" }).click();
  await page.waitForURL(/\/catalogue\/[0-9a-f-]{36}$/);
  const itemId = page.url().split("/").pop()!;
  await expect(page.getByText(sku, { exact: true }).first()).toBeVisible();

  await page.getByRole("link", { name: "Edit product" }).click();
  await page.getByLabel("MRP (optional)").nth(1).fill("199");
  await page.getByRole("button", { name: "Save product" }).click();
  await page.waitForURL(`/catalogue/${itemId}`);

  await page.getByRole("link", { name: "Edit product" }).click();
  await page.getByLabel("Barcode", { exact: true }).fill(extraBarcode);
  await page.getByRole("button", { name: "Add barcode" }).click();
  await page.waitForURL(`/catalogue/${itemId}/edit`);
  await page.goto(`/catalogue/${itemId}`);
  await expect(page.getByText(extraBarcode).first()).toBeVisible();

  await page.goto("/locations/new");
  await page.getByLabel("Code").fill(branchCode);
  await page.getByLabel("Name").fill("E2E Branch");
  await page.getByLabel("Type").selectOption("branch");
  await page.getByRole("button", { name: "Create location" }).click();
  await page.waitForURL("/locations");

  await page.goto("/stock/opening");
  await page
    .getByLabel("Location")
    .selectOption({ label: "MAIN-WH · Main Warehouse" });
  await page.getByLabel("Scan or enter barcode").fill(barcode);
  await page.getByLabel("Scan or enter barcode").press("Enter");
  await expect(page.getByLabel("Product", { exact: true })).toHaveValue(/.+/);
  await page.getByLabel("Batch").selectOption({ index: 1 });
  await page.getByLabel("Quantity").fill("5");
  await page.getByLabel("Unit cost (optional)").fill("10");
  await page.getByRole("button", { name: "Post opening stock" }).click();
  await page.waitForURL("/stock");
  await expect(page.getByText(sku, { exact: true }).first()).toBeVisible();

  await page.goto("/transfers/new");
  await page
    .getByLabel("From location")
    .selectOption({ label: "MAIN-WH · Main Warehouse" });
  await page
    .getByLabel("To location")
    .selectOption({ label: `${branchCode} · E2E Branch` });
  await page
    .getByLabel("Product", { exact: true })
    .selectOption({ label: `${sku} · ${productName} · ${productName}` });
  await page.getByLabel("Batch").selectOption({ index: 1 });
  await page.getByLabel("Quantity").fill("2");
  await page.getByLabel("Reference (optional)").fill("IBT-1");
  await page.getByRole("button", { name: "Create draft transfer" }).click();
  await page.waitForURL(/\/transfers\/[0-9a-f-]+$/);

  await page.getByRole("button", { name: "Reserve" }).click();
  await page.getByRole("button", { name: "Dispatch" }).click();
  await page.getByRole("button", { name: "Receive goods" }).click();
  await expect(page.getByText("· Received", { exact: false })).toBeVisible();

  await page.goto("/transfers");
  await expect(page.getByText("IBT-1", { exact: true }).first()).toBeVisible();

  await page.goto(`/catalogue/${itemId}`);
  await expect(page.getByText("Date and time", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Main Warehouse → E2E Branch", { exact: true }).first(),
  ).toBeVisible();
});
