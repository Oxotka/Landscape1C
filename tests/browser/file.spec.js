const { readFile } = require("node:fs/promises");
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

async function openUpdates(page) {
    await page.addInitScript(() =>
        globalThis.localStorage.setItem("landscapeAnalytics", "deny"),
    );
    await page.goto(
        pathToFileURL(resolve(__dirname, "../../app/updates.html")).href,
    );
}

test("История раскрывает остальные события без повторения заголовков", async ({
    page,
}) => {
    await openUpdates(page);
    const rows = page.locator("#updates-list .update-row");
    await expect(rows).toHaveCount(40);
    const first = await rows.first().textContent();
    const more = page.getByRole("button", { name: "Показать все" });
    await more.click();
    await expect(more).toBeHidden();
    await expect(rows.first()).toHaveText(first);
    expect(await rows.count()).toBeGreaterThan(40);
    const months = await page.locator("#updates-list h2").allTextContents();
    expect(new Set(months).size).toBe(months.length);
});

test("История ищет по синониму, применяет отборы и открывает карточку", async ({
    page,
}) => {
    await openUpdates(page);
    const search = page.locator("#updates-search");
    const rows = page.locator("#updates-list .update-row");
    const note = page.locator("#updates-fallback-note");
    await search.fill("сонаркуб");
    await expect(page.locator("#updates-search-top")).toHaveValue("сонаркуб");
    const added = page.getByRole("button", { name: "Новые", exact: true });
    const updated = page.getByRole("button", { name: "Обновленные", exact: true });
    const maturity = page.getByRole("button", { name: "Изменения в зрелости" });
    await added.click();
    await expect(rows).toHaveCount(1);
    await updated.click();
    expect(await rows.count()).toBeGreaterThan(1);
    await maturity.click();
    await expect(note).toBeVisible();
    await expect(updated).toHaveAttribute("aria-pressed", "true");
    await maturity.click();
    await expect(note).toBeHidden();

    await rows.first().getByRole("button", { name: /^SonarQube/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "SonarQube" })).toBeVisible();
    await dialog.getByRole("button", { name: "Закрыть" }).click();
    await search.fill("нет-такой-карточки-008");
    await expect(rows).toHaveCount(0);
    await expect(page.locator("#updates-count")).toContainText(
        "Изменений не найдено",
    );
    await expect(note).toBeHidden();
});

