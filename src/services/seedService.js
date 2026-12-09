import { getZoneById } from "../config/zones.js";

const SEED_ITEMS = Object.freeze([
  {
    id: "F-01", polarity: "FOUND", title: "Matte Black Wireless Earbuds Case",
    category: "Electronics", tags: ["matte black", "wireless", "earbuds", "case"],
    publicSummary: "Matte black wireless earbuds case found near the Central Library.",
    rawDescription: "Matte black wireless earbuds case found near the Central Library.",
    zoneId: "central-library-2f", minutesAgo: 150,
    hiddenTraits: ["green lightning sticker inside lid", "scuffed hinge", "USB-C dust plug"]
  },
  {
    id: "F-02", polarity: "FOUND", title: "Navy Canvas Backpack",
    category: "Bags", tags: ["navy", "canvas", "backpack"],
    publicSummary: "Navy canvas backpack found near Engineering Block B.",
    rawDescription: "Navy canvas backpack found near Engineering Block B.",
    zoneId: "engineering-block-b", minutesAgo: 24 * 60,
    hiddenTraits: ["orange zipper pull", "small stitched star inside"]
  },
  {
    id: "F-03", polarity: "FOUND", title: "Brown Leather Bifold Wallet",
    category: "Wallet/ID", tags: ["brown", "leather", "wallet"],
    publicSummary: "Brown leather bifold wallet found near the Main Cafeteria.",
    rawDescription: "Brown leather bifold wallet found near the Main Cafeteria.",
    zoneId: "main-cafeteria", minutesAgo: 35,
    hiddenTraits: ["metro card in back slot", "torn corner on ID window"]
  },
  {
    id: "F-04", polarity: "FOUND", title: "Silver Steel Water Bottle",
    category: "Bottle/Gear", tags: ["silver", "steel", "water", "bottle"],
    publicSummary: "Silver steel water bottle found near the Sports Complex.",
    rawDescription: "Silver steel water bottle found near the Sports Complex.",
    zoneId: "sports-complex", minutesAgo: 70,
    hiddenTraits: ["small crescent dent near base", "blue silicone ring under cap"]
  },
  {
    id: "F-05", polarity: "FOUND", title: "Keyring with Three Keys and Red Tag",
    category: "Keys", tags: ["keyring", "three keys", "red tag"],
    publicSummary: "A keyring with a red tag was found near the Main Gate.",
    rawDescription: "A keyring was found near the Main Gate.",
    zoneId: "main-gate", minutesAgo: 20 * 60,
    hiddenTraits: ["tiny brass key", "faded number on the red tag"]
  },
  {
    id: "F-06", polarity: "FOUND", title: "Transparent Rim Prescription Glasses",
    category: "Other", tags: ["transparent", "rim", "prescription", "glasses"],
    publicSummary: "Transparent-rim prescription glasses found in Lecture Hall 4.",
    rawDescription: "Transparent-rim prescription glasses found in Lecture Hall 4.",
    zoneId: "lecture-hall-4", minutesAgo: 48 * 60,
    hiddenTraits: ["loose screw on right arm", "small case hinge crack"]
  },
  {
    id: "L-02", polarity: "LOST", title: "Dark Blue College Backpack",
    category: "Bags", tags: ["dark blue", "college", "backpack"],
    publicSummary: "Dark blue college backpack reported missing near Engineering Block A.",
    rawDescription: "Dark blue college backpack reported missing near Engineering Block A.",
    zoneId: "engineering-block-a", minutesAgo: 4 * 60
  },
  {
    id: "L-03", polarity: "LOST", title: "Metallic Insulated Bottle (Dent on Base)",
    category: "Bottle/Gear", tags: ["metallic", "insulated", "bottle", "dent"],
    publicSummary: "Metallic insulated bottle reported missing near the Sports Complex.",
    rawDescription: "Metallic insulated bottle reported missing near the Sports Complex.",
    zoneId: "sports-complex", minutesAgo: 115
  },
  {
    id: "L-04", polarity: "LOST", title: "Hostel Room Keys on Lanyard",
    category: "Keys", tags: ["hostel", "room", "keys", "lanyard"],
    publicSummary: "Hostel room keys on a lanyard reported missing near Hostel Block C.",
    rawDescription: "Hostel room keys on a lanyard reported missing near Hostel Block C.",
    zoneId: "hostel-block-c", minutesAgo: 21 * 60
  },
  {
    id: "L-05", polarity: "LOST", title: "Scientific Calculator (Casio fx-991)",
    category: "Electronics", tags: ["scientific", "calculator", "Casio", "fx-991"],
    publicSummary: "A scientific calculator was reported missing near the Exam Hall.",
    rawDescription: "A scientific calculator was reported missing near the Exam Hall.",
    zoneId: "exam-hall", minutesAgo: 72 * 60
  }
]);

export async function seed(deps = {}, now = Date.now()) {
  const repository = deps.repository || deps.firestore;
  if (!repository) throw new TypeError("Seed repository is required.");
  await repository.deleteSeedData();
  for (const definition of SEED_ITEMS) {
    const zone = getZoneById(definition.zoneId);
    if (!zone) throw new Error("Seed zone configuration is incomplete.");
    const item = {
      id: definition.id,
      polarity: definition.polarity,
      reporterUid: definition.polarity === "FOUND" ? "user-meera" : "user-aarav",
      title: definition.title,
      category: definition.category,
      publicSummary: definition.publicSummary,
      rawDescription: definition.rawDescription,
      tags: definition.tags,
      zoneId: zone.id,
      zoneName: zone.label,
      coords: { lat: zone.lat, lng: zone.lng },
      eventTimestamp: now - definition.minutesAgo * 60 * 1000,
      hasImage: false,
      imageObjectPath: null,
      state: "Triaged",
      isSeed: true,
      createdAt: now,
      updatedAt: now
    };
    await repository.createItem(item);
    if (definition.polarity === "FOUND") {
      await repository.saveItemSecret(item.id, {
        hiddenTraits: definition.hiddenTraits,
        privateFinderNote: null,
        extractionSource: "seed",
        isSeed: true
      });
    }
  }

  const verifiedClaim = {
    id: "seed-claim-verified-F06",
    matchId: null,
    foundItemId: "F-06",
    lostItemId: null,
    claimantUid: "user-aarav",
    finderUid: "user-meera",
    state: "Verified",
    questions: [],
    attemptsUsed: 0,
    maxAttempts: 3,
    attemptHistory: [],
    pinAttempts: 0,
    pickupLocation: null,
    pickupWindow: null,
    isSeed: true,
    createdAt: now,
    updatedAt: now
  };
  const lockedClaim = {
    ...verifiedClaim,
    id: "seed-claim-locked-F03",
    foundItemId: "F-03",
    state: "Rejected_Locked",
    attemptsUsed: 3
  };
  await repository.saveClaim(verifiedClaim);
  await repository.saveClaim(lockedClaim);
  await repository.addAgentLog({
    agentName: "SeedService",
    action: "DEMO_SEEDED",
    itemId: null,
    claimId: null,
    usedGemini: false,
    summary: `Seeded ${SEED_ITEMS.length} demo items and 2 demo claims.`,
    createdAt: now,
    isSeed: true
  });
  return { seededCount: SEED_ITEMS.length };
}

export function createSeedService(deps) {
  return { seed: (now) => seed(deps, now) };
}

export const seedItems = SEED_ITEMS;
