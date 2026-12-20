"use strict";
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const https = require("node:https");
const { test } = require("node:test");
const { setupTestEnv } = require("./helpers/testEnv");

setupTestEnv("transport");
process.env.BOT_TOKEN = "test-telegram";
process.env.MAX_BOT_TOKEN = "test-max";

const telegram = require("../lib/telegram");
const max = require("../lib/max");

function fakeResponses(t, replies) {
    const requests = [];
    t.mock.method(https, "request", (options, receive) => {
        const request = new EventEmitter();
        request.end = (body) => {
            requests.push({ ...options, body: body ? JSON.parse(body) : undefined });
            const reply = replies.shift();
            assert.ok(reply, "Неожиданный запрос");
            queueMicrotask(() => {
                if (reply instanceof Error) {
                    request.emit("error", reply);
                    return;
                }
                const response = new EventEmitter();
                response.statusCode = reply.status ?? 200;
                receive(response);
                if (reply.body !== undefined) response.emit("data", reply.body);
                response.emit("end");
            });
        };
        return request;
    });
    return requests;
}

const keyboard = [[{ text: "Продолжить", callback_data: "resume:" }]];

test("Telegram отправляет тихое сообщение и возвращает ошибку API", async (t) => {
    const requests = fakeResponses(t, [
        { body: '{"ok":true,"result":{"message_id":73}}' },
        { body: '{"ok":false,"description":"message not found"}' },
        { body: "{" },
        new Error("transport disconnected"),
    ]);
    const result = await telegram.send(101, "<b>Опрос</b>", keyboard);
    assert.equal(result.message_id, 73);
    assert.equal(requests[0].path, "/bottest-telegram/sendMessage");
    assert.deepEqual(requests[0].body, {
        chat_id: 101,
        text: "<b>Опрос</b>",
        parse_mode: "HTML",
        disable_notification: true,
        reply_markup: { inline_keyboard: keyboard },
    });
    await assert.rejects(telegram.editCard(101, 73, "Опрос", keyboard, false), /message not found/);
    await assert.rejects(telegram.answerCallback("test-id"), SyntaxError);
    assert.equal(await telegram.hideCard(101, 73), undefined);
    assert.equal(requests[3].path, "/bottest-telegram/deleteMessage");
});

test("MAX преобразует клавиатуру и сообщает о сбое API и транспорта", async (t) => {
    const requests = fakeResponses(t, [
        { body: '{"message":{"body":{"mid":"m.73"}}}' },
        { status: 403, body: '{"message":"forbidden"}' },
        { body: "{" },
        new Error("transport disconnected"),
        {},
    ]);
    assert.deepEqual(await max.send(101, "<b>Опрос</b>", keyboard), {
        message_id: "m.73",
    });
    assert.equal(requests[0].headers.Authorization, "test-max");
    assert.equal(requests[0].path, "/messages?chat_id=101");
    assert.deepEqual(requests[0].body, {
        text: "<b>Опрос</b>",
        format: "html",
        attachments: [{
            type: "inline_keyboard",
            payload: { buttons: [[{ type: "callback", text: "Продолжить", payload: "resume:" }]] },
        }],
        notify: false,
    });
    await assert.rejects(max.answerCallback("test-id"), { status: 403 });
    await assert.rejects(max.api("GET", "/me"), SyntaxError);
    await assert.rejects(max.api("GET", "/me"), /transport disconnected/);
    assert.deepEqual(await max.api("GET", "/me"), {});
});
