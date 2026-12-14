import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { createLiveSession } from "./live.js";

async function flushUntil(check) {
  for (let i = 0; i < 30; i += 1) {
    if (check()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error("condition was not met");
}

test("live session retries when offline, reconnects after a drop, and stops cleanly", async () => {
  const statuses = [];
  const gifts = [];
  const delays = [];
  const conns = [];
  const seenUsers = [];
  let calls = 0;

  const session = createLiveSession({
    connectTimeoutMs: 0,
    sleep: async (ms) => {
      delays.push(ms);
    },
    log() {},
    warn() {},
    onStatus(status) {
      statuses.push(status);
    },
    onGift(data) {
      gifts.push(data);
    },
    getOptions: () => ({ apiKey: "secret-key" }),
    factory(username, options) {
      calls += 1;
      seenUsers.push(username);
      assert.equal(options.apiKey, "secret-key");
      assert.equal(options.processInitialData, false);
      const conn = new EventEmitter();
      conn.connect = async () => {
        if (calls === 1) {
          const err = new Error("User is offline");
          err.name = "UserOfflineError";
          throw err;
        }
        return { roomId: "555" };
      };
      conn.disconnect = async () => {
        conn.closed = true;
      };
      conns.push(conn);
      return conn;
    },
  });

  await session.start("https://www.tiktok.com/@Cool.User/live");
  await flushUntil(() => statuses.at(-1)?.state === "live");
  assert.deepEqual(seenUsers, ["Cool.User", "Cool.User"]);
  assert.equal(delays[0], 20000);
  assert.equal(statuses.some((status) => status.state === "waiting"), true);
  assert.match(statuses.find((status) => status.state === "waiting").detail, /not live yet/i);
  assert.equal(statuses.at(-1).roomId, "555");

  conns[1].emit("gift", { giftId: 1 });
  assert.equal(gifts.length, 1);

  conns[1].emit("disconnected");
  await flushUntil(() => conns.length === 3 && statuses.at(-1)?.state === "live");
  assert.equal(delays.at(-1), 2000);

  await session.stop();
  assert.equal(statuses.at(-1).state, "idle");
  conns[2].emit("disconnected");
  conns[2].emit("gift", { giftId: 2 });
  await flushUntil(() => true);
  assert.equal(conns.length, 3);
  assert.equal(gifts.length, 1);
});
