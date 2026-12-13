const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { test, expect } = require("@playwright/test");

test("Локальная копия — доска, поиск и карточка через file://", async ({
    page,
}) => {
    await page.addInitScript(() =>
        globalThis.localStorage.setItem("onboarding_stage", "done"),
    );
    await page.goto(
        pathToFileURL(resolve(__dirname, "../../app/index.html")).href,
    );
    const board = page.locator("#board");
    await expect(board.getByText("TurboConf", { exact: true })).toBeVisible();
    await page.locator("#search").fill("sonarqube");
    await expect(board.getByText("TurboConf", { exact: true })).toHaveCount(0);
    await board.getByText("SonarQube", { exact: true }).click();
    await expect(
        page
            .getByRole("dialog")
            .getByRole("heading", { name: "SonarQube", exact: true }),
    ).toBeVisible();
    expect(new URL(page.url()).protocol).toBe("file:");
});
