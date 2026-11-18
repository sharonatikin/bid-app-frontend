// Demo data for local testing. Only reachable through /api/dev/reset (ALLOW_DEV_ENDPOINTS=true).
import sharp from 'sharp';
import { connect } from './db';
import { dropAllImages, storeImage } from './images';
import { resetRateLimits } from './rate';
import { Ad, allModels, Bid, Counter, User } from './models';

export const SEED_PHONES = {
  asha: '919800000001', kiran: '919800000002', dev: '919800000003', // buyers
  ravi: '919800000004', meena: '919800000005', // sellers (have chatted with the bot, so they get free-form WhatsApp updates)
} as const;

/** A coloured picture with simple shapes (no text, so it renders anywhere). Stands in for a seller's photo. */
function picture(hue: number, shape: number) {
  const shapes = [
    `<rect x='540' y='400' width='520' height='400' rx='36' fill='hsl(${hue} 45% 38%)' fill-opacity='.85'/><circle cx='800' cy='600' r='130' fill='white' fill-opacity='.85'/>`,
    `<circle cx='620' cy='620' r='200' fill='hsl(${hue} 45% 38%)' fill-opacity='.85'/><circle cx='1000' cy='620' r='200' fill='white' fill-opacity='.8'/>`,
    `<polygon points='800,340 1100,860 500,860' fill='hsl(${hue} 45% 38%)' fill-opacity='.85'/><circle cx='800' cy='650' r='70' fill='white' fill-opacity='.85'/>`,
  ];
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='1600' height='1200'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>` +
    `<stop offset='0' stop-color='hsl(${hue} 55% 80%)'/><stop offset='1' stop-color='hsl(${(hue + 45) % 360} 50% 60%)'/></linearGradient></defs>` +
    `<rect width='1600' height='1200' fill='url(#g)'/>${shapes[shape % 3]}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function resetAndSeed() {
  await connect();
  resetRateLimits();
  for (const m of allModels()) await (m as unknown as { deleteMany(f: object): Promise<unknown> }).deleteMany({});
  await dropAllImages();

  const now = Date.now();
  const mk = (phone: string, name: string, localityId: string, chatted: boolean) =>
    User.create({ phone, name, localityId, consentAt: new Date(), lastInboundAt: chatted ? new Date() : null });
  const [asha, kiran, dev, ravi, meena] = await Promise.all([
    mk(SEED_PHONES.asha, 'Asha', 'koramangala', false),
    mk(SEED_PHONES.kiran, 'Kiran', 'indiranagar', false),
    mk(SEED_PHONES.dev, 'Dev', 'hsr', false),
    mk(SEED_PHONES.ravi, 'Ravi', 'indiranagar', true),
    mk(SEED_PHONES.meena, 'Meena', 'koramangala', true),
  ]);

  const items: [string, string, number, number, string, number, number, string, number][] = [
    // title, description, min, max, locality, hue, photos, seller key, hours ago
    ['Wooden study desk, 120 cm', 'Solid sheesham wood with two drawers. A few ring marks on the top, otherwise sturdy. Buyer collects; it dismantles in 10 minutes.', 4000, 4500, 'koramangala', 30, 3, 'ravi', 5],
    ['Hero road bike, 21-speed', 'Serviced last month, new tyres and brake pads. Great for commuting. Small dent on the mudguard.', 8000, 9000, 'indiranagar', 200, 2, 'ravi', 9],
    ['Samsung 43" Smart TV', 'Two years old, remote and wall mount included. Works perfectly, no dead pixels.', 16000, 18500, 'hsr', 260, 2, 'meena', 20],
    ['Yamaha F310 acoustic guitar', 'Comes with gig bag, capo and two spare sets of strings. Light scratches on the back.', 5500, 6500, 'jayanagar', 15, 2, 'meena', 30],
    ['3-seater fabric sofa', 'Grey fabric, washable covers. Very comfortable, selling because we are moving. Needs a tempo to carry.', 7000, 9000, 'jpnagar', 190, 3, 'meena', 52],
    ['iPhone 12, 128 GB, blue', 'Used for 2 years, battery health 86%. Small scratch on the back. Box and charger included.', 26000, 28000, 'whitefield', 220, 2, 'ravi', 70],
    ['Prestige pressure cooker, 5 L', 'Hardly used, gasket replaced recently. Original lid and whistle.', 500, 600, 'koramangala', 45, 1, 'meena', 3],
    ['Engineering textbooks bundle (8)', 'First-year engineering books in good condition, a few pencil notes.', 800, 1000, 'indiranagar', 340, 2, 'ravi', 40],
  ];
  const sellers = { ravi, meena } as const;
  for (const [i, [title, description, minPrice, maxPrice, localityId, hue, n, who, hours]] of items.entries()) {
    const seller = sellers[who as keyof typeof sellers];
    const images = await Promise.all(
      Array.from({ length: n }, async (_, k) => storeImage(await picture((hue + k * 28) % 360, i + k), String(seller._id))),
    );
    await Ad.create({
      adId: i + 1, sellerId: seller._id, title, description, images, minPrice, maxPrice, localityId,
      status: 'active', createdAt: new Date(now - hours * 3_600_000),
    });
  }
  await Counter.create({ _id: 'ad', seq: items.length });

  const ads = await Ad.find({}).lean();
  const adByNo = new Map(ads.map((a) => [a.adId, a._id]));
  const buyers = { asha, kiran, dev };
  const bids: [number, keyof typeof buyers, number, number][] = [
    [7, 'kiran', 520, 2], // in range (min 500)
    [7, 'dev', 450, 1], // below the minimum: the seller never sees this
    [1, 'dev', 4200, 4], // in range
    [1, 'kiran', 3000, 3], // below
    [2, 'asha', 8200, 6], // in range  (Asha cannot tell this from the next one)
    [3, 'asha', 14000, 8], // below
    [3, 'kiran', 17000, 7], // in range
  ];
  for (const [no, who, amount, hours] of bids) {
    const t = new Date(now - hours * 3_600_000);
    await Bid.create({ adId: adByNo.get(no), buyerId: buyers[who]._id, amount, createdAt: t, updatedAt: t });
  }
  return { ok: true, phones: SEED_PHONES, ads: items.length };
}
