const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { resolve } = require("node:path");
const { createInterface } = require("node:readline");
const { test, expect } = require("./coverage");

let server;
let home;

test.beforeAll(async () => {
    server = spawn(
        "python3",
        ["-u", "-m", "http.server", "0", "--bind", "127.0.0.1"],
        {
            cwd: resolve(__dirname, "../../app"),
            stdio: ["ignore", "pipe", "ignore"],
        },
    );
    await once(server, "spawn");
    const output = createInterface({ input: server.stdout });
    for await (const line of output) {
        const port = line.match(/ port (\d+) /)?.[1];
        if (port) {
            home = `http://127.0.0.1:${port}/`;
            break;
        }
    }
    if (!home) throw new Error("Сервер главной страницы не запустился");
});

test.afterAll(() => server?.kill());

async function openHome(page, url = home, filters = {}) {
    // Штатные настройки посетителя после завершения онбординга.
    await page.addInitScript((filters) => {
        globalThis.localStorage.setItem("onboarding_stage", "done");
        globalThis.localStorage.setItem("landscapeAnalytics", "deny");
        globalThis.localStorage.setItem(
            "landscapeFilters",
            JSON.stringify(filters),
        );
    }, filters);
    await page.goto(url);
}

const search = (page) =>
    page
        .locator("#search")
        .and(page.getByRole("searchbox", { name: "Поиск инструмента" }));
const chip = (page, name) =>
    page
        .locator(".chip")
        .and(
            page.getByRole("button", { name: new RegExp(`^${name}(?: ✕)?$`) }),
        );
const card = (page, name) =>
    page.locator("#board .card").filter({
        has: page
            .locator(".card__name")
            .and(page.getByText(name, { exact: true })),
    });
const params = (page) => Object.fromEntries(new URL(page.url()).searchParams);

test("Поиск — название, синоним, пустая выдача и скрытая карточка", async ({
    page,
}) => {
    await openHome(page);
    const hidden = card(page, "Review Board");
    await expect(hidden).toHaveCount(0);
    const developer = chip(page, "разработчик");
    await developer.click();

    await search(page).fill("SonarQube");
    await expect(card(page, "SonarQube")).toBeVisible();
    await expect(hidden).toHaveCount(0);
    await search(page).fill("сонаркуб");
    await expect(card(page, "SonarQube")).toBeVisible();

    await search(page).fill("нет-такого-инструмента-007");
    await expect(page.locator("#empty")).toBeVisible();
    await expect(page.locator("#board .card")).toHaveCount(0);
    await search(page).clear();
    await expect(developer).toHaveAttribute("aria-pressed", "true");
    await expect(card(page, "TurboConf")).toBeVisible();
    await expect(card(page, "PostgreSQL")).toHaveCount(0);
    await expect(hidden).toHaveCount(0);

    await search(page).fill("Review Board");
    await hidden.click();
    const dialog = page.getByRole("dialog");
    await expect(
        dialog.getByRole("heading", { name: "Review Board", exact: true }),
    ).toBeVisible();
    await expect(dialog.getByRole("note")).toContainText(
        "По итогам опроса сообщества 2026 ни один из 86 ответивших не работал с инструментом",
    );
    await dialog.getByRole("button", { name: "Закрыть" }).click();
    await search(page).clear();
    await expect(hidden).toHaveCount(0);
});

test("Отборы — ИЛИ внутри роли, И с контекстом и поиском", async ({ page }) => {
    await openHome(page);
    const turbo = card(page, "TurboConf");
    const postgres = card(page, "PostgreSQL");
    const sonar = card(page, "SonarQube");
    const analyst = card(page, "1С:Специалист‑консультант");
    await expect(analyst).toBeVisible();
    await chip(page, "разработчик").click();
    await expect(turbo).toBeVisible();
    await expect(postgres).toHaveCount(0);
    await chip(page, "администратор").click();
    await expect(turbo).toBeVisible();
    await expect(postgres).toBeVisible();
    await expect(analyst).toHaveCount(0);
    await expect(sonar).toBeVisible();

    const franchise = chip(page, "франчайзи");
    await franchise.click();
    await expect(turbo).toBeVisible();
    await expect(postgres).toBeVisible();
    await expect(sonar).toHaveCount(0);
    await expect(analyst).toHaveCount(0);
    await search(page).fill("turboconf");
    await expect(turbo).toBeVisible();
    await expect(postgres).toHaveCount(0);
    await search(page).clear();
    await expect(postgres).toBeVisible();
    await expect(sonar).toHaveCount(0);
    await franchise.click();
    await expect(sonar).toBeVisible();
    await expect(analyst).toHaveCount(0);
});

