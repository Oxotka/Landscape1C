const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { resolve } = require("node:path");
const { createInterface } = require("node:readline");
const { test, expect } = require("./coverage");

let server;
let home;

// На странице несколько скриптов загружаются одновременно. Очередь соединений
// и HTTP/1.1 нужны, чтобы локальный сервер успевал обслужить запросы Chromium.
const staticServer = `
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer, test
class BrowserTestServer(ThreadingHTTPServer):
    request_queue_size = 64
test(HandlerClass=SimpleHTTPRequestHandler, ServerClass=BrowserTestServer,
     port=0, bind="127.0.0.1", protocol="HTTP/1.1")
`;

test.beforeAll(async () => {
    server = spawn(
        "python3",
        ["-u", "-c", staticServer],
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
        if (globalThis.localStorage.getItem("landscapeFilters") === null) {
            globalThis.localStorage.setItem(
                "landscapeFilters",
                JSON.stringify(filters),
            );
        }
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

    await test.step("Без совпадений показываем пустую выдачу и форму с запросом", async () => {
        const query = "нет-такого-инструмента-007";
        await search(page).fill(query);
        const empty = page.locator("#empty");
        await expect(empty).toBeVisible();
        await expect(empty).toContainText("Не нашлось таких инструментов");
        await expect(page.locator("#fallback-note")).toBeHidden();
        await expect(page.locator("#board .card")).toHaveCount(0);
        const proposal = empty.getByRole("link", { name: "Предложить на GitHub" });
        await expect(proposal).toBeVisible();
        const href = new URL(await proposal.getAttribute("href"));
        expect(href.searchParams.get("name")).toBe(query);
    });
    await test.step("Очистка запроса возвращает карточки и сохраняет роль", async () => {
        await search(page).clear();
        await expect(page.locator("#empty")).toBeHidden();
    });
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

test("Если отбор скрыл совпадение, поиск показывает его и сохраняет отбор", async ({ page }) => {
    await openHome(page);
    const developer = chip(page, "разработчик");
    const excluded = card(page, "Postgres Pro");
    const fallback = page.locator("#fallback-note");
    await test.step("В режиме разработчика Postgres Pro отсутствует", async () => {
        await developer.click();
        await expect(excluded).toHaveCount(0);
    });
    await test.step("По запросу карточка доступна с пояснением", async () => {
        await search(page).fill("Postgres Pro");
        await expect(excluded).toBeVisible();
        await expect(fallback).toContainText("показываем подходящие без отборов");
        await expect(fallback).toBeVisible();
        await expect(page.locator("#empty")).toBeHidden();
        await expect(developer).toHaveAttribute("aria-pressed", "true");
    });
    await test.step("Очистка запроса возвращает обычную выдачу с отбором", async () => {
        await search(page).clear();
        await expect(excluded).toHaveCount(0);
        await expect(fallback).toBeHidden();
    });
});

test("Неизвестный адрес карточки оставляет карту доступной", async ({ page }) => {
    const url = new URL(home);
    url.searchParams.set("tool", "net-takoy-kartochki-009");
    await test.step("Карта открывается по устаревшей ссылке без пустой карточки", async () => {
        await openHome(page, url.href);
        await expect(card(page, "SonarQube")).toBeVisible();
        await expect(page.getByRole("dialog")).toBeHidden();
    });
    await test.step("Действующая карточка открывается с той же карты", async () => {
        await card(page, "SonarQube").click();
        await expect(page.getByRole("dialog").getByRole("heading", { name: "SonarQube" })).toBeVisible();
        expect(params(page).tool).toBe("sonarqube");
    });
});

test("404 на вложенном адресе помогает вернуться на карту", async ({ page }) => {
    const missing = new URL("tools/net-takoy-stranitsy-009.html", home).href;
    await page.addInitScript(() => {
        globalThis.localStorage.setItem("onboarding_stage", "done");
        globalThis.localStorage.setItem("landscapeAnalytics", "deny");
    });
    // В CI статический сервер повторяет поведение Pages только на этом URL.
    await page.route(missing, async (route) => {
        const original = await route.fetch();
        if (original.status() !== 404) return route.fulfill({ response: original });
        await route.fulfill({
            path: resolve(__dirname, "../../app/404.html"),
            status: 404,
            contentType: "text/html; charset=utf-8",
        });
    });
    await test.step("Отсутствующая страница отвечает 404 и загружает оформление", async () => {
        const stylesheet = page.waitForResponse((response) =>
            new URL(response.url()).pathname === "/styles.css",
        );
        const response = await page.goto(missing);
        expect(response.status()).toBe(404);
        expect((await stylesheet).ok()).toBe(true);
        await expect(page.getByRole("heading", { name: "Такой страницы на карте нет" })).toBeVisible();
    });
    await test.step("Ссылка с 404 ведёт на главную", async () => {
        await page.getByRole("link", { name: "На главную" }).click();
        await expect(page).toHaveURL(home);
        await expect(card(page, "SonarQube")).toBeVisible();
    });
});

test("Адрес — восстановление запроса и отборов поверх хранилища", async ({
    page,
    browser,
}) => {
    await openHome(page);
    await chip(page, "разработчик").click();
    await chip(page, "продукты").click();
    await search(page).fill("сонаркуб");
    await expect.poll(() => params(page)).toEqual({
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
    await expect.poll(() => params(page)).toEqual(filters);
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

test("Граф пересчитывает видимые инструменты и связи при отборе", async ({ page }) => {
    await page.route(/\/data\.js\?/, async (route) => {
        const response = await route.fetch();
        await route.fulfill({
            response,
            body: (await response.text()) + `
                const sample = window.LANDSCAPE.items.find((item) => !item.hidden);
                window.LANDSCAPE.items = [
                    { ...sample, name: "Я", roles: ["разработчик"], analogs: ["A"], depends: [] },
                    { ...sample, name: "A", roles: ["администратор"], analogs: ["Я"], depends: [] },
                ];`,
        });
    });
    await page.goto(new URL("graph.html", home).href);
    const hint = page.locator("#graph-hint");
    await expect(hint).toHaveText("2 инструмента · 1 связь · 0 без связей");
    const filters = page.locator("#graph-filters");
    await filters.getByRole("button", { name: "разработчик", exact: true }).click();
    await expect(hint).toHaveText("1 инструмент · 0 связей · 1 без связей");
    await filters.getByRole("button", { name: "Сбросить ✕", exact: true }).click();
    await expect(hint).toHaveText("2 инструмента · 1 связь · 0 без связей");
});

const pathRole = (page, name) =>
    page.locator("#path-tabs").getByRole("button", { name, exact: true });
const pathCard = (page, name) =>
    page.locator(".path-card").filter({
        has: page.locator(".card__name").getByText(name, { exact: true }),
    });

test("Путь переносит роли с карты и обратно", async ({ page }) => {
    await openHome(page);
    await chip(page, "разработчик").click();
    await page.getByRole("banner").getByRole("button", { name: "Меню" }).click();
    await page
        .getByRole("navigation", { name: "Меню" })
        .getByRole("link", { name: "Путь", exact: true })
        .click();

    const developer = pathRole(page, "разработчик");
    const administrator = pathRole(page, "администратор");
    await expect(developer).toHaveAttribute("aria-pressed", "true");
    await expect(administrator).toHaveAttribute("aria-pressed", "false");
    await expect(pathCard(page, "SonarQube")).toBeVisible();
    await expect(pathCard(page, "PostgreSQL")).toHaveCount(0);
    await expect(pathCard(page, "Review Board")).toHaveCount(0);

    await administrator.click();
    await expect(administrator).toHaveAttribute("aria-pressed", "true");
    await expect(pathCard(page, "PostgreSQL")).toBeVisible();
    await expect(pathCard(page, "SonarQube")).toBeVisible();
    expect(params(page).role.split(",").sort()).toEqual(
        ["администратор", "разработчик"],
    );

    await developer.click();
    await expect(pathCard(page, "SonarQube")).toHaveCount(0);
    await page.goto(home);
    await expect(chip(page, "администратор")).toHaveAttribute(
        "aria-pressed",
        "true",
    );
    await expect(card(page, "PostgreSQL")).toBeVisible();
    await expect(card(page, "SonarQube")).toHaveCount(0);
});

test("Путь считает освоенные аналоги одним пунктом и сохраняет прогресс", async ({
    page,
}) => {
    const url = new URL("path.html", home);
    url.searchParams.set("role", "разработчик");
    await openHome(page, url.href, { role: ["администратор"] });

    await expect(pathRole(page, "разработчик")).toHaveAttribute(
        "aria-pressed",
        "true",
    );
    await expect(pathRole(page, "администратор")).toHaveAttribute(
        "aria-pressed",
        "false",
    );
    const github = pathCard(page, "GitHub Actions");
    const gitlab = pathCard(page, "Gitlab CI");
    const choice = page.locator(".path-choicegrp").filter({ has: github });
    const githubKnown = github.getByRole("checkbox");
    const gitlabKnown = gitlab.getByRole("checkbox");
    const progress = page.locator("#path-done");
    await expect(progress).toHaveText(/^0 из \d+$/);
    const total = (await progress.textContent()).split(" из ")[1];

    await expect(choice.locator(".path-choice")).toHaveText("На выбор");
    await expect(choice.getByText("Gitlab CI", { exact: true })).toBeVisible();
    await githubKnown.check();
    await expect(progress).toHaveText(`1 из ${total}`);
    await expect(page.getByRole("dialog")).toBeHidden();
    await gitlabKnown.check();
    await expect(progress).toHaveText(`1 из ${total}`);

    await page.reload();
    await expect(githubKnown).toBeChecked();
    await expect(gitlabKnown).toBeChecked();
    await expect(progress).toHaveText(`1 из ${total}`);
    await githubKnown.uncheck();
    await expect(progress).toHaveText(`1 из ${total}`);

    await gitlab.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Gitlab CI" })).toBeVisible();
    await dialog.getByRole("button", { name: "Закрыть" }).click();

    const reset = page.getByRole("button", { name: "сбросить", exact: true });
    page.once("dialog", (confirmation) => confirmation.dismiss());
    await reset.click();
    await expect(gitlabKnown).toBeChecked();
    page.once("dialog", (confirmation) => confirmation.accept());
    await reset.click();
    await expect(progress).toHaveText(`0 из ${total}`);
    await expect(gitlabKnown).not.toBeChecked();
    await expect(reset).toBeHidden();

    await pathRole(page, "разработчик").click();
    await expect(pathCard(page, "SonarQube")).toBeVisible();
    await expect(pathCard(page, "PostgreSQL")).toBeVisible();
    expect(params(page)).not.toHaveProperty("role");
});

test("Онбординг применяет отборы и продолжает их знакомством с видами", async ({
    page,
}) => {
    await page.addInitScript(() =>
        globalThis.localStorage.setItem("landscapeAnalytics", "deny"),
    );
    await page.goto(home);
    const roleTip = page.getByRole("dialog", { name: "Какая у тебя роль?" });
    const role = roleTip.getByRole("button", { name: "разработчик", exact: true });
    const roleChip = chip(page, "разработчик");
    await expect(role).toBeFocused();
    await roleChip.click();
    await expect(role).toHaveAttribute("aria-pressed", "true");
    await roleChip.click();
    await expect(role).toHaveAttribute("aria-pressed", "false");
    await role.click();

    const contextTip = page.getByRole("dialog", { name: "Где работаешь?" });
    await contextTip.getByRole("button", { name: "продукты", exact: true }).click();
    await expect(contextTip).toBeHidden();
    await expect.poll(() => params(page)).toEqual({
        role: "разработчик",
        context: "продукты",
    });
    await expect(roleChip).toBeFocused();

    await page.reload();
    const views = page.getByRole("dialog", { name: "Это не единственный вид" });
    await expect(views).toContainText("«Путь», «Схема» и «Граф»");
    await expect(views.getByRole("button", { name: "Понятно!" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(views).toBeHidden();
    await page.reload();
    await expect(page.locator(".onb")).toHaveCount(0);
    await expect(roleChip).toHaveAttribute("aria-pressed", "true");
});

test("Онбординг для нового посетителя не открывается на мобильном", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() =>
        globalThis.localStorage.setItem("landscapeAnalytics", "deny"),
    );
    await page.goto(home);
    await expect(card(page, "SonarQube")).toBeVisible();
    await expect(page.locator(".onb")).toHaveCount(0);
});

test("После зума и перетаскивания граф открывает карточку выбранного узла", async ({
    page,
}) => {
    await page.setViewportSize({ width: 1440, height: 1080 });
    await page.route(/\/data\.js\?/, async (route) => {
        const response = await route.fetch();
        await route.fulfill({
            response,
            body: (await response.text()) + `
                window.LANDSCAPE.items = ["SonarQube", "PostgreSQL"].map((name) => ({
                    ...window.LANDSCAPE.items.find((item) => item.name === name),
                    logo: null, analogs: [], depends: [],
                }));`,
        });
    });
    await page.addInitScript(() => {
        globalThis.localStorage.setItem("landscapeAnalytics", "deny");
        const prototype = globalThis.CanvasRenderingContext2D.prototype;
        const { clearRect, arc } = prototype;
        globalThis.testGraphCircles = [];
        prototype.clearRect = function (...args) {
            if (this.canvas.id === "graph") globalThis.testGraphCircles = [];
            return clearRect.apply(this, args);
        };
        prototype.arc = function (x, y, radius, ...rest) {
            if (this.canvas.id === "graph") {
                const matrix = this.getTransform();
                const dpr = globalThis.devicePixelRatio || 1;
                globalThis.testGraphCircles.push({
                    x: (matrix.a * x + matrix.e) / dpr,
                    y: (matrix.d * y + matrix.f) / dpr,
                    radius: matrix.a * radius / dpr,
                });
            }
            return arc.call(this, x, y, radius, ...rest);
        };
    });
    await page.goto(new URL("graph.html", home).href);
    const canvas = page.locator("#graph");
    const dialog = page.getByRole("dialog");
    const circles = () => page.evaluate(() => globalThis.testGraphCircles);
    await expect.poll(async () => (await circles()).length).toBe(2);

    const center = async (index) => {
        const bounds = await canvas.boundingBox();
        const point = (await circles())[index];
        return { x: bounds.x + point.x, y: bounds.y + point.y };
    };

    await test.step("Масштабируем граф вокруг PostgreSQL", async () => {
        const original = (await circles())[1].radius;
        const start = await center(1);
        await page.mouse.move(start.x, start.y);
        await page.mouse.wheel(0, -180);
        await expect.poll(async () => (await circles())[1]?.radius).toBeGreaterThan(original);
    });
    await test.step("Перетаскиваем узел без открытия карточки", async () => {
        const start = await center(1);
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(start.x + 55, start.y + 35, { steps: 8 });
        await expect.poll(async () => (await center(1)).x).toBeGreaterThan(start.x + 35);
        await page.mouse.up();
        await expect(dialog).toBeHidden();
    });
    await test.step("Клик по новому месту открывает именно PostgreSQL", async () => {
        const moved = await center(1);
        await page.mouse.click(moved.x, moved.y);
        await expect(dialog.getByRole("heading", { name: "PostgreSQL", exact: true })).toBeVisible();
    });
});

test("Показатели опроса закрепляются по клику и закрываются при нажатии мимо", async ({
    page,
}) => {
    await openHome(page, home + "?tool=unica");
    const toggle = page.getByRole("button", { name: "Показатели опроса" });
    const stats = page.locator("#detail-survey-stats");
    await toggle.hover();
    await expect(stats).toBeVisible();
    await toggle.click();
    await page.getByRole("heading", { name: "Unica", exact: true }).hover();
    await expect(stats).toBeVisible();
    await page.getByRole("heading", { name: "Unica", exact: true }).click();
    await expect(stats).toBeHidden();
});

test.describe("Модалка на телефоне", () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 650 } });

    test("Тап по полосе открывает показатели опроса", async ({ page }) => {
        await openHome(page, home + "?tool=unica");
        const toggle = page.getByRole("button", { name: "Показатели опроса" });
        const stats = page.locator("#detail-survey-stats");
        await expect(stats).toBeHidden();
        await toggle.tap();
        await expect(toggle).toHaveAttribute("aria-expanded", "true");
        await expect(stats).toContainText("Работали");
        await expect(stats).toBeInViewport({ ratio: 1 });
        await toggle.tap();
        await expect(stats).toBeHidden();
        await toggle.tap();
        await page.getByRole("heading", { name: "Unica", exact: true }).tap();
        await expect(stats).toBeHidden();
    });
});

test("Схема сохраняет перестановки и откатывает прерванный жест", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(() =>
        globalThis.localStorage.setItem("landscapeAnalytics", "deny"),
    );
    await page.goto(new URL("scheme.html", home).href);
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
