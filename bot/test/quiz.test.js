"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");

// Проверяем боевую очередь. Тестовая колода уже используется в сценариях бота.
delete process.env.TEST_MODE;
const { L, ROLES, EXCLUDED, buildQueue, byName, nichePool, promoteMainstream } = require("../lib/quiz");
const role = "разработчик";

test("Очередь берёт только допустимые инструменты роли и чередует зрелость", () => {
    const expected = L.items.filter((item) =>
        item.roles.includes(role) &&
        item.maturity === "продвинутое" &&
        item.category !== "Сертификация" &&
        !EXCLUDED.includes(item.name),
    ).map((item) => item.name);
    const queue = buildQueue(role, []);
    const mainstream = [];
    let advanced = 0;
    let niche = 0;
    for (const name of queue) {
        const item = byName(name);
        assert.ok(item.roles.includes(role), name);
        assert.notEqual(item.category, "Сертификация");
        assert.ok(!EXCLUDED.includes(name), name);
        if (item.maturity === "нишевое") {
            assert.equal(advanced % 3, 0);
            assert.ok(advanced > 0);
            assert.ok(niche < advanced / 3);
            niche++;
        } else {
            assert.equal(item.maturity, "продвинутое");
            mainstream.push(name);
            advanced++;
        }
    }
    assert.ok(expected.length > 0 && niche > 0);
    assert.deepEqual(mainstream.sort(), expected.sort());
    assert.equal(new Set(queue).size, queue.length);
});

test("Очередь пропускает отвеченные инструменты и пуста для исчерпанной или неизвестной роли", () => {
    const asked = buildQueue(role, []).find((name) => byName(name).maturity === "продвинутое");
    assert.ok(asked);
    const remaining = buildQueue(role, [asked]);
    assert.ok(remaining.length > 0);
    assert.ok(!remaining.includes(asked));
    assert.deepEqual(buildQueue(role, L.items.filter((item) => item.roles.includes(role)).map((item) => item.name)), []);
    assert.deepEqual(buildQueue("несуществующая роль", []), []);
});

test("Нишевый пул учитывает пройденные роли и уже данные ответы", () => {
    const otherRole = ROLES.find((value) => value !== role);
    const initial = nichePool({ doneRoles: [role], answered: [] });
    assert.ok(initial.length > 0);
    const answered = [initial[0]];
    const pool = nichePool({ doneRoles: [role, otherRole], answered });
    assert.ok(!pool.includes(answered[0]));
    assert.ok(pool.some((name) => byName(name).roles.includes(otherRole) && !byName(name).roles.includes(role)));
    assert.ok(pool.every((name) => {
        const item = byName(name);
        return item.maturity === "нишевое" &&
            item.roles.some((value) => value === role || value === otherRole) &&
            !EXCLUDED.includes(name) && item.category !== "Сертификация";
    }));
    assert.deepEqual(nichePool({ doneRoles: [], answered }), []);
});

test("После трёх незнакомых инструментов поднимается только ближайший продвинутый", () => {
    const advanced = L.items.filter((item) => item.maturity === "продвинутое").slice(0, 2).map((item) => item.name);
    const niche = L.items.find((item) => item.maturity === "нишевое").name;
    const queue = [advanced[0], niche, advanced[1]];
    const state = { queue: [...queue], pos: 1, streak: 2 };
    promoteMainstream(state);
    assert.deepEqual(state.queue, queue);

    state.streak = 3;
    promoteMainstream(state);
    assert.deepEqual(state.queue, [advanced[0], advanced[1], niche]);
    assert.equal(state.pos, 1);

    state.pos = 2;
    promoteMainstream(state);
    assert.deepEqual(state.queue, [advanced[0], advanced[1], niche]);
});
