export const PEOPLE = [
  { userId: "demo-layla", uniqueId: "layla.dxb", nickname: "Layla", avatarUrl: "/avatars/layla.svg" },
  { userId: "demo-omar", uniqueId: "omar.ae", nickname: "Omar", avatarUrl: "/avatars/omar.svg" },
  { userId: "demo-noor", uniqueId: "noor.stars", nickname: "Noor", avatarUrl: "/avatars/noor.svg" },
  { userId: "demo-zaid", uniqueId: "zaid.live", nickname: "Zaid", avatarUrl: "/avatars/zaid.svg" },
  { userId: "demo-maya", uniqueId: "maya.q", nickname: "Maya", avatarUrl: "/avatars/maya.svg" },
  { userId: "demo-rafi", uniqueId: "rafi.am", nickname: "Rafi", avatarUrl: "/avatars/rafi.svg" },
];

export const DEMO_SCRIPTS = ["likes", "coin", "rose", "big", "vip", "streak", "page"];

function rawGift(person, fields) {
  return {
    demo: true,
    user: {
      userId: person.userId,
      uniqueId: person.uniqueId,
      nickname: person.nickname,
      avatarLarger: { urlList: [person.avatarUrl] },
    },
    giftId: fields.giftId || fields.giftName,
    gift: {
      name: fields.giftName,
      diamondCount: fields.coins,
      type: fields.giftType ?? 0,
    },
    repeatCount: fields.repeatCount ?? 1,
    repeatEnd: fields.repeatEnd ?? 1,
    groupId: fields.groupId || "",
  };
}

export function demoScript(name, now = Date.now()) {
  const stamp = `${now}-${Math.random().toString(36).slice(2, 8)}`;
  const [layla, omar, noor, zaid, maya] = PEOPLE;
  switch (name) {
    case "rose":
    case "coin":
      return [rawGift(layla, {
        giftName: "Rose",
        coins: 1,
        giftType: 1,
        repeatCount: 1,
        repeatEnd: 1,
        groupId: `demo-rose-${stamp}`,
        giftId: 5655,
      })];
    case "big":
      return [rawGift(noor, {
        giftName: "Doughnut",
        coins: 30,
        giftType: 0,
        groupId: `demo-big-${stamp}`,
      })];
    case "vip":
      return [rawGift(maya, {
        giftName: "Galaxy",
        coins: 100,
        giftType: 0,
        groupId: `demo-vip-${stamp}`,
      })];
    case "streak": {
      const groupId = `demo-streak-${stamp}`;
      return [1, 2, 3, 4, 5].map((count) => rawGift(layla, {
        giftName: "Rose",
        coins: 1,
        giftType: 1,
        repeatCount: count,
        repeatEnd: count === 5 ? 1 : 0,
        groupId,
        giftId: 5655,
      }));
    }
    case "page":
      return [layla, omar, noor, zaid].map((person, index) => rawGift(person, {
        giftName: "Rose",
        coins: 1,
        giftType: 1,
        repeatCount: 1,
        repeatEnd: 1,
        groupId: `demo-page-${stamp}-${index}`,
        giftId: 5655,
      }));
    default:
      return null;
  }
}
