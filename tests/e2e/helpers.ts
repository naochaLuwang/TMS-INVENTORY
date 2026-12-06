import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

export type TestUser = { id: string; email: string; password: string };

export const userFile = "tests/e2e/.test-user.json";

export function testUser(): TestUser {
  return JSON.parse(readFileSync(userFile, "utf8")) as TestUser;
}

export async function signIn(page: Page) {
  const user = testUser();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("/");
}
