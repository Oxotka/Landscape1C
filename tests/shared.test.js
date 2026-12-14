const assert = require("node:assert/strict");
const { test } = require("node:test");

global.window = {};
require("../app/shared.js");
const { renderSchemeAssets, slugOf } = global.window.LandscapeUI;

test("Слаг карточки отбрасывает крайние разделители и хранит внутренние", () => {
    assert.equal(slugOf("--- Схема / 1С ---"), "shema-1s");
    assert.equal(slugOf("SonarQube"), "sonarqube");
    assert.equal(slugOf("..."), "");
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
