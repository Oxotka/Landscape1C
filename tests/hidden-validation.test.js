const assert = require("node:assert/strict");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const { validateCatalog, runValidation } = require("../scripts/validate");

const root = path.join(__dirname, "..");
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, "app/data.js"), "utf8"), context);
const original = JSON.parse(JSON.stringify(context.window.LANDSCAPE));

function validate(fields) {
    const { analogs, depends, hidden, hiddenReason, ...first } = original.items[0];
    const item = { ...first, logo: null, ...fields };
    const data = {
        updated: original.updated,
        categories: [item.category],
        blocks: [{ name: "Блок", categories: [item.category] }],
        axes: original.axes,
        items: [item],
    };
    return validateCatalog({
        app: path.join(root, "app"),
        data,
        survey: { tools: [{ name: item.name, july: false }] },
        source: "// Данные ландшафта технологий 1С.\n" +
            "window.LANDSCAPE = " + JSON.stringify(data, null, 2) + ";\n",
    });
}

for (const [name, fields] of [
    ["видимая карточка без флага", {}],
    ["явно видимая карточка", { hidden: false }],
    ["скрытая карточка с причиной", { hidden: true, hiddenReason: "Низкая узнаваемость по опросу" }],
]) {
    test(name, () => {
        assert.deepEqual(validate(fields), []);
    });
}

for (const [name, fields, message] of [
    ["строковый hidden", { hidden: "true" }, /hidden.*boolean/],
    ["числовой hidden", { hidden: 1 }, /hidden.*boolean/],
    ["null вместо флага", { hidden: null }, /hidden.*boolean/],
    ["причина отсутствует", { hidden: true }, /hiddenReason.*непустой строкой/],
    ["пустая причина", { hidden: true, hiddenReason: "" }, /hiddenReason.*непустой строкой/],
    ["причина из пробелов", { hidden: true, hiddenReason: " \t\n " }, /hiddenReason.*непустой строкой/],
    ["причина другого типа", { hidden: true, hiddenReason: 123 }, /hiddenReason.*непустой строкой/],
    ["причина у явно видимой карточки", { hidden: false, hiddenReason: "Причина" }, /hiddenReason.*hidden: true/],
    ["роль вне словаря", { roles: ["неизвестная роль"] }, /roles.*нет в axes.role/],
    ["неизвестная зависимость", { depends: ["Несуществующая карточка"] }, /depends ссылается на несуществующий/],
    ["отсутствующий логотип", { logo: "нет-такого-логотипа-009.svg" }, /нет файла logos/],
    ["причина без флага скрытия", { hiddenReason: "Причина" }, /hiddenReason.*hidden: true/],
]) {
    test(`отклоняет: ${name}`, () => {
        assert.match(validate(fields).join("\n"), message);
    });
}

test("Точка входа валидатора сообщает результат и ошибку чтения данных опроса", (t) => {
    const log = t.mock.method(console, "log", () => {});
    const error = t.mock.method(console, "error", () => {});
    assert.equal(runValidation(), 0);
    assert.match(log.mock.calls[0].arguments[0], /Данные валидны/);

    const app = fs.mkdtempSync(path.join(tmpdir(), "landscape-validation-"));
    t.after(() => fs.rmSync(app, { recursive: true, force: true }));
    fs.copyFileSync(path.join(root, "app/data.js"), path.join(app, "data.js"));
    fs.symlinkSync(path.join(root, "app/logos"), path.join(app, "logos"), "junction");
    assert.equal(runValidation(app), 1);
    assert.ok(error.mock.calls.some(({ arguments: [message] }) =>
        message.includes("отсутствует app/survey2026.js"),
    ));
});