test("Мобильная история показывает причину скрытия, статус и дату", async ({
    page,
}) => {
    await openUpdates(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const search = page.locator("#updates-search-top");
    await expect(search).toHaveAttribute("placeholder", "Поиск");
    await search.fill("Review Board");
    await expect(page.locator("#updates-search")).toHaveValue("Review Board");
    await page.getByRole("button", { name: "Скрытые", exact: true }).click();
    const row = page.locator("#updates-list .update-row");
    await expect(row).toHaveCount(1);
    await expect(row.locator(".update-reason")).toContainText(
        "По итогам опроса сообщества 2026",
    );
    const meta = row.getByRole("button", { name: "Сведения об изменении: Review Board" });
    await meta.click();
    await expect(meta).toHaveAttribute("aria-expanded", "true");
    await expect(row.locator(".update-meta .update-badge")).toHaveText("Скрыт с карты");
    await expect(row.locator("time")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(meta).toHaveAttribute("aria-expanded", "false");
    await expect(meta).toBeFocused();
    await meta.click();
    await search.click();
    await expect(meta).toHaveAttribute("aria-expanded", "false");
});

test("Схема меняет ориентацию и экспортирует только выбранные инструменты", async ({
    page,
}) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(() =>
        globalThis.localStorage.setItem("landscapeAnalytics", "deny"),
    );
    await page.goto(
        pathToFileURL(resolve(__dirname, "../../app/scheme.html")).href,
    );
    const poster = page.locator("#scheme-wrap > svg");
    const toggles = page.locator("#scheme-toggles");
    await expect(poster).toBeVisible();
    await expect(poster).toContainText("PostgreSQL");
    await toggles.getByRole("button", { name: "разработчик", exact: true }).click();
    await expect(poster).toContainText("SonarQube");
    await expect(poster).not.toContainText("PostgreSQL");

    const portrait = toggles.getByRole("button", { name: "портрет", exact: true });
    const landscapeBox = await poster.getAttribute("viewBox");
    await portrait.click();
    await expect(portrait).toHaveAttribute("aria-pressed", "true");
    await expect(poster).not.toHaveAttribute("viewBox", landscapeBox);

    const downloads = page.locator("#bar-dl");
    for (const [label, filename] of [
        ["Mind map (.mm)", "landscape-scheme.mm"],
        ["SVG", "landscape-scheme.svg"],
        ["PNG", "landscape-scheme.png"],
        ["PDF", "landscape-scheme.pdf"],
    ]) {
        await downloads.getByRole("button", { name: "Скачать", exact: true }).click();
        const [file] = await Promise.all([
            page.waitForEvent("download"),
            downloads.getByRole("button", { name: label, exact: true }).click(),
        ]);
        expect(file.suggestedFilename()).toBe(filename);
        const content = await readFile(await file.path());
        if (label === "PNG") {
            expect(content.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
        } else if (label === "PDF") {
            expect(content.subarray(0, 5).toString()).toBe("%PDF-");
        } else {
            const text = content.toString();
            expect(text).toContain("SonarQube");
            expect(text).not.toContain("PostgreSQL");
        }
    }

    await toggles.getByRole("button", { name: "Сбросить ✕", exact: true }).click();
    await expect(poster).toContainText("PostgreSQL");
    await expect(portrait).toHaveAttribute("aria-pressed", "true");
});

test("Схема сохраняет перестановки и откатывает прерванный жест", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(() =>
        globalThis.localStorage.setItem("landscapeAnalytics", "deny"),
    );
    await page.goto(
        pathToFileURL(resolve(__dirname, "../../app/scheme.html")).href,
    );
    const poster = page.locator("#scheme-wrap > svg");
    const blocks = poster.locator(".scheme-blk");
    const categories = poster.locator(".scheme-blk").first().locator(".scheme-cat");
    await expect(blocks.first()).toBeVisible();

    const names = (items, attribute) => items.evaluateAll(
        (elements, key) => elements.map((element) => element.getAttribute(key)),
        attribute,
    );
    const drag = async (from, to) => {
        await from.scrollIntoViewIfNeeded();
        const start = await from.boundingBox();
        const end = await to.boundingBox();
        await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
        await page.mouse.down();
        await page.mouse.move(end.x + end.width * 0.75, end.y + end.height / 2, { steps: 8 });
    };
    const storage = (key) => page.evaluate(
        (name) => JSON.parse(globalThis.localStorage.getItem(name)),
        key,
    );

    await test.step("Переставляем категорию и проверяем порядок после перезагрузки", async () => {
        const original = await names(categories, "data-cat");
        const block = await blocks.first().getAttribute("data-b");
        const headers = categories.locator(".scheme-cat-bar > rect");
        await drag(headers.nth(0), headers.nth(1));
        await expect(poster.locator("#schemeDropHint")).toBeAttached();
        await page.mouse.up();
        const expected = [original[1], original[0], ...original.slice(2)];
        await expect.poll(() => names(categories, "data-cat")).toEqual(expected);
        expect((await storage("schemeCatOrder"))[block]).toEqual(expected);
        await page.reload();
        await expect.poll(() => names(categories, "data-cat")).toEqual(expected);

        await drag(headers.nth(0), headers.nth(1));
        await expect(poster.locator("#schemeDropHint")).toBeAttached();
        await page.dispatchEvent("body", "pointercancel");
        await page.mouse.up();
        await expect(poster.locator("#schemeDropHint")).toHaveCount(0);
        await expect.poll(() => names(categories, "data-cat")).toEqual(expected);
        expect((await storage("schemeCatOrder"))[block]).toEqual(expected);
    });

    await test.step("Переставляем блок и проверяем сохранённые полки", async () => {
        const original = await names(blocks, "data-b");
        const headers = blocks.locator(".scheme-blk-bar > rect");
        await drag(headers.nth(0), headers.nth(1));
        await expect(poster.locator("#schemeDropHint")).toBeAttached();
        await page.mouse.up();
        const expected = [original[1], original[0], ...original.slice(2)];
        await expect.poll(() => names(blocks, "data-b")).toEqual(expected);
        const shelves = await storage("schemeShelves");
        expect(shelves.flat()).toEqual(expected);
        await page.reload();
        await expect.poll(() => names(blocks, "data-b")).toEqual(expected);

        await page.locator("#scheme-toggles").getByRole("button", { name: "портрет" }).click();
        const portraitOrder = await names(blocks, "data-b");
        await drag(headers.nth(0), headers.nth(1));
        await page.mouse.up();
        await expect(poster.locator("#schemeDropHint")).toHaveCount(0);
        expect(await names(blocks, "data-b")).toEqual(portraitOrder);
        expect(await storage("schemeShelves")).toEqual(shelves);
    });
});
