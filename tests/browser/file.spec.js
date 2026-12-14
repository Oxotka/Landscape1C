const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { test, expect } = require("./coverage");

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
    await page.keyboard.press("Escape");
    await expect(
        page
            .getByRole("region", { name: "Настройка аналитики" })
            .getByRole("link", { name: "Подробнее" }),
    ).toHaveAttribute(
        "href",
        pathToFileURL(resolve(__dirname, "../../app/privacy.html")).href,
    );
});

test("Схема рисует постер при отказе шрифтов и ожидании логотипов", async ({
    page,
}) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
        globalThis.localStorage.setItem("landscapeAnalytics", "deny");
        Object.defineProperty(globalThis.document.fonts, "ready", {
            get: () =>
                Promise.reject(new Error("Тестовый сбой загрузки шрифтов")),
        });
        globalThis.fetch = () => new Promise(() => {});
    });
    await page.goto(
        pathToFileURL(resolve(__dirname, "../../app/scheme.html")).href,
    );
    await expect(page.locator("#scheme-wrap > svg")).toBeVisible();
    expect(errors).toEqual([]);
});

test("Схема использует размеры SVG-логотипов без viewBox", async ({ page }) => {
    await page.addInitScript(() => {
        globalThis.fetch = async (url) => {
            if (!url.startsWith("logos/") || !url.endsWith(".svg"))
                return { ok: false };
            return {
                ok: true,
                text: async () =>
                    '<svg xmlns="http://www.w3.org/2000/svg" width="42" height="17"><rect width="42" height="17"/></svg>',
            };
        };
    });
    await page.goto(
        pathToFileURL(resolve(__dirname, "../../app/scheme.html")).href,
    );
    await expect(
        page.locator('#scheme-wrap svg[viewBox="0 0 42 17"]').first(),
    ).toBeVisible();
});
