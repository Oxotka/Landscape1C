const assert = require("node:assert/strict");
const { test } = require("node:test");

test("Слаг карточки отбрасывает крайние разделители и хранит внутренние", () => {
    global.window = {};
    require("../app/shared.js");
    const { slugOf } = global.window.LandscapeUI;

    assert.equal(slugOf("--- Схема / 1С ---"), "shema-1s");
    assert.equal(slugOf("SonarQube"), "sonarqube");
    assert.equal(slugOf("..."), "");
});