test("Адрес — восстановление запроса и отборов поверх хранилища", async ({
    page,
    browser,
}) => {
    await openHome(page);
    await chip(page, "разработчик").click();
    await chip(page, "продукты").click();
    await search(page).fill("сонаркуб");
    expect(params(page)).toEqual({
        role: "разработчик",
        context: "продукты",
        q: "сонаркуб",
    });

    const url = new URL(page.url());
    const context = await browser.newContext();
    try {
        const shared = await context.newPage();
        await openHome(shared, url.href, {
            role: ["администратор"],
            context: ["франчайзи"],
            q: "postgresql",
        });
        await expect(search(shared)).toHaveValue("сонаркуб");
        await expect(chip(shared, "разработчик")).toHaveAttribute(
            "aria-pressed",
            "true",
        );
        await expect(chip(shared, "продукты")).toHaveAttribute(
            "aria-pressed",
            "true",
        );
        await expect(chip(shared, "администратор")).toHaveAttribute(
            "aria-pressed",
            "false",
        );
        await expect(chip(shared, "франчайзи")).toHaveAttribute(
            "aria-pressed",
            "false",
        );
        await expect(card(shared, "SonarQube")).toBeVisible();
        await expect(card(shared, "PostgreSQL")).toHaveCount(0);
        await expect(shared.locator("#fallback-note")).toBeHidden();
        expect(params(shared)).toEqual(params(page));

        url.searchParams.set("role", "неизвестная роль,разработчик");
        await shared.goto(url.href);
        await expect(chip(shared, "разработчик")).toHaveAttribute(
            "aria-pressed",
            "true",
        );
        await expect(card(shared, "SonarQube")).toBeVisible();
        expect(params(shared)).toEqual(params(page));
    } finally {
        await context.close();
    }
});

test("Общая карточка — открытие из выдачи и по ссылке, закрытие", async ({
    page,
    browser,
}) => {
    await openHome(page);
    await chip(page, "разработчик").click();
    await search(page).fill("sonarqube");
    const filters = { role: "разработчик", q: "sonarqube" };
    expect(params(page)).toEqual(filters);
    await card(page, "SonarQube").click();
    const dialog = page.getByRole("dialog");
    await expect(
        dialog.getByRole("heading", { name: "SonarQube", exact: true }),
    ).toBeVisible();
    await expect(
        dialog.getByText(
            "Используется для непрерывной оценки качества кода и управления техническим долгом",
            { exact: true },
        ),
    ).toBeVisible();
    expect(params(page)).toEqual({ ...filters, tool: "sonarqube" });

    const context = await browser.newContext();
    try {
        const shared = await context.newPage();
        await openHome(shared, page.url());
        const sharedDialog = shared.getByRole("dialog");
        await expect(
            sharedDialog.getByRole("heading", {
                name: "SonarQube",
                exact: true,
            }),
        ).toBeVisible();
        await sharedDialog.getByRole("button", { name: "Закрыть" }).click();
        await expect(sharedDialog).toBeHidden();
        await expect(search(shared)).toHaveValue("sonarqube");
        await expect(chip(shared, "разработчик")).toHaveAttribute(
            "aria-pressed",
            "true",
        );
        await expect.poll(() => params(shared)).toEqual(filters);
    } finally {
        await context.close();
    }
});

test("Граф показывает двусторонний аналог как одну связь", async ({ page }) => {
    await page.route(/\/data\.js\?/, async (route) => {
        const response = await route.fetch();
        await route.fulfill({
            response,
            body: (await response.text()) + `
                const sample = window.LANDSCAPE.items.find((item) => !item.hidden);
                window.LANDSCAPE.items = [
                    { ...sample, name: "Я", analogs: ["A"], depends: [] },
                    { ...sample, name: "A", analogs: ["Я"], depends: [] },
                ];`,
        });
    });
    await page.goto(new URL("graph.html", home).href);
    await expect(page.locator("#graph-hint")).toHaveText("2 инструмента · 1 связь · 0 без связей");
});
