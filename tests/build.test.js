const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const {
    mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");

test("Сборка запускает все этапы тем же Node.js даже с пустым PATH", (t) => {
    const root = mkdtempSync(join(tmpdir(), "landscape-build-"));
    t.after(() => rmSync(root, { force: true, recursive: true }));
    const scripts = join(root, "scripts");
    const app = join(root, "app");
    const dist = join(root, "dist");
    for (const dir of [scripts, app, dist]) mkdirSync(dir);
    writeFileSync(join(app, "index.html"), "публичная страница");
    writeFileSync(join(app, "editor.html"), "локальный редактор");
    mkdirSync(join(app, "tools"));
    writeFileSync(join(app, "tools", "card.html"), "карточка");
    writeFileSync(join(dist, "obsolete.html"), "устаревшая страница");

    const names = ["survey-publish.js", "changes.js", "validate.js", "sitegen.js", "cachebust.js"];
    for (const name of names) {
        writeFileSync(
            join(scripts, name),
            'console.log(JSON.stringify([require("node:path").basename(__filename), ...process.argv.slice(2)]));',
        );
    }
    const result = spawnSync(process.execPath, [
        "-e", 'require(process.argv[1]).build(process.argv[2])', require.resolve("../scripts/build"), root,
    ], { env: { ...process.env, PATH: "" }, encoding: "utf8" });

    assert.equal(result.status, 0, result.stderr);
    const steps = result.stdout.trim().split("\n").slice(0, -1).map((line) => JSON.parse(line));
    assert.deepEqual(steps, names.map((name) => name === "changes.js" ? [name, "--if-available"] : [name]));
    assert.deepEqual(new Set(readdirSync(dist)), new Set(["index.html", "tools"]));
    assert.equal(readFileSync(join(dist, "index.html"), "utf8"), "публичная страница");
    assert.equal(readFileSync(join(dist, "tools", "card.html"), "utf8"), "карточка");
});
