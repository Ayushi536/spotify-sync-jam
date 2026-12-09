import "dotenv/config";
import express from "express";
import http from "node:http";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import fs from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Redis from "ioredis";
import cors from "cors";
import helmet from "helmet";
import { Server } from "socket.io";
import { z, ZodError } from "zod";
import { demoTracks, generateDemoAudio } from "./demoAudio.js";
generateDemoAudio();
for (const k of ["MONGO_URI", "JWT_SECRET", "REDIS_URL"])
  if (!process.env[k]) throw new Error("Set " + k + " in backend/.env");
const cfg = {
  port: Number(process.env.PORT || 5000),
  origin: process.env.CLIENT_URL || "http://localhost:5173",
  authMax: 5,
  apiMax: 100,
  socketMax: 20,
  playMax: 8,
  cacheTtl: 60,
  chatMax: 10,
  roomMaxMembers: Math.min(
    10000,
    Math.max(2, Math.floor(Number(process.env.ROOM_MAX_MEMBERS) || 100)),
  ),
};
const uploadDir = path.resolve(
  process.env.AUDIO_UPLOAD_DIR ||
    fileURLToPath(new URL("../public/uploads/", import.meta.url)),
);
const redis = new Redis(process.env.REDIS_URL);
redis.on("error", (e) =>
  console.error(
    JSON.stringify({ level: "error", event: "redis.error", error: e.message }),
  ),
);
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, unique: true, required: true, lowercase: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["USER", "ADMIN"], default: "USER" },
  },
  { timestamps: true },
);
userSchema.add({
  bio: { type: String, default: "" },
  avatarUrl: { type: String, default: "" },
  favoriteGenres: { type: [String], default: [] },
  savedTracks: [{ type: mongoose.Schema.Types.ObjectId, ref: "Track" }],
});
const trackSchema = new mongoose.Schema(
  {
    title: String,
    artist: String,
    durationMs: Number,
    audioUrl: String,
    source: String,
    externalId: String,
    licence: String,
    attribution: String,
    sourceUrl: String,
    artworkUrl: String,
    scope: { type: String, default: "global" },
    roomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Room",
      default: null,
    },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
trackSchema.add({ genre: String, moods: [String] });
trackSchema.index({ title: "text", artist: "text" });
trackSchema.index({ externalId: 1 }, { unique: true, sparse: true });
const roomSchema = new mongoose.Schema(
  {
    code: { type: String, unique: true, index: true },
    name: String,
    visibility: {
      type: String,
      enum: ["public", "private"],
      default: "private",
    },
    coverUrl: String,
    hostId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    members: [
      {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        name: String,
        role: {
          type: String,
          enum: ["host", "DJ", "listener", "admin"],
          default: "listener",
        },
        joinedAt: { type: Date, default: Date.now },
      },
    ],
    bannedUsers: [mongoose.Schema.Types.ObjectId],
    settings: {
      allowListenerAdd: { type: Boolean, default: true },
      skipThresholdPct: { type: Number, default: 60 },
    },
    skipVotes: [mongoose.Schema.Types.ObjectId],
    queue: [
      {
        trackId: { type: mongoose.Schema.Types.ObjectId, ref: "Track" },
        addedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        addedByName: String,
        votes: [mongoose.Schema.Types.ObjectId],
        addedAt: { type: Date, default: Date.now },
      },
    ],
    playback: {
      trackId: { type: mongoose.Schema.Types.ObjectId, ref: "Track" },
      isPlaying: { type: Boolean, default: false },
      positionMs: { type: Number, default: 0 },
      updatedAtServer: { type: Number, default: () => Date.now() },
      version: { type: Number, default: 0 },
    },
    version: { type: Number, default: 0 },
    status: { type: String, default: "ACTIVE" },
  },
  { timestamps: true, optimisticConcurrency: true },
);
roomSchema.index({ visibility: 1, status: 1, updatedAt: -1 });
const User = mongoose.model("User", userSchema),
  Track = mongoose.model("Track", trackSchema),
  Room = mongoose.model("Room", roomSchema);
const messageSchema = new mongoose.Schema(
  {
    roomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Room",
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    name: { type: String, required: true },
    text: { type: String, required: true, maxlength: 300 },
    reactions: [
      {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        emoji: String,
      },
    ],
    at: { type: Date, default: Date.now, expires: 604800 },
  },
  { versionKey: false },
);
messageSchema.index({ roomId: 1, at: 1 });
const Message = mongoose.model("Message", messageSchema);
const allowedOrigins = [
  ...new Set([
    cfg.origin,
    ...String(process.env.CLIENT_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ]),
];
const app = express(),
  server = http.createServer(app),
  io = new Server(server, { cors: { origin: allowedOrigins } });
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(
  cors({
    origin: allowedOrigins,
    exposedHeaders: [
      "X-Request-Id",
      "RateLimit-Limit",
      "RateLimit-Remaining",
      "RateLimit-Reset",
    ],
  }),
);
app.use((req, res, next) => {
  req.requestId = crypto.randomUUID();
  res.setHeader("X-Request-Id", req.requestId);
  const started = Date.now();
  res.on("finish", () =>
    console.log(
      JSON.stringify({
        level: "info",
        event: "http.request",
        requestId: req.requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - started,
      }),
    ),
  );
  next();
});
app.use(express.json({ limit: "100kb" }));
app.use(
  "/media/uploads",
  express.static(uploadDir, { acceptRanges: true, maxAge: "1h" }),
);
app.use(
  "/media",
  express.static(fileURLToPath(new URL("../public", import.meta.url)), {
    acceptRanges: true,
    maxAge: "1h",
  }),
);
const lua =
  "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]); end; return n";
const hit = async (key, max, ms) =>
  Number(await redis.eval(lua, 1, key, ms)) <= max;
function limit(name, max, ms) {
  return async (req, res, next) => {
    try {
      const ip = crypto
          .createHash("sha1")
          .update(req.ip || "unknown")
          .digest("hex"),
        key = "rl:" + name + ":" + ip,
        count = Number(await redis.eval(lua, 1, key, ms)),
        ttl = Math.max(0, await redis.pttl(key));
      res.setHeader("RateLimit-Limit", max);
      res.setHeader("RateLimit-Remaining", Math.max(0, max - count));
      res.setHeader("RateLimit-Reset", Math.ceil(ttl / 1000));
      if (count > max)
        return res
          .status(429)
          .json({
            success: false,
            error: {
              code: "RATE_LIMITED",
              message: "Too many requests; try shortly.",
              requestId: req.requestId,
            },
          });
      next();
    } catch (e) {
      next(e);
    }
  };
}
app.use("/api/v1", limit("api", cfg.apiMax, 60000));
const sign = (u) =>
  jwt.sign(
    { sub: String(u._id), name: u.name, role: u.role },
    process.env.JWT_SECRET,
    { expiresIn: "2h" },
  );
function auth(req, res, next) {
  try {
    const t = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    req.user = jwt.verify(t, process.env.JWT_SECRET);
    next();
  } catch {
    res
      .status(401)
      .json({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Please log in.",
          requestId: req.requestId,
        },
      });
  }
}
const run = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next),
  fail = (status, code, message) =>
    Object.assign(new Error(message), { status, code });
