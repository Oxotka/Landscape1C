const { readFile } = require("node:fs/promises");
const { test, expect, devices } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) =>
        route.abort(),
    );
    await page.addInitScript(() => {
        globalThis.localStorage.setItem("landscapeAnalytics", "deny");
    });
});

test.describe("Мобильная карта в WebKit", () => {
    const { defaultBrowserType, ...mobile } = devices["iPhone 13"];
    test.use(mobile);

    test("Отборы на собранной карте и переход со статической страницы работают", async ({
        page,
    }) => {
        const card = (name) => page.locator("#board .card").filter({
            has: page.getByText(name, { exact: true }),
        });

        await test.step("Открываем карту и выбираем роль на мобильном", async () => {
            const [style, response] = await Promise.all([
                page.waitForResponse((response) => new URL(response.url()).pathname === "/styles.css"),
                page.goto("/"),
            ]);
            expect(response.status()).toBe(200);
            expect(style.ok()).toBe(true);
            await expect(card("PostgreSQL")).toBeVisible();

            await page.locator("#topbar").getByRole("button", { name: "Меню" }).tap();
            await page.getByRole("navigation", { name: "Меню" })
                .getByRole("button", { name: "Отборы", exact: true }).tap();
            const filters = page.locator("#filters");
            await filters.getByRole("button", { name: "разработчик", exact: true }).tap();
            await filters.getByRole("button", { name: /^Показать / }).tap();
            await expect(card("PostgreSQL")).toHaveCount(0);
            await expect(card("SonarQube")).toBeVisible();
        });

        await test.step("Открываем сгенерированную страницу и переходим в живую карточку", async () => {
            const response = await page.goto("/tools/sonarqube.html");
            expect(response.status()).toBe(200);
            await expect(page.getByRole("heading", { name: "SonarQube", exact: true })).toBeVisible();
            await page.getByRole("link", { name: /Открыть на карте/ }).tap();

            const dialog = page.getByRole("dialog");
            await expect(dialog.getByRole("heading", { name: "SonarQube", exact: true })).toBeVisible();
            await dialog.getByRole("button", { name: "Закрыть" }).tap();
            await expect(dialog).toBeHidden();
            await expect(page).not.toHaveURL(/tool=/);
        });
    });

    test("У мобильной кнопки схемы есть доступное имя и она открывает форматы", async ({ page }) => {
        const response = await page.goto("/scheme.html");
        expect(response.status()).toBe(200);
        await expect(page.getByRole("main").locator("svg")).toBeVisible();

        const downloads = page.locator("#topbar-dl");
        const button = downloads.getByRole("button", { name: "Скачать схему", exact: true });
        const svg = downloads.getByRole("button", { name: "SVG", exact: true });
        await expect(svg).toBeHidden();
        await button.tap();
        await expect(button).toHaveAttribute("aria-expanded", "true");
        await expect(svg).toBeVisible();
        await button.tap();
        await expect(button).toHaveAttribute("aria-expanded", "false");
        await expect(svg).toBeHidden();
    });
});

test("Собранная схема скачивается в WebKit как SVG", async ({ page }) => {
    const response = await page.goto("/scheme.html");
    expect(response.status()).toBe(200);
    await expect(page.locator("#scheme-wrap > svg")).toContainText("SonarQube");
    await expect(page.locator("#scheme-wrap image[data-logo-file]").first())
        .toHaveAttribute("xlink:href", /^blob:/);

    const formats = page.locator("#bar-dl");
    await formats.getByRole("button", { name: "Скачать", exact: true }).click();
    const [download] = await Promise.all([
        page.waitForEvent("download"),
        formats.getByRole("button", { name: "SVG", exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("landscape-scheme.svg");
    const svg = await readFile(await download.path(), "utf8");
    expect(svg).toContain("<svg");
    expect(svg).toContain("SonarQube");
    expect(svg).toMatch(/xlink:href="data:image\//);
    expect(svg).not.toContain('xlink:href="blob:');
});
