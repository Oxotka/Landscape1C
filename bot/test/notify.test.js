const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");

test("Рассылка завершает CLI с ошибкой только при сбоях отправки", (t) => {
    const directory = mkdtempSync(join(tmpdir(), "landscape-notify-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const state = join(directory, "state.json");
    const preload = join(directory, "transport.cjs");
    const transport = require.resolve("../lib/telegram");
    writeFileSync(preload, `
        require.cache[${JSON.stringify(transport)}] = { exports: {
            async broadcast(chat) {
                if (chat === 2) throw new Error("bot was blocked");
                if (chat === 3) throw new Error("service unavailable");
            }
        }};
    `);
    const run = (chats) => {
        writeFileSync(state, JSON.stringify(chats));
        return spawnSync(process.execPath, [
            "--require", preload, require.resolve("../notify"),
            "--state", state, "--yes", "Тестовое сообщение",
        ], { encoding: "utf8" });
    };

    const completed = run({ 1: {}, 2: {} });
    assert.equal(completed.status, 0, completed.stderr);
    assert.match(completed.stdout, /Отправлено: 1, недоступны \(блок\/удален\): 1, ошибки: 0/);

    const failed = run({ 1: {}, 2: {}, 3: {} });
    assert.equal(failed.status, 1, failed.stderr);
    assert.match(failed.stdout, /Отправлено: 1, недоступны \(блок\/удален\): 1, ошибки: 1/);
    assert.match(failed.stderr, /service unavailable/);
});
