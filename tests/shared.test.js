const assert = require("node:assert/strict");
const { test } = require("node:test");

global.window = {};
require("../app/shared.js");
const { groupBySub, renderSchemeAssets, slugOf, sortItems, surveyOf } = global.window.LandscapeUI;
const filters = global.window.LandscapeFilters;

function useStorage(t, stored) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const values = new Map([["landscapeFilters", stored]]);
    Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: {
            getItem: (key) => values.get(key) ?? null,
            setItem: (key, value) => values.set(key, value),
        },
    });
    t.after(() => {
        if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
        else delete globalThis.localStorage;
    });
    return values;
}

test("Изменение и очистка роли сохраняют остальные отборы и поиск", (t) => {
    const original = {
        role: ["разработчик"],
        context: ["инхаус"],
        maturity: ["базовое"],
        origin: [],
        license: [],
        availability: [],
        q: "сонаркуб",
    };
    const storage = useStorage(t, JSON.stringify(original));

    filters.patch({ role: ["администратор"] });
    assert.deepEqual(filters.read(), { ...original, role: ["администратор"] });

    filters.patch({ role: [] });
    assert.deepEqual(JSON.parse(storage.get("landscapeFilters")), { ...original, role: [] });
});

test("Повреждённое хранилище открывает карту без отборов и принимает новые", (t) => {
    const storage = useStorage(t, "{");
    const empty = { role: [], context: [], maturity: [], origin: [], license: [], availability: [], q: "" };
    assert.deepEqual(filters.read(), empty);

    filters.patch({ role: ["аналитик"] });
    assert.deepEqual(filters.read(), { ...empty, role: ["аналитик"] });

    storage.set("landscapeFilters", '{"role":"аналитик","context":["проекты"],"q":42}');
    assert.deepEqual(filters.read(), { ...empty, context: ["проекты"] });
});

test("Метрики опроса учитывают собственные знаменатели и порог в три ответа", (t) => {
    assert.equal(surveyOf("нет данных"), null);
    t.after(() => delete global.window.SURVEY);
    global.window.SURVEY = {
        tools: [
            { name: "Два ответа", cells: [[0, 0, 0, 1, 1, 0, 1, 0, 1, 0]] },
            { name: "Три ответа", july: true, cells: [[0, 0, 0, 1, 1, 1, 0, 0, 0, 0]] },
            {
                name: "Два среза",
                cells: [
                    [0, 0, 0, 4, 3, 1, 2, 1, 1, 1],
                    [1, 0, 1, 2, 2, 3, 1, 0, 0, 1],
                ],
            },
        ],
    };

    assert.deepEqual(surveyOf("Два ответа"), {
        n: 2, source: "Опрос 2026", known: null, used: null,
        loyal: null, loyalN: 1, want: null, wantN: 1,
    });
    assert.deepEqual(surveyOf("Три ответа"), {
        n: 3, source: "Июль 2026", known: 67, used: 33,
        loyal: null, loyalN: 0, want: null, wantN: 0,
    });
    assert.deepEqual(surveyOf("Два среза"), {
        n: 15, source: "Опрос 2026", known: 73, used: 40,
        loyal: 75, loyalN: 4, want: 33, wantN: 3,
    });
    assert.equal(surveyOf("нет такого инструмента"), null);
});

test("Слаг карточки отбрасывает крайние разделители и хранит внутренние", () => {
    assert.equal(slugOf("--- Схема / 1С ---"), "shema-1s");
    assert.equal(slugOf("SonarQube"), "sonarqube");
    assert.equal(slugOf("..."), "");
});

test("Карта и схема сортируют карточки по доступности, зрелости, происхождению, лицензии и названию", () => {
    const base = {
        availability: "доступен",
        maturity: "базовое",
        origin: "отечественное",
        license: "open-source",
    };
    const cards = [
        { ...base, name: "А 1", availability: "ограничен" },
        { ...base, name: "А 2", maturity: "продвинутое" },
        { ...base, name: "А 3", origin: "зарубежное" },
        { ...base, name: "А 4", license: "бесплатное" },
        { ...base, name: "Клиент 10" },
        { ...base, name: "Клиент 2" },
    ];
    assert.deepEqual(cards.sort(sortItems).map(({ name }) => name), [
        "Клиент 2", "Клиент 10", "А 4", "А 3", "А 2", "А 1",
    ]);
});

test("Карточки без подкатегории выводятся первыми, остальные группы сохраняют порядок", () => {
    const first = { name: "Первый", subcategory: "Плагины" };
    const second = { name: "Второй", subcategory: "Анализ" };
    const ungrouped = { name: "Без подкатегории" };
    const last = { name: "Третий", subcategory: "Плагины" };
    assert.deepEqual(groupBySub([first, second, ungrouped, last]), [
        { sub: "", items: [ungrouped] },
        { sub: "Плагины", items: [first, last] },
        { sub: "Анализ", items: [second] },
    ]);
});

test("Сбой шрифтов не отменяет первый проход или отрисовку логотипов", async (t) => {
    const error = new Error("fonts unavailable");
    const log = t.mock.method(console, "error", () => {});
    const render = t.mock.fn();
    await renderSchemeAssets(Promise.reject(error), Promise.resolve(), render);
    assert.equal(render.mock.callCount(), 2);
    assert.deepEqual(log.mock.calls.map((call) => call.arguments), [["Шрифты схемы:", error]]);
});

test("Сбои логотипов и отрисовки схемы обрабатываются раздельно", async (t) => {
    const logoError = new Error("logos unavailable");
    const renderError = new Error("render failed");
    const log = t.mock.method(console, "error", () => {});
    const render = t.mock.fn(() => {
        throw renderError;
    });
    await renderSchemeAssets(undefined, Promise.reject(logoError), render);
    assert.equal(render.mock.callCount(), 1);
    assert.deepEqual(log.mock.calls.map((call) => call.arguments), [
        ["Логотипы схемы:", logoError],
        ["Отрисовка схемы:", renderError],
    ]);
});
