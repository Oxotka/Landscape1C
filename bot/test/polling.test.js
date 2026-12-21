"use strict";
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { setupTestEnv, cleanupTestEnv } = require("./helpers/testEnv");

test("Telegram восстанавливает опрос после сетевого сбоя и сохраняет ответы один раз", (t) => {
    const fixture = `polling-${process.pid}`;
    setupTestEnv(fixture);
    t.after(() => cleanupTestEnv(fixture));
    const bot = join(__dirname, "..");
    const env = { ...process.env, EPOCH: "polling-test", CLOSED: "" };
    const result = spawnSync(process.execPath, [
        "--require", join(__dirname, "helpers/pollingFixture.js"), join(bot, "bot.js"),
    ], { env, encoding: "utf8", timeout: 10000 });

    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /poll: test: временный сбой сети/);
    assert.deepEqual(JSON.parse(result.stdout.trim().split("\n").at(-1)), [0, 42, 42, 44]);
    const journal = readFileSync(join(bot, env.ANSWERS_FILE), "utf8").trim()
        .split("\n").map((line) => JSON.parse(line));
    assert.deepEqual(journal.map(({ tool, answer }) => [tool, answer]), [
        ["SonarQube", "не знаю"],
        ["GitHub Actions", "не знаю"],
    ]);
    const saved = JSON.parse(readFileSync(join(bot, env.STATE_FILE), "utf8"))[101];
    assert.equal(saved.step, "quiz");
    assert.equal(saved.pos, 2);
    assert.deepEqual(saved.answered, ["SonarQube", "GitHub Actions"]);
});
