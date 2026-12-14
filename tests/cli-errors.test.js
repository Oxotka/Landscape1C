const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");

function run(t, entry, preload, args = [], env = {}) {
    const directory = mkdtempSync(join(tmpdir(), "landscape-cli-"));
    t.after(() => rmSync(directory, { force: true, recursive: true }));
    const script = join(directory, "preload.cjs");
    writeFileSync(script, preload);
    return spawnSync(
        process.execPath,
        ["--unhandled-rejections=warn", "--require", script, require.resolve(entry), ...args],
        { env: { ...process.env, ...env }, encoding: "utf8", timeout: 5000 },
    );
}

function telegramStub(method) {
    return `require.cache[${JSON.stringify(require.resolve("../bot/lib/telegram"))}] = {
        exports: { ${method} },
    };`;
}

test("Сбой запуска Telegram-бота возвращает код 1", (t) => {
    const result = run(t, "../bot/bot", telegramStub(
        'setupCommands() { throw new Error("transport startup failed"); }',
    ), [], {
        PLATFORM: "telegram",
        STATE_FILE: "test/tmp/cli-startup-state.json",
        ANSWERS_FILE: "test/tmp/cli-startup-answers.jsonl",
    });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Запуск бота:.*transport startup failed/);
});

test("Ошибка записи итогов напоминаний возвращает код 1", (t) => {
    const directory = mkdtempSync(join(tmpdir(), "landscape-remind-"));
    t.after(() => rmSync(directory, { force: true, recursive: true }));
    const result = run(t, "../bot/remind", telegramStub(
        'broadcast() { throw new Error("unexpected send"); }',
    ), [
        "--yes", "--state", join(directory, "absent-state.json"),
        "--reminders", join(directory, "absent", "reminders.json"),
    ], { CUTOFF_DATE: "" });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Напоминания:.*ENOENT/);
});

test("Отказ API при обновлении метрик возвращает код 1", (t) => {
    const result = run(t, "../scripts/repostats", 'global.fetch = async () => { throw new Error("API unavailable"); };', [], {
        GITHUB_TOKEN: "test-token",
    });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Метрики репозиториев:.*API unavailable/);
});

test("Сбой вывода прогресса проверки ссылок возвращает код 1", (t) => {
    const result = run(t, "../scripts/linkcheck", `
        global.fetch = async () => ({ ok: true });
        const write = process.stdout.write.bind(process.stdout);
        process.stdout.write = (text, ...args) => {
            if (typeof text === "string" && text.charCodeAt(0) === 13) {
                throw new Error("progress unavailable");
            }
            return write(text, ...args);
        };
    `);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Проверка ссылок:.*progress unavailable/);
});