const safe = (s) => String(s || "").replace(/[.*+?^$()|[\]\\]/g, "\\$&"),
  sortQ = (q) =>
    [...q].sort(
      (a, b) =>
        b.votes.length - a.votes.length ||
        new Date(a.addedAt) - new Date(b.addedAt),
    );
const trackOut = (t) => ({
  id: String(t._id),
  title: t.title,
  artist: t.artist,
  genre: t.genre,
  moods: t.moods || [],
  durationMs: t.durationMs,
  audioUrl: t.audioUrl,
  licence: t.licence,
  attribution: t.attribution,
  sourceUrl: t.sourceUrl,
  artworkUrl: t.artworkUrl,
});
async function getRoom(code, uid) {
  const r = await Room.findOne({
    code: String(code).toUpperCase(),
    status: "ACTIVE",
  })
    .populate("playback.trackId")
    .populate("queue.trackId");
  if (!r) throw fail(404, "ROOM_NOT_FOUND", "Room not found.");
  if (!r.members.some((m) => String(m.userId) === String(uid)))
    throw fail(403, "ROOM_FORBIDDEN", "Join this room first.");
  return r;
}
function snapshot(r) {
  return {
    code: r.code,
    name: r.name,
    visibility: r.visibility || "private",
    coverUrl: r.coverUrl || "",
    version: r.version,
    status: r.status,
    settings: r.settings,
    members: r.members.map((m) => ({
      userId: String(m.userId),
      name: m.name,
      role: m.role,
      joinedAt: m.joinedAt,
    })),
    playback: {
      ...r.playback.toObject(),
      track: r.playback.trackId ? trackOut(r.playback.trackId) : null,
      trackId: r.playback.trackId?._id || null,
    },
    queue: sortQ(r.queue).map((q) => ({
      id: String(q._id),
      track: trackOut(q.trackId),
      addedBy: String(q.addedBy),
      addedByName: q.addedByName,
      votes: q.votes.map(String),
      addedAt: q.addedAt,
    })),
    skipVotes: (r.skipVotes || []).map(String),
    skipVoteProgress: {
      votes: r.skipVotes?.length || 0,
      needed: Math.max(
        1,
        Math.ceil(
          (r.members.filter((m) => m.role !== "admin").length *
            (r.settings?.skipThresholdPct || 60)) /
            100,
        ),
      ),
      thresholdPct: r.settings?.skipThresholdPct || 60,
    },
  };
}
function assertExpectedVersion(room, v) {
  if (v.expectedVersion !== undefined && v.expectedVersion !== room.version) {
    const error = fail(
      409,
      "STALE_ROOM_VERSION",
      "Room changed since this action was prepared. Latest state is included.",
    );
    error.latest = snapshot(room);
    throw error;
  }
}
async function claimCommand(userId, commandId) {
  if (!commandId) return;
  const claimed = await redis.set(
    "cmd:" + userId + ":" + commandId,
    "1",
    "EX",
    300,
    "NX",
  );
  if (!claimed)
    throw fail(
      409,
      "DUPLICATE_COMMAND",
      "This command was already received; refresh the room before retrying.",
    );
}
const trackEndTimers = new Map();
async function advanceAtTrackEnd(code, version) {
  try {
    const r = await Room.findOne({ code, status: "ACTIVE" });
    if (!r || !r.playback.isPlaying || r.playback.version !== version) return;
    const t = await Track.findById(r.playback.trackId).lean(),
      duration = Number(t?.durationMs || 0);
    if (!duration) return;
    const expected =
        r.playback.positionMs + Date.now() - r.playback.updatedAtServer,
      remaining = duration - expected;
    if (remaining > 30) {
      scheduleTrackEnd(code, version, remaining);
      return;
    }
    const next = sortQ(r.queue)[0];
    if (next) {
      r.playback.trackId = next.trackId;
      r.queue.pull(next._id);
      r.playback.positionMs = 0;
      r.playback.isPlaying = true;
    } else {
      r.playback.positionMs = duration;
      r.playback.isPlaying = false;
    }
    r.playback.updatedAtServer = Date.now();
    r.playback.version++;
    r.version++;
    r.skipVotes = [];
    await r.save();
    const state = snapshot(await getRoom(code, r.hostId));
    io.to(code).emit("playback:state", state);
    io.to(code).emit("queue:updated", {
      version: state.version,
      queue: state.queue,
    });
    scheduleTrackEnd(
      code,
      r.playback.version,
      state.playback.track?.durationMs || 0,
    );
  } catch (e) {
    console.error("Track auto-advance:", e.message);
  }
}
function scheduleTrackEnd(code, version, delay) {
  const old = trackEndTimers.get(code);
  if (old) clearTimeout(old);
  trackEndTimers.delete(code);
  if (!delay) return;
  const timer = setTimeout(
    () => {
      trackEndTimers.delete(code);
      advanceAtTrackEnd(code, version);
    },
    Math.min(Math.max(25, delay), 2147483647),
  );
  trackEndTimers.set(code, timer);
}
function scheduleRoomTrackEnd(r) {
  const duration = Number(r.playback.trackId?.durationMs || 0),
    elapsed = r.playback.isPlaying
      ? Date.now() - r.playback.updatedAtServer
      : 0,
    remaining = duration - r.playback.positionMs - elapsed;
  scheduleTrackEnd(
    r.code,
    r.playback.version,
    r.playback.isPlaying && duration ? remaining : 0,
  );
}
const adminEmails = new Set(
  String(process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean),
);
const api = express.Router();
api.post(
  "/auth/register",
  limit("auth", cfg.authMax, 900000),
  run(async (req, res) => {
    const b = z
        .object({
          name: z.string().trim().min(1).max(40),
          email: z.string().email(),
          password: z.string().min(8).max(100),
        })
        .parse(req.body),
      email = b.email.toLowerCase();
    if (await User.exists({ email }))
      throw fail(409, "EMAIL_EXISTS", "Email already registered.");
    const role = adminEmails.has(email) ? "ADMIN" : "USER",
      u = await User.create({
        name: b.name,
        email,
        role,
        passwordHash: await bcrypt.hash(b.password, 10),
      });
    res
      .status(201)
      .json({
        success: true,
        data: {
          token: sign(u),
          user: {
            id: String(u._id),
            name: u.name,
            email: u.email,
            role: u.role,
          },
        },
      });
  }),
);
api.post(
  "/auth/login",
  limit("auth", cfg.authMax, 900000),
  run(async (req, res) => {
    const b = z
        .object({ email: z.string().email(), password: z.string().min(1) })
        .parse(req.body),
      u = await User.findOne({ email: b.email.toLowerCase() });
    if (!u || !(await bcrypt.compare(b.password, u.passwordHash)))
      throw fail(401, "BAD_CREDENTIALS", "Email or password is incorrect.");
    if (adminEmails.has(u.email) && u.role !== "ADMIN") {
      u.role = "ADMIN";
      await u.save();
    }
    res.json({
      success: true,
      data: {
        token: sign(u),
        user: { id: String(u._id), name: u.name, email: u.email, role: u.role },
      },
    });
  }),
);
api.get(
  "/auth/me",
  auth,
  run(async (req, res) => {
    const u = await User.findById(req.user.sub);
    if (!u) throw fail(401, "UNAUTHORIZED", "Please log in again.");
    let token;
    if (adminEmails.has(u.email) && u.role !== "ADMIN") {
      u.role = "ADMIN";
      await u.save();
      token = sign(u);
    }
    res.json({
      success: true,
      data: {
        ...(token ? { token } : {}),
        user: {
          id: String(u._id),
          name: u.name,
          email: u.email,
          role: u.role,
          bio: u.bio || "",
          avatarUrl: u.avatarUrl || "",
          favoriteGenres: u.favoriteGenres || [],
        },
      },
    });
  }),
);
api.get(
  "/profile",
  auth,
  run(async (req, res) => {
    const u = await User.findById(req.user.sub).lean();
    if (!u) throw fail(404, "USER_NOT_FOUND", "Account not found.");
    res.json({
      success: true,
      data: {
        id: String(u._id),
        name: u.name,
        email: u.email,
        role: u.role,
        bio: u.bio || "",
        avatarUrl: u.avatarUrl || "",
        favoriteGenres: u.favoriteGenres || [],
      },
    });
  }),
);
api.patch(
  "/profile",
  auth,
  run(async (req, res) => {
    const b = z
        .object({
          name: z.string().trim().min(1).max(40).optional(),
          bio: z.string().trim().max(240).optional(),
          avatarUrl: z.string().trim().max(500).optional(),
          favoriteGenres: z
            .array(z.string().trim().min(1).max(30))
            .max(8)
            .optional(),
        })
        .strict()
        .parse(req.body),
      u = await User.findByIdAndUpdate(
        req.user.sub,
        { $set: b },
        { new: true, runValidators: true },
      );
    if (!u) throw fail(404, "USER_NOT_FOUND", "Account not found.");
    res.json({
      success: true,
      data: {
        id: String(u._id),
        name: u.name,
        email: u.email,
        role: u.role,
        bio: u.bio || "",
        avatarUrl: u.avatarUrl || "",
        favoriteGenres: u.favoriteGenres || [],
      },
    });
  }),
);
api.get(
  "/library",
  auth,
  run(async (req, res) => {
    const u = await User.findById(req.user.sub).populate({
      path: "savedTracks",
      match: { isActive: true },
    });
    if (!u) throw fail(404, "USER_NOT_FOUND", "Account not found.");
    res.json({
      success: true,
      data: (u.savedTracks || []).filter(Boolean).map(trackOut),
    });
  }),
);
api.put(
  "/library/:trackId",
  auth,
  run(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.trackId))
      throw fail(400, "INVALID_TRACK", "Invalid track.");
    const t = await Track.findOne({ _id: req.params.trackId, isActive: true });
    if (!t) throw fail(404, "TRACK_NOT_FOUND", "Track not found.");
    await User.updateOne(
      { _id: req.user.sub },
      { $addToSet: { savedTracks: t._id } },
    );
    res.json({ success: true, data: trackOut(t) });
  }),
);
api.delete(
  "/library/:trackId",
  auth,
  run(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.trackId))
      throw fail(400, "INVALID_TRACK", "Invalid track.");
    await User.updateOne(
      { _id: req.user.sub },
      { $pull: { savedTracks: req.params.trackId } },
    );
    res.json({ success: true, data: { removed: true } });
  }),
);
api.get(
  "/tracks",
  auth,
  run(async (req, res) => {
    const q = String(req.query.search || "")
        .trim()
        .slice(0, 60),
      genre = String(req.query.genre || "")
        .trim()
        .slice(0, 40),
      mood = String(req.query.mood || "")
        .trim()
        .slice(0, 40),
      code = String(req.query.room || "").toUpperCase(),
      room = code ? await getRoom(code, req.user.sub) : null,
      f = {
        isActive: true,
        $or: [
          { scope: { $exists: false } },
          { scope: "global" },
          ...(room ? [{ scope: "room", roomId: room._id }] : []),
        ],
      },
      filters = [];
    if (q) {
      const terms = q
        .split(/\s+/)
        .filter((x) => x.length >= 3)
        .slice(0, 6);
      filters.push({
        $or: terms.flatMap((term) => [
          { title: new RegExp(safe(term), "i") },
          { artist: new RegExp(safe(term), "i") },
          { genre: new RegExp(safe(term), "i") },
          { moods: new RegExp(safe(term), "i") },
        ]),
      });
    }
    if (genre) filters.push({ genre: new RegExp(safe(genre), "i") });
    if (mood) filters.push({ moods: new RegExp(safe(mood), "i") });
    if (filters.length) f.$and = filters;
    const local = (await Track.find(f).limit(30).lean()).map(trackOut);
    let external = [];
    if (
      process.env.JAMENDO_CLIENT_ID &&
      q.length >= 2 &&
      (await hit("rl:jamendo:global", 18, 60000))
    ) {
      try {
        const url = new URL("https://api.jamendo.com/v3.0/tracks/");
        for (const [k, v] of Object.entries({
          client_id: process.env.JAMENDO_CLIENT_ID,
          format: "json",
          limit: "18",
          search: [q, mood, genre].filter(Boolean).join(" "),
          audioformat: "mp32",
          include: "musicinfo",
          ccnc: "false",
          ccnd: "false",
        }))
          url.searchParams.set(k, v);
        const response = await fetch(url, {
          signal: AbortSignal.timeout(7000),
        });
        if (response.ok) {
          const data = await response.json();
          external = (data.results || [])
            .filter(
              (t) =>
                t.id && t.name && t.artist_name && t.audio && t.license_ccurl,
            )
            .map((t) => {
              const tags = t.musicinfo?.tags || {},
                moods = [...(tags.vartags || []), ...(tags.genres || [])].slice(
                  0,
                  12,
                );
              return {
                id: "jamendo:" + t.id,
                title: t.name,
                artist: t.artist_name,
                durationMs: Number(t.duration || 0) * 1000,
                genre: (tags.genres || [])[0] || "",
                moods,
                audioUrl: t.audio,
                licence: t.license_ccurl
                  .split("/")
                  .pop()
                  .replaceAll("-", " ")
                  .toUpperCase(),
                attribution: "Track by " + t.artist_name + " Â· Jamendo",
                sourceUrl: t.shareurl,
                artworkUrl: t.image,
              };
            });
        }
      } catch (e) {
        console.warn("Jamendo search unavailable:", e.message);
      }
    }
    res.json({
      success: true,
      data: [
        ...external,
        ...local.filter(
          (x) =>
            !external.some((y) => y.title === x.title && y.artist === x.artist),
        ),
      ],
      sources: { jamendoConfigured: Boolean(process.env.JAMENDO_CLIENT_ID) },
    });
  }),
);
api.post(
  "/tracks/upload",
  auth,
  express.raw({ type: "audio/*", limit: "20mb" }),
  run(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length)
      throw fail(400, "INVALID_AUDIO", "Choose an audio file up to 20 MB.");
    const mime = String(req.headers["content-type"] || ""),
      extensions = {
        "audio/mpeg": "mp3",
        "audio/mp3": "mp3",
        "audio/mp4": "m4a",
        "audio/x-m4a": "m4a",
        "audio/wav": "wav",
        "audio/x-wav": "wav",
        "audio/ogg": "ogg",
        "audio/aac": "aac",
      };
    const ext = extensions[mime];
    if (!ext)
      throw fail(
        415,
        "UNSUPPORTED_AUDIO",
        "Use an MP3, M4A, WAV, OGG or AAC file.",
      );
    const code = String(req.query.room || "").toUpperCase(),
      room = code ? await getRoom(code, req.user.sub) : null,
      member = room?.members.find((m) => String(m.userId) === req.user.sub);
    if (room && member?.role !== "host")
      throw fail(
        403,
        "ROOM_FORBIDDEN",
        "Only the host can add room-library tracks.",
      );
    if (!room && req.user.role !== "ADMIN")
      throw fail(
        403,
        "ROOM_FORBIDDEN",
        "Admin permission is required for the global library.",
      );
    const title = String(req.query.title || "")
        .trim()
        .slice(0, 100),
      artist = String(req.query.artist || "")
        .trim()
        .slice(0, 100),
      licence = String(req.query.licence || "")
        .trim()
        .slice(0, 120),
      genre = String(req.query.genre || "")
        .trim()
        .slice(0, 40);
    if (!title || !artist || !licence)
      throw fail(
        400,
        "INVALID_TRACK",
        "Add a track title, artist and licence.",
      );
    const filename = crypto.randomBytes(18).toString("hex") + "." + ext;
    await fs.mkdir(uploadDir, { recursive: true });
    await fs.writeFile(path.join(uploadDir, filename), req.body, {
      flag: "wx",
    });
    const track = await Track.create({
      title,
      artist,
      durationMs: 0,
      audioUrl: "/media/uploads/" + filename,
      source: "User upload",
      genre,
      moods: [],
      licence,
      attribution: "Uploaded by " + req.user.name,
      scope: room ? "room" : "global",
      roomId: room?._id || null,
      uploadedBy: req.user.sub,
    });
    res.status(201).json({ success: true, data: trackOut(track) });
  }),
);
api.post(
  "/rooms",
  auth,
  run(async (req, res) => {
    const { name, visibility, coverUrl } = z
        .object({
          name: z.string().trim().min(1).max(60),
          visibility: z.enum(["public", "private"]).default("private"),
          coverUrl: z.string().trim().url().max(500).optional(),
        })
        .parse(req.body),
      t =
        (await Track.findOne({
          title: "Mango Sky",
          source: "Original generated audio",
          isActive: true,
        })) || (await Track.findOne({ isActive: true }));
    if (!t)
      throw fail(
        503,
        "NO_TRACKS",
        "No playable starter track is available. Check the backend database connection.",
      );
    let code;
    do {
      code = crypto.randomBytes(3).toString("hex").toUpperCase();
    } while (await Room.exists({ code }));
    const r = await Room.create({
      code,
      name,
      visibility,
      coverUrl,
      hostId: req.user.sub,
      settings: { allowListenerAdd: true, skipThresholdPct: 60 },
      members: [{ userId: req.user.sub, name: req.user.name, role: "host" }],
      playback: { trackId: t._id },
    });
    await r.populate("playback.trackId");
    res.status(201).json({ success: true, data: snapshot(r) });
  }),
);
api.get(
  "/rooms/public",
  run(async (req, res) => {
    const rooms = await Room.find({ status: "ACTIVE", visibility: "public" })
      .sort({ updatedAt: -1 })
      .limit(20)
      .populate("playback.trackId")
      .lean();
    res.json({
      success: true,
      data: rooms.map((r) => ({
        code: r.code,
        name: r.name,
        coverUrl: r.coverUrl || "",
        listeners: r.members.filter((m) => m.role !== "admin").length,
        track: r.playback?.trackId
          ? {
              title: r.playback.trackId.title,
              artist: r.playback.trackId.artist,
            }
          : null,
      })),
    });
  }),
);
api.post(
  "/rooms/:code/join",
  auth,
  run(async (req, res) => {
    const code = String(req.params.code).toUpperCase(),
      room = await Room.findOne({ code, status: "ACTIVE" });
    if (!room) throw fail(404, "ROOM_NOT_FOUND", "Room not found.");
    if (room.bannedUsers?.some((id) => String(id) === req.user.sub))
      throw fail(403, "ROOM_BANNED", "You cannot join this room.");
    const member = room.members.find((m) => String(m.userId) === req.user.sub);
    if (!member) {
      const result = await Room.updateOne(
        {
          _id: room._id,
          status: "ACTIVE",
          "members.userId": { $ne: req.user.sub },
          $expr: { $lt: [{ $size: "$members" }, cfg.roomMaxMembers] },
        },
        {
          $push: {
            members: {
              userId: req.user.sub,
              name: req.user.name,
              role: req.user.role === "ADMIN" ? "admin" : "listener",
            },
          },
          $inc: { version: 1, __v: 1 },
        },
      );
      if (!result.modifiedCount) {
        const latest = await Room.findById(room._id).select("members status");
        if (!latest || latest.status !== "ACTIVE")
          throw fail(404, "ROOM_NOT_FOUND", "Room not found.");
        if (
          !latest.members.some((m) => String(m.userId) === req.user.sub) &&
          latest.members.length >= cfg.roomMaxMembers
        )
          throw fail(
            409,
            "ROOM_FULL",
            "This room has reached its listener limit.",
          );
      }
    } else if (req.user.role === "ADMIN" && member.role !== "admin")
      await Room.updateOne(
        { _id: room._id, "members.userId": req.user.sub },
        { $set: { "members.$.role": "admin" }, $inc: { version: 1, __v: 1 } },
      );
    const state = snapshot(await getRoom(code, req.user.sub));
    io.to(code).emit("room:updated", state);
    res.json({ success: true, data: state });
  }),
);
api.post(
  "/rooms/:code/leave",
  auth,
  run(async (req, res) => {
    const code = String(req.params.code).toUpperCase(),
      r = await Room.findOne({ code, status: "ACTIVE" });
    if (!r) throw fail(404, "ROOM_NOT_FOUND", "Room not found.");
    const member = r.members.find((m) => String(m.userId) === req.user.sub);
    if (!member)
      throw fail(404, "ROOM_MEMBER_NOT_FOUND", "You are not in this room.");
    const wasHost = member.role === "host";
    r.members.pull(member._id);
    if (wasHost) {
      const eligible = r.members.filter(
          (m) => m.role === "DJ" || m.role === "listener",
        ),
        djs = eligible.filter((m) => m.role === "DJ"),
        next = [...djs, ...eligible.filter((m) => m.role === "listener")].sort(
          (a, b) =>
            a.role === b.role
              ? new Date(a.joinedAt) - new Date(b.joinedAt)
              : a.role === "DJ"
                ? -1
                : 1,
        )[0];
      if (next) {
        next.role = "host";
        r.hostId = next.userId;
      } else {
        r.status = "CLOSED";
        const timer = trackEndTimers.get(code);
        if (timer) clearTimeout(timer);
        trackEndTimers.delete(code);
      }
    }
    r.version++;
    await r.save();
    for (const client of await io.in(code).fetchSockets())
      if (client.data.user?.sub === req.user.sub) {
        client.emit("room:left");
        client.leave(code);
      }
    await broadcastPresence(code);
    if (r.status === "CLOSED") {
      io.to(code).emit("room:closed");
      res.json({ success: true, data: { closed: true } });
      return;
    }
    const owner =
        r.members.find((m) => m.role === "host")?.userId || r.members[0].userId,
      state = snapshot(await getRoom(code, owner));
    io.to(code).emit("room:updated", state);
    res.json({ success: true, data: { closed: false } });
  }),
);
api.get(
  "/rooms/:code",
  auth,
  run(async (req, res) =>
    res.json({
      success: true,
      data: snapshot(await getRoom(req.params.code, req.user.sub)),
    }),
  ),
);
api.get(
  "/rooms/:code/queue",
  auth,
  run(async (req, res) =>
    res.json({
      success: true,
      data: snapshot(await getRoom(req.params.code, req.user.sub)).queue,
    }),
  ),
);
api.get(
  "/rooms/:code/messages",
  auth,
  run(async (req, res) => {
    const room = await getRoom(req.params.code, req.user.sub);
    const list = await Message.find({ roomId: room._id })
      .sort({ at: 1 })
      .limit(100)
      .lean();
    res.json({
      success: true,
      data: list.map((m) => ({
        id: String(m._id),
        name: m.name,
        text: m.text,
        at: m.at,
        reactions: (m.reactions || []).map((r) => ({
          userId: String(r.userId),
          emoji: r.emoji,
        })),
      })),
    });
  }),
);
app.use("/api/v1", api);
async function broadcastPresence(code) {
  const sockets = await io.in(code).fetchSockets(),
    userIds = [
      ...new Set(sockets.map((x) => x.data.user?.sub).filter(Boolean)),
    ];
  io.to(code).emit("room:presence", { userIds });
}
io.use((s, next) => {
  try {
    s.data.user = jwt.verify(
      s.handshake.auth?.token || "",
      process.env.JWT_SECRET,
    );
    next();
  } catch {
    next(new Error("unauthorized"));
  }
});
io.on("connection", (s) => {
  const u = s.data.user;
  s.on(
    "time:ping",
    (_, ack) => typeof ack === "function" && ack({ serverNow: Date.now() }),
  );
  s.on("room:join", async ({ code } = {}, ack) => {
    try {
      const r = await getRoom(code, u.sub);
      if (r.bannedUsers?.some((id) => String(id) === u.sub))
        throw fail(403, "ROOM_BANNED", "You cannot join this room.");
      s.join(r.code);
      await broadcastPresence(r.code);
      ack?.({ success: true, data: snapshot(r) });
    } catch (e) {
      ack?.({ success: false, message: e.message });
    }
  });
  s.on("room:manage", async (payload, ack) => {
    try {
      const v = z
        .object({
          code: z.string().length(6),
          action: z.enum([
            "SET_ROLE",
            "TRANSFER_HOST",
            "RESIGN_HOST",
            "SET_LISTENER_ADD",
            "SET_SKIP_THRESHOLD",
            "KICK_USER",
            "CLOSE_ROOM",
          ]),
          targetUserId: z.string().optional(),
          role: z.enum(["DJ", "listener"]).optional(),
          allowed: z.boolean().optional(),
          skipThresholdPct: z.number().int().min(10).max(100).optional(),
        })
        .parse(payload);
      let r;
      if (
        u.role === "ADMIN" &&
        (v.action === "CLOSE_ROOM" || v.action === "KICK_USER")
      )
        r = await Room.findOne({ code: v.code, status: "ACTIVE" })
          .populate("playback.trackId")
          .populate("queue.trackId");
      else r = await getRoom(v.code, u.sub);
      if (!r) throw fail(404, "ROOM_NOT_FOUND", "Room not found.");
      const member = r.members.find((m) => String(m.userId) === u.sub);
      if (v.action === "CLOSE_ROOM" || v.action === "KICK_USER") {
        if (v.action === "CLOSE_ROOM") {
          if (u.role !== "ADMIN" && member?.role !== "host")
            throw fail(
              403,
              "ROOM_FORBIDDEN",
              "Only this room's host or an admin can close it.",
            );
          r.status = "CLOSED";
          r.version++;
          await r.save();
          const timer = trackEndTimers.get(r.code);
          if (timer) clearTimeout(timer);
          trackEndTimers.delete(r.code);
          io.to(r.code).emit("room:closed");
          ack?.({ success: true });
          return;
        }
        if (u.role !== "ADMIN" && member?.role !== "host")
          throw fail(
            403,
            "ROOM_FORBIDDEN",
            "Only this room's host or an admin can ban members.",
          );
        const target = r.members.find(
          (m) => String(m.userId) === v.targetUserId,
        );
        if (!target || target.role === "host" || target.role === "admin")
          throw fail(
            400,
            "INVALID_KICK_TARGET",
            "Choose a non-host room member.",
          );
        r.bannedUsers.push(target.userId);
        r.members.pull(target._id);
        r.version++;
        await r.save();
        for (const client of await io.in(r.code).fetchSockets())
          if (client.data.user?.sub === v.targetUserId) {
            client.emit("room:kicked");
            client.leave(r.code);
          }
        await broadcastPresence(r.code);
        const state = snapshot(r);
        io.to(r.code).emit("room:updated", state);
        ack?.({ success: true, data: state });
        return;
      }
      if (member?.role !== "host")
        throw fail(
          403,
          "ROOM_FORBIDDEN",
          "Only the host can manage room roles.",
        );
      if (v.action === "SET_ROLE") {
        const target = r.members.find(
          (m) => String(m.userId) === v.targetUserId,
        );
        if (
          !target ||
          target.role === "host" ||
          target.role === "admin" ||
          !["DJ", "listener"].includes(v.role)
        )
          throw fail(
            400,
            "INVALID_ROLE_TARGET",
            "Choose a listener or DJ to update.",
          );
        target.role = v.role;
      } else if (v.action === "SET_LISTENER_ADD") {
        r.settings.allowListenerAdd = v.allowed;
      } else if (v.action === "SET_SKIP_THRESHOLD") {
        r.settings.skipThresholdPct = v.skipThresholdPct;
      } else {
        let next;
        if (v.action === "TRANSFER_HOST") {
          next = r.members.find((m) => String(m.userId) === v.targetUserId);
          if (!next || !["DJ", "listener"].includes(next.role))
            throw fail(
              400,
              "INVALID_HOST_TARGET",
              "Choose a DJ or listener as the new host.",
            );
        } else {
          const eligible = r.members.filter(
              (m) => m.role === "DJ" || m.role === "listener",
            ),
            djs = eligible.filter((m) => m.role === "DJ");
          next = [
            ...djs,
            ...eligible.filter((m) => m.role === "listener"),
          ].sort((a, b) =>
            a.role === b.role
              ? new Date(a.joinedAt) - new Date(b.joinedAt)
              : a.role === "DJ"
                ? -1
                : 1,
          )[0];
          if (!next)
            throw fail(
              409,
              "NO_HOST_SUCCESSOR",
              "No connected DJ or listener can take over yet.",
            );
        }
        member.role = v.action === "TRANSFER_HOST" ? "DJ" : "listener";
        next.role = "host";
        r.hostId = next.userId;
      }
      r.version++;
      await r.save();
      const state = snapshot(await getRoom(r.code, u.sub));
      io.to(r.code).emit("room:updated", state);
      ack?.({ success: true, data: state });
    } catch (e) {
      ack?.({
        success: false,
        error: e.message,
        code:
          e instanceof mongoose.Error.VersionError
            ? "STALE_ROOM_VERSION"
            : e.code || "ERROR",
        ...(e.latest ? { data: { room: e.latest } } : {}),
      });
    }
  });
  s.on("playback:command", async (b, ack) => {
    try {
      const v = z
        .object({
          code: z.string().length(6),
          action: z.enum(["PLAY", "PAUSE", "SEEK", "SKIP"]),
          positionMs: z.number().min(0).optional(),
          expectedVersion: z.number().int().nonnegative().optional(),
          commandId: z.string().uuid().optional(),
        })
        .parse(b);
      if (!(await hit("rl:socket:play:" + u.sub, cfg.playMax, 10000)))
        throw fail(429, "RATE_LIMITED", "Playback commands are limited.");
      const r = await getRoom(v.code, u.sub),
        role = r.members.find((m) => String(m.userId) === u.sub)?.role;
      if (!["host", "DJ"].includes(role))
        throw fail(403, "ROOM_FORBIDDEN", "Host or DJ permission required.");
      assertExpectedVersion(r, v);
      await claimCommand(u.sub, v.commandId);
      const now = Date.now();
      let pos =
        r.playback.positionMs +
        (r.playback.isPlaying ? now - r.playback.updatedAtServer : 0);
      if (v.action === "PLAY") r.playback.isPlaying = true;
      if (v.action === "PAUSE") r.playback.isPlaying = false;
      if (v.action === "SEEK") pos = v.positionMs;
      if (v.action === "SKIP") {
        const n = sortQ(r.queue)[0];
        if (n) {
          r.playback.trackId = n.trackId;
          r.queue.pull(n._id);
          pos = 0;
          r.playback.isPlaying = true;
        } else {
          const oldTrack = r.playback.trackId;
          pos = oldTrack?.durationMs || pos;
          r.playback.isPlaying = false;
        }
      }
      r.playback.positionMs = pos;
      r.playback.updatedAtServer = now;
      r.playback.version++;
      r.version++;
      r.skipVotes = [];
      await r.save();
      const state = snapshot(await getRoom(v.code, u.sub));
      io.to(v.code).emit("playback:state", state);
      io.to(v.code).emit("queue:updated", {
        version: state.version,
        queue: state.queue,
      });
      scheduleTrackEnd(
        v.code,
        state.playback.version,
        state.playback.isPlaying && state.playback.track
          ? state.playback.track.durationMs - state.playback.positionMs
          : 0,
      );
      ack?.({ success: true });
    } catch (e) {
      ack?.({
        success: false,
        error: e.message,
        code:
          e instanceof mongoose.Error.VersionError
            ? "STALE_ROOM_VERSION"
            : e.code || "ERROR",
        ...(e.latest ? { data: { room: e.latest } } : {}),
      });
    }
  });
  s.on("skip:vote", async (b, ack) => {
    try {
      const v = z
        .object({
          code: z.string().length(6),
          expectedVersion: z.number().int().nonnegative().optional(),
          commandId: z.string().uuid().optional(),
        })
        .parse(b);
      if (!(await hit("rl:socket:skip:" + u.sub, cfg.socketMax, 10000)))
        throw fail(429, "RATE_LIMITED", "Skip votes are limited.");
      const r = await getRoom(v.code, u.sub),
        member = r.members.find((m) => String(m.userId) === u.sub);
      assertExpectedVersion(r, v);
      await claimCommand(u.sub, v.commandId);
      if (!member || member.role === "host" || member.role === "admin")
        throw fail(
          403,
          "ROOM_FORBIDDEN",
          "Listeners and DJs can vote to skip.",
        );
      const idx = r.skipVotes.findIndex((id) => String(id) === u.sub);
      if (idx < 0) r.skipVotes.push(u.sub);
      else r.skipVotes.splice(idx, 1);
      const eligible = r.members.filter((m) => m.role !== "admin").length,
        needed = Math.max(
          1,
          Math.ceil((eligible * (r.settings?.skipThresholdPct || 60)) / 100),
        );
      let advanced = r.skipVotes.length >= needed;
      if (advanced) {
        const next = sortQ(r.queue)[0];
        if (next) {
          r.playback.trackId = next.trackId;
          r.queue.pull(next._id);
          r.playback.positionMs = 0;
          r.playback.isPlaying = true;
        } else {
          r.playback.positionMs =
            r.playback.trackId?.durationMs || r.playback.positionMs;
          r.playback.isPlaying = false;
        }
        r.playback.updatedAtServer = Date.now();
        r.playback.version++;
        r.skipVotes = [];
      }
      r.version++;
      await r.save();
      const state = snapshot(await getRoom(v.code, u.sub)),
        progress = {
          ...state.skipVoteProgress,
          advanced,
          version: state.version,
        };
      io.to(v.code).emit("skip:progress", progress);
      if (advanced) {
        io.to(v.code).emit("playback:state", state);
        io.to(v.code).emit("queue:updated", {
          version: state.version,
          queue: state.queue,
        });
        scheduleTrackEnd(
          v.code,
          state.playback.version,
          state.playback.isPlaying && state.playback.track
            ? state.playback.track.durationMs - state.playback.positionMs
            : 0,
        );
      }
      ack?.({ success: true, data: progress });
    } catch (e) {
      ack?.({
        success: false,
        error: e.message,
        code:
          e instanceof mongoose.Error.VersionError
            ? "STALE_ROOM_VERSION"
            : e.code || "ERROR",
        ...(e.latest ? { data: { room: e.latest } } : {}),
      });
    }
  });
  for (const event of [
    "queue:add",
    "queue:vote",
    "queue:remove",
    "queue:reorder",
  ])
    s.on(event, async (b, ack) => {
      try {
        const v = z
          .object({
            code: z.string().length(6),
            trackId: z.string().optional(),
            itemId: z.string().optional(),
            toIndex: z.number().int().min(0).optional(),
            expectedVersion: z.number().int().nonnegative().optional(),
            commandId: z.string().uuid().optional(),
          })
          .parse(b);
        if (!(await hit("rl:socket:queue:" + u.sub, cfg.socketMax, 10000)))
          throw fail(429, "RATE_LIMITED", "Queue actions are limited.");
        const r = await getRoom(v.code, u.sub),
          role = r.members.find((m) => String(m.userId) === u.sub)?.role;
        assertExpectedVersion(r, v);
        await claimCommand(u.sub, v.commandId);
        if (role === "admin")
          throw fail(
            403,
            "ROOM_FORBIDDEN",
            "Admin cannot use room queue actions.",
          );
        if (event === "queue:add") {
          if (
            !["host", "DJ"].includes(role) &&
            !(role === "listener" && r.settings?.allowListenerAdd)
          )
            throw fail(
              403,
              "ROOM_FORBIDDEN",
              "Queue additions are disabled for your role.",
            );
          let t;
          if (v.trackId?.startsWith("jamendo:")) {
            const id = v.trackId.slice(8);
            if (!/^\d+$/.test(id) || !process.env.JAMENDO_CLIENT_ID)
              throw fail(
                503,
                "MUSIC_CATALOG_UNAVAILABLE",
                "Jamendo music search is not configured.",
              );
            t = await Track.findOne({
              source: "Jamendo",
              externalId: id,
              isActive: true,
            });
            if (!t) {
              const url = new URL("https://api.jamendo.com/v3.0/tracks/");
              for (const [k, val] of Object.entries({
                client_id: process.env.JAMENDO_CLIENT_ID,
                format: "json",
                id,
                audioformat: "mp32",
                include: "musicinfo",
                ccnc: "false",
                ccnd: "false",
              }))
                url.searchParams.set(k, val);
              const response = await fetch(url, {
                signal: AbortSignal.timeout(7000),
              });
              const item = (await response.json()).results?.find(
                (x) => x.id === id && x.audio && x.license_ccurl,
              );
              if (item) {
                const tags = item.musicinfo?.tags || [];
                t = await Track.create({
                  title: item.name,
                  artist: item.artist_name,
                  durationMs: Number(item.duration || 0) * 1000,
                  genre: (tags.genres || [])[0] || "",
                  moods: [
                    ...(tags.vartags || []),
                    ...(tags.genres || []),
                  ].slice(0, 12),
                  audioUrl: item.audio,
                  source: "Jamendo",
                  externalId: id,
                  licence: item.license_ccurl
                    .split("/")
                    .pop()
                    .replaceAll("-", " ")
                    .toUpperCase(),
                  attribution: "Track by " + item.artist_name + " · Jamendo",
                  sourceUrl: item.shareurl,
                  artworkUrl: item.image,
                  isActive: true,
                });
              }
            }
          } else
            t =
              v.trackId &&
              (await Track.findOne({ _id: v.trackId, isActive: true }));
          if (!t)
            throw fail(
              404,
              "TRACK_NOT_FOUND",
              "This track is unavailable. Choose another result.",
            );
          r.queue.push({ trackId: t._id, addedBy: u.sub, addedByName: u.name });
        } else {
          const item = r.queue.id(v.itemId);
          if (!item)
            throw fail(404, "QUEUE_ITEM_NOT_FOUND", "Queue item not found.");
          if (event === "queue:vote") {
            const i = item.votes.findIndex((id) => String(id) === u.sub);
            if (i < 0) item.votes.push(u.sub);
            else item.votes.splice(i, 1);
          } else if (event === "queue:reorder") {
            if (!["host", "DJ"].includes(role))
              throw fail(
                403,
                "ROOM_FORBIDDEN",
                "Only the host or DJ can reorder the queue.",
              );
            if (v.toIndex === undefined || v.toIndex >= r.queue.length)
              throw fail(
                400,
                "INVALID_QUEUE_POSITION",
                "Choose a position in the queue.",
              );
            const from = r.queue.findIndex(
              (x) => String(x._id) === String(item._id),
            );
            const [entry] = r.queue.splice(from, 1);
            r.queue.splice(v.toIndex, 0, entry);
          } else if (
            String(item.addedBy) !== u.sub &&
            !["host", "DJ"].includes(role)
          )
            throw fail(
              403,
              "ROOM_FORBIDDEN",
              "You can remove only your own item.",
            );
          else item.deleteOne();
        }
        r.version++;
        await r.save();
        const state = snapshot(await getRoom(v.code, u.sub));
        io.to(v.code).emit("queue:updated", {
          version: state.version,
          queue: state.queue,
        });
        ack?.({ success: true });
      } catch (e) {
        ack?.({
          success: false,
          error: e.message,
          code:
            e instanceof mongoose.Error.VersionError
              ? "STALE_ROOM_VERSION"
              : e.code || "ERROR",
          ...(e.latest ? { data: { room: e.latest } } : {}),
        });
      }
    });
});
io.on("connection", (socket) => {
  socket.on("disconnecting", () => {
    for (const code of [...socket.rooms]) {
      if (code === socket.id) continue;
      setTimeout(() => broadcastPresence(code).catch(() => {}), 80);
      setTimeout(async () => {
        try {
          const room = await Room.findOne({ code, status: "ACTIVE" });
          if (!room || String(room.hostId) !== socket.data.user?.sub) return;
          const liveSockets = await io.in(code).fetchSockets(),
            present = new Set(liveSockets.map((x) => x.data.user?.sub));
          if (present.has(socket.data.user.sub)) return;
          const eligible = room.members.filter(
              (m) => m.role === "DJ" || m.role === "listener",
            ),
            djs = eligible.filter((m) => m.role === "DJ"),
            successor = [
              ...djs,
              ...eligible.filter((m) => m.role === "listener"),
            ].sort((a, b) =>
              a.role === b.role
                ? new Date(a.joinedAt) - new Date(b.joinedAt)
                : a.role === "DJ"
                  ? -1
                  : 1,
            )[0];
          if (!successor) return;
          const oldHost = room.members.find(
            (m) => String(m.userId) === String(room.hostId),
          );
          if (oldHost) oldHost.role = "listener";
          successor.role = "host";
          room.hostId = successor.userId;
          room.version++;
          await room.save();
          const state = snapshot(await getRoom(code, String(successor.userId)));
          io.to(code).emit("room:updated", state);
        } catch (e) {
          console.error("Host handoff:", e.message);
        }
      }, 1200);
    }
  });
});
io.on("connection", (socket) => {
  const user = socket.data.user;
  socket.on("chat:message", async (payload, ack) => {
    try {
      const input = z
        .object({
          code: z.string().length(6),
          text: z.string().trim().min(1).max(300),
        })
        .parse(payload);
      if (
        !(await hit(
          "rl:socket:chat:" + user.sub + ":" + input.code,
          cfg.chatMax,
          10000,
        ))
      )
        throw fail(
          429,
          "RATE_LIMITED",
          "Chat is moving too fast. Try again shortly.",
        );
      const room = await getRoom(input.code, user.sub);
      if (
        room.members.find((m) => String(m.userId) === user.sub)?.role ===
        "admin"
      )
        throw fail(403, "ROOM_FORBIDDEN", "Admin role cannot use room chat.");
      const saved = await Message.create({
        roomId: room._id,
        userId: user.sub,
        name: user.name,
        text: input.text.trim(),
      });
      const message = {
        id: String(saved._id),
        name: saved.name,
        text: saved.text,
        at: saved.at,
        reactions: [],
      };
      io.to(room.code).emit("chat:message", message);
      ack?.({ success: true, data: message });
    } catch (error) {
      ack?.({
        success: false,
        error: error.message,
        code: error.code || "ERROR",
      });
    }
  });
  socket.on("chat:reaction", async (payload, ack) => {
    try {
      const input = z
        .object({
          code: z.string().length(6),
          messageId: z.string(),
          emoji: z.enum(["â¤ï¸", "ðŸ˜‚", "ðŸ”¥", "ðŸ‘"]),
        })
        .parse(payload);
      if (
        !(await hit(
          "rl:socket:chat:" + user.sub + ":" + input.code,
          cfg.chatMax,
          10000,
        ))
      )
        throw fail(429, "RATE_LIMITED", "Reactions are moving too fast.");
      const room = await getRoom(input.code, user.sub);
      if (
        room.members.find((m) => String(m.userId) === user.sub)?.role ===
        "admin"
      )
        throw fail(
          403,
          "ROOM_FORBIDDEN",
          "Admin role cannot react in room chat.",
        );
      const message = await Message.findOne({
        _id: input.messageId,
        roomId: room._id,
      });
      if (!message) throw fail(404, "MESSAGE_NOT_FOUND", "Message not found.");
      const index = message.reactions.findIndex(
        (r) => String(r.userId) === user.sub && r.emoji === input.emoji,
      );
      if (index < 0)
        message.reactions.push({ userId: user.sub, emoji: input.emoji });
      else message.reactions.splice(index, 1);
      await message.save();
      const reactions = message.reactions.map((r) => ({
        userId: String(r.userId),
        emoji: r.emoji,
      }));
      io.to(room.code).emit("chat:reaction", {
        id: String(message._id),
        reactions,
      });
      io.to(room.code).emit("room:reaction", {
        name: user.name,
        emoji: input.emoji,
        at: Date.now(),
      });
      ack?.({ success: true });
    } catch (error) {
      ack?.({
        success: false,
        error: error.message,
        code: error.code || "ERROR",
      });
    }
  });
});
app.get("/health", (_, res) =>
  res.json({ success: true, data: { status: "ok" } }),
);
app.get("/health/ready", async (_, res) => {
  const dependencies = {
    mongo: mongoose.connection.readyState === 1,
    redis: false,
  };
  let timer;
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error("Redis readiness timeout")), 1500);
      timer.unref();
    });
    dependencies.redis =
      (await Promise.race([redis.ping(), timeout])) === "PONG";
  } catch {
  } finally {
    clearTimeout(timer);
  }
  const ready = dependencies.mongo && dependencies.redis;
  res
    .status(ready ? 200 : 503)
    .json({
      success: ready,
      data: { status: ready ? "ready" : "not_ready", dependencies },
    });
});
app.use((req, res) =>
  res
    .status(404)
    .json({
      success: false,
      error: {
        code: "NOT_FOUND",
        message: "Route not found.",
        requestId: req.requestId,
      },
    }),
);
app.use((e, req, res, next) => {
  if (res.headersSent) return next(e);
  const status =
      e instanceof mongoose.Error.VersionError
        ? 409
        : e instanceof ZodError
          ? 400
          : e.status || 500,
    knownCode =
      typeof e.code === "string" && /^[A-Z][A-Z0-9_]*$/.test(e.code)
        ? e.code
        : undefined;
  if (status >= 500 && !knownCode)
    console.error(
      JSON.stringify({
        level: "error",
        event: "http.error",
        requestId: req.requestId,
        method: req.method,
        path: req.path,
        error: e.message,
        stack: e.stack,
      }),
    );
  res
    .status(status)
    .json({
      success: false,
      error: {
        code:
          e instanceof mongoose.Error.VersionError
            ? "STALE_ROOM_VERSION"
            : e instanceof ZodError
              ? "VALIDATION_ERROR"
              : knownCode || "SERVER_ERROR",
        message:
          status >= 500 && !knownCode
            ? "Unexpected server error. Check backend logs."
            : e.message,
        requestId: req.requestId,
        details: e instanceof ZodError ? e.issues : undefined,
      },
    });
});
await mongoose.connect(process.env.MONGO_URI);
console.log("MongoDB connected");
await Track.updateMany(
  { title: "Midnight Signal", source: "Original generated audio" },
  {
    $set: { audioUrl: "/media/demo-1.wav", durationMs: 36000, isActive: false },
  },
);
for (let i = 0; i < demoTracks.length; i++) {
  const t = demoTracks[i];
  await Track.updateOne(
    { title: t.title, source: "Original generated audio" },
    {
      $set: {
        ...t,
        durationMs: 36000,
        audioUrl: "/media/demo-" + (i + 1) + ".wav",
        artworkUrl: "/media/artwork/demo-" + (i + 1) + ".svg",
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
for (const room of await Room.find({
  status: "ACTIVE",
  "playback.isPlaying": true,
}).populate("playback.trackId")) {
  const duration = Number(room.playback.trackId?.durationMs || 0),
    remaining =
      duration -
      room.playback.positionMs -
      (Date.now() - room.playback.updatedAtServer);
  if (duration) scheduleTrackEnd(room.code, room.playback.version, remaining);
}
server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(
      "JamRoom API is already using port " +
        cfg.port +
        ". Reuse that server or stop it before starting another.",
    );
    void Promise.allSettled([redis.quit(), mongoose.disconnect()]).then(() => {
      process.exitCode = 1;
    });
    return;
  }
  throw error;
});
server.listen(cfg.port, "0.0.0.0", () =>
  console.log(
    JSON.stringify({
      level: "info",
      event: "server.listening",
      port: cfg.port,
    }),
  ),
);
let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(
    JSON.stringify({ level: "info", event: "server.shutdown", signal }),
  );
  for (const timer of trackEndTimers.values()) clearTimeout(timer);
  trackEndTimers.clear();
  const force = setTimeout(() => {
    console.error("Shutdown timed out; forcing exit.");
    process.exit(1);
  }, 10000);
  force.unref();
  try {
    await new Promise((resolve) => io.close(resolve));
    await Promise.allSettled([redis.quit(), mongoose.disconnect()]);
    clearTimeout(force);
    console.log(
      JSON.stringify({ level: "info", event: "server.shutdown.complete" }),
    );
    process.exitCode = 0;
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "server.shutdown.error",
        error: error.message,
      }),
    );
    process.exitCode = 1;
  }
}
process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
