import "dotenv/config";
import mongoose from "mongoose";
import Redis from "ioredis";
import { demoTracks, generateDemoAudio } from "./demoAudio.js";

generateDemoAudio();
const schema = new mongoose.Schema(
  {
    title: String,
    artist: String,
    durationMs: Number,
    audioUrl: String,
    artworkUrl: String,
    sourceUrl: String,
    source: String,
    licence: String,
    attribution: String,
    genre: String,
    moods: [String],
    isActive: Boolean,
  },
  { timestamps: true },
);
const Track = mongoose.models.Track || mongoose.model("Track", schema);
await mongoose.connect(process.env.MONGO_URI);
await Track.updateMany(
  { title: "Midnight Signal", source: "Original generated audio" },
  { $set: { isActive: false } },
);
for (let i = 0; i < demoTracks.length; i++) {
  const t = demoTracks[i];
  await Track.updateOne(
    { title: t.title, source: "Original generated audio" },
    {
      $set: {
        ...t,
        durationMs: 36000,
        audioUrl: `/media/demo-${i + 1}.wav`,
        artworkUrl: `/media/artwork/demo-${i + 1}.svg`,
        sourceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
        source: "Original generated audio",
        licence: "CC0 1.0 Universal",
        attribution: "Original synthesized track generated locally by JamRoom",
        isActive: true,
      },
    },
    { upsert: true },
  );
}
const redis = new Redis(process.env.REDIS_URL);
let cursor = "0";
do {
  const [next, keys] = await redis.scan(
    cursor,
    "MATCH",
    "cache:tracks:*",
    "COUNT",
    100,
  );
  cursor = next;
  if (keys.length) await redis.del(...keys);
} while (cursor !== "0");
await redis.quit();
await mongoose.disconnect();
console.log(
  `Seeded ${demoTracks.length} original 36-second CC0 tracks across five genres.`,
);
