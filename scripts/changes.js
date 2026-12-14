// Восстановить публичную историю карточек из полной истории Git.
// Запуск после правок каталога: node scripts/changes.js
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const ROOT = path.join(__dirname, "..");
const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
const fields = ["maturity", "roles", "contexts", "category", "subcategory", "license", "origin", "availability", "description", "why", "start", "homepage", "repo", "analogs", "depends", "hidden", "hiddenReason", "logo", "logoInvert"];
function readData(source, name) {
    const body = source.replace(/^(?:[ \t]*\/\/[^\n]*\n)*\s*/, "").trim();
    const assignment = body.match(/^window\.(LANDSCAPE(?:_CHANGES)?)\s*=\s*/);
    if (assignment?.[1] !== name) throw new Error(`Ожидалось присваивание window.${name}`);
    const data = body.slice(assignment[0].length).replace(/;$/, "");
    // У первых двух снимков были комментарии и ключи без кавычек.
    const json = data.replace(/("(?:[^"\\\r\n]|\\.)*")|\/\/[^\r\n]*|\b([a-zA-Z]\w*)(\s*:)/g,
        (_, string, key, colon) => string ?? (key ? `"${key}"${colon}` : ""),
    );
    return JSON.parse(json);
}
function equal(a, b) {
    const normalize = (v) => Array.isArray(v) && v.every((x) => typeof x === "string") ? v.toSorted((a, b) => a < b ? -1 : Number(a > b)) : v ?? null;
    return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
}
function collect(snapshots) {
    const events = new Map();
    let previous = new Map();
    for (const { date, items } of snapshots) {
        const current = new Map(items.map((item) => [item.name, item]));
        for (const [name, item] of current) {
            const old = previous.get(name);
            const eventDate = old ? date : item.added || date;
            const changes = old ? fields.filter((field) => !equal(old[field], item[field])).map((field) => ({ field, before: old[field] ?? null, after: item[field] ?? null })) : [];
            if (old && !changes.length) continue;
            const key = eventDate + "\n" + name;
            let event = events.get(key);
            if (!event) {
                event = { date: eventDate, name, type: old ? "updated" : "added", changes: [] };
                events.set(key, event);
            }
            if (event.type === "added") continue;
            for (const change of changes) {
                const existing = event.changes.find((c) => c.field === change.field);
                if (existing) existing.after = change.after;
                else event.changes.push(change);
            }
            event.changes = event.changes.filter((c) => !equal(c.before, c.after));
        }
        previous = current;
    }
    return [...events.values()].filter((e) => e.type === "added" || e.changes.length)
        .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, "ru", { numeric: true }));
}
function applyReasons(events, reasons) {
    const indexed = new Map(events.map((event) => [event.date + "\n" + event.name, event]));
    const seen = new Set();
    const omitted = new Set();
    for (const entry of reasons) {
        const key = [entry.date, entry.name, entry.field].join("\n");
        if (seen.has(key)) throw new Error(`Повтор причины: ${entry.date} / ${entry.name} / ${entry.field}`);
        seen.add(key);
        const event = indexed.get(entry.date + "\n" + entry.name);
        const change = event?.changes.find((item) => item.field === entry.field);
        if (entry.omit === true) {
            if (!change || typeof entry.source !== "string" || !entry.source.trim()) {
                throw new Error(`Некорректное исключение: ${entry.date} / ${entry.name} / ${entry.field}`);
            }
            omitted.add(entry.date + "\n" + entry.name);
            continue;
        }
        if (!change || typeof entry.reason !== "string" || !entry.reason.trim() || typeof entry.source !== "string" || !entry.source.trim()) {
            throw new Error(`Некорректная причина: ${entry.date} / ${entry.name} / ${entry.field}`);
        }
        change.reason = entry.reason.trim();
    }
    return events.filter((event) => !omitted.has(event.date + "\n" + event.name));
}
function generateHistory(root, ifAvailable = false) {
    const gitInRoot = (...args) => git("-C", root, ...args);
    let inRepository = false;
    try {
        inRepository = gitInRoot("rev-parse", "--is-inside-work-tree").trim() === "true";
    } catch (error) {
        if (!ifAvailable) throw error;
    }
    if (!inRepository && ifAvailable) {
        if (!fs.existsSync(path.join(root, "app/changes.js"))) throw new Error("Нет сохраненной истории изменений");
        console.warn("Git недоступен: используется сохраненная история изменений");
        return;
    }
    if (gitInRoot("rev-parse", "--is-shallow-repository").trim() === "true") throw new Error("Нужна полная история Git: выполните git fetch --unshallow");
    const commits = gitInRoot("log", "--reverse", "--first-parent", "--format=%H %cs", "--", "app/data.js").trim().split("\n");
    const snapshots = commits.map((line) => {
        const [hash, date] = line.split(" ");
        return { date, items: readData(gitInRoot("show", `${hash}:app/data.js`), "LANDSCAPE").items };
    });
    // Незакоммиченные содержательные правки также видны в локальном прототипе.
    const current = readData(fs.readFileSync(path.join(root, "app/data.js"), "utf8"), "LANDSCAPE").items;
    if (JSON.stringify(current) !== JSON.stringify(snapshots.at(-1).items)) {
        const now = new Date();
        const date = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Moscow" });
        snapshots.push({ date, items: current });
    }
    const reasonsPath = path.join(root, "data/change-reasons.json");
    const reasons = fs.existsSync(reasonsPath) ? JSON.parse(fs.readFileSync(reasonsPath, "utf8")) : [];
    const events = applyReasons(collect(snapshots), reasons);
    const output = path.join(root, "app/changes.js");
    const saved = fs.existsSync(output)
        ? readData(fs.readFileSync(output, "utf8"), "LANDSCAPE_CHANGES")
        : undefined;
    if (JSON.stringify(saved) !== JSON.stringify(events)) {
        fs.writeFileSync(output, "// История карточек. Генератор: node scripts/changes.js\nwindow.LANDSCAPE_CHANGES = " + JSON.stringify(events, null, 2) + ";\n");
    }
    console.log(`История: ${events.length} событий из ${commits.length} версий каталога`);
}
if (require.main === module) generateHistory(ROOT, process.argv.includes("--if-available"));
module.exports = { collect, applyReasons, readData, generateHistory };
