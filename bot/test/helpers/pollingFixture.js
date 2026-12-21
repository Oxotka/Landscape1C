"use strict";
const { installFakeTelegram } = require("./fakeTransport");
const { state } = require("../../lib/store");

const chat = 101;
state[chat] = {
    epoch: process.env.EPOCH,
    step: "quiz",
    role: "разработчик",
    level: "опытный",
    context: "инхаус",
    block: "разработчик",
    queue: ["SonarQube", "GitHub Actions", "TurboConf"],
    answered: [],
    pos: 0,
    cardMsg: 50,
    anchorMsg: 100,
};
const fake = installFakeTelegram();
const offsets = [];
const callback = (updateId, card) => ({
    update_id: updateId,
    callback_query: {
        id: "cb" + updateId,
        data: "a:не знаю",
        message: { chat: { id: chat }, message_id: card },
    },
});

fake.api = async (method, { offset }) => {
    if (method !== "getUpdates") throw new Error("Неожиданный метод " + method);
    offsets.push(offset);
    switch (offsets.length) {
        case 1:
            return [callback(41, 50)];
        case 2:
            throw new Error("test: временный сбой сети");
        case 3:
            return [callback(42, 50), callback(43, state[chat].cardMsg)];
        default:
            return new Promise(() => {
                const end = setInterval(() => {
                    if (state[chat].pos !== 2 || state[chat].cardMsg !== 2) return;
                    clearInterval(end);
                    console.log(JSON.stringify(offsets));
                    process.exit(0);
                }, 10);
            });
    }
};
