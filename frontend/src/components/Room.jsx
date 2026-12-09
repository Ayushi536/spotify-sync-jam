import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { io } from "socket.io-client";
import SyncDiagnostics from "../components/SyncDiagnostics.jsx";
import RoomPlayer from "./room/RoomPlayer.jsx";
import RoomSocialPanel from "./room/RoomSocialPanel.jsx";
import RoomMembersPanel from "./room/RoomMembersPanel.jsx";
export default function Room({
  initial,
  onLeave,
  auth: a,
  api,
  err,
  apiBase,
  PUBLIC_APP_URL,
  Sidebar,
  Top,
  LoadingScreen,
  SyncDiagnostics,
  time,
  clock,
  copyText,
}) {
  const [room, R] = useState(initial),
    [offset, O] = useState(0),
    [drift, D] = useState(0),
    [rtt, PingRTT] = useState(null),
    [connection, Connection] = useState("connecting"),
    [lastResync, LastResync] = useState(null),
    [resyncing, Resyncing] = useState(false),
    [seconds, S] = useState(0),
    [query, Q] = useState(""),
    [tracks, T] = useState([]),
    [error, X] = useState(""),
    [notice, Notice] = useState(""),
    [audioError, AX] = useState(""),
    [tap, Tap] = useState(false),
    [volume, V] = useState(1),
    [tab, Tab] = useState("queue"),
    [messages, Msg] = useState([]),
    [draft, F] = useState(""),
    [copied, Copy] = useState(false),
    [uploading, U] = useState(false),
    [roomLicence, RoomLicence] = useState(""),
    [globalLicence, GlobalLicence] = useState(""),
    [connecting, Connecting] = useState(true),
    [onlineIds, OnlineIds] = useState([]),
    [floatingReactions, FloatingReactions] = useState([]),
    socket = useRef(null),
    audio = useRef(null),
    gain = useRef(null),
    audioCtx = useRef(null),
    ver = useRef(-1),
    end = useRef(null);
  const code = room.code,
    me = room.members.find((m) => m.userId === a.user.id),
    canControl = ["host", "DJ"].includes(me?.role),
    track = room.playback.track,
    queue = room.queue || [],
    invite = new URL(
      "/?room=" + encodeURIComponent(code),
      PUBLIC_APP_URL,
    ).toString();
  function expected() {
    const p = room.playback;
    return p.isPlaying
      ? p.positionMs + (Date.now() + offset - p.updatedAtServer)
      : p.positionMs;
  }
  async function refreshSnapshot() {
    try {
      const r = await api(a.token).get("/rooms/" + code);
      const latest = r.data.data;
      if (latest.version >= ver.current) {
        ver.current = latest.version;
        R(latest);
        return latest;
      }
    } catch (e) {
      X(err(e));
    }
    return null;
  }
  function accept(s, authoritative = false) {
    if (s.version < ver.current) return;
    if (!authoritative && ver.current >= 0 && s.version > ver.current + 1) {
      void refreshSnapshot();
      return;
    }
    ver.current = s.version;
    R(s);
  }
  async function uploadTrack(file, scope, licence) {
    if (!file) return;
    if (!licence.trim()) {
      X("Enter the track licence before uploading.");
      return;
    }
    U(true);
    try {
      const params = new URLSearchParams({
        title: file.name.replace(/\.[^.]+$/, ""),
        artist: a.user.name,
        licence: licence.trim(),
        ...(scope === "room" ? { room: code } : {}),
      });
      await axios.post(
        apiBase + "/api/v1/tracks/upload?" + params.toString(),
        file,
        {
          headers: {
            Authorization: "Bearer " + a.token,
            "Content-Type": file.type,
          },
        },
      );
      const r = await api(a.token).get("/tracks", {
        params: { search: query, room: code },
      });
      T(r.data.data);
      X("");
      Notice(
        "Track added to the " +
          (scope === "room" ? "room" : "global") +
          " library.",
      );
    } catch (e) {
      X(err(e));
    } finally {
      U(false);
    }
  }
  function manage(action, data = {}) {
    return new Promise((ok, no) =>
      socket.current?.emit("room:manage", { code, action, ...data }, (r) =>
        r?.success
          ? ok(r)
          : no(Error(r?.error || r?.message || "Action failed")),
      ),
    );
  }
  async function manualResync() {
    if (!socket.current?.connected) return;
    Resyncing(true);
    try {
      const t0 = Date.now(),
        ping = await new Promise((ok, no) =>
          socket.current.emit("time:ping", {}, (r) =>
            r ? ok(r) : no(Error("Clock check failed")),
          ),
        ),
        t1 = Date.now(),
        nextOffset = ping.serverNow - (t0 + (t1 - t0) / 2);
      O(nextOffset);
      PingRTT(t1 - t0);
      const joined = await new Promise((ok, no) =>
        socket.current.emit("room:join", { code }, (r) =>
          r?.success ? ok(r) : no(Error(r?.message || "Room sync failed")),
        ),
      );
      accept(joined.data, true);
      const p = joined.data.playback;
      if (audio.current && audio.current.readyState >= 1) {
        if (p.isPlaying) {
          audio.current.currentTime = Math.max(
            0,
            (p.positionMs + Date.now() + nextOffset - p.updatedAtServer) / 1000,
          );
          audio.current.play().catch(() => Tap(true));
        } else audio.current.pause();
      }
      LastResync(Date.now());
      Connection("connected");
      Notice("Room synced to the latest playback position.");
    } catch (e) {
      X(e.message);
    } finally {
      Resyncing(false);
    }
  }
  function audioStart() {
    const el = audio.current;
    if (!el) return;
    try {
      if (!audioCtx.current) {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        const ctx = new Context(),
          source = ctx.createMediaElementSource(el),
          node = ctx.createGain();
        node.gain.value = volume;
        source.connect(node);
        node.connect(ctx.destination);
        audioCtx.current = ctx;
        gain.current = node;
      }
      audioCtx.current.resume();
    } catch {
      el.volume = Math.min(1, volume);
    }
  }
  useEffect(() => {
    let live = true;
    const s = io(apiBase, { auth: { token: a.token } });
    socket.current = s;
    s.on("connect", async () => {
      Connection("connected");
      Connecting(true);
      try {
        const samples = [];
        for (let i = 0; i < 6; i++) {
          const t0 = Date.now(),
            r = await new Promise((ok) => s.emit("time:ping", { t0 }, ok)),
            t3 = Date.now();
          samples.push({
            rtt: t3 - t0,
            offset: r.serverNow - (t0 + (t3 - t0) / 2),
          });
        }
        samples.sort((x, y) => x.rtt - y.rtt);
        const best = samples.slice(0, 3);
        const calibratedOffset =
          best.map((x) => x.offset).sort((x, y) => x - y)[1] || 0;
        O(calibratedOffset);
        PingRTT(best[Math.floor(best.length / 2)]?.rtt ?? null);
        LastResync(Date.now());
        const joined = await new Promise((ok) =>
          s.emit("room:join", { code }, ok),
        );
        if (live && joined.success) {
          accept(joined.data, true);
          const playback = joined.data.playback;
          if (audio.current && audio.current.readyState >= 1) {
            if (playback.isPlaying) {
              audio.current.currentTime = Math.max(
                0,
                (playback.positionMs +
                  Date.now() +
                  calibratedOffset -
                  playback.updatedAtServer) /
                  1000,
              );
              audio.current.play().catch(() => Tap(true));
            } else audio.current.pause();
          }
          LastResync(Date.now());
          api(a.token)
            .get("/rooms/" + code + "/messages")
            .then((r) => Msg(r.data.data))
            .catch(() => {});
          Connecting(false);
        } else if (live) {
          X(joined.message);
          Connecting(false);
        }
      } catch {
        if (live) {
          X("Room connection failed");
          Connecting(false);
        }
      }
    });
    s.on("playback:state", accept);
    s.on("room:updated", accept);
    s.on("room:closed", () => {
      X("This room was closed.");
      onLeave();
    });
    s.on("room:left", onLeave);
    s.on("room:kicked", () => {
      X("An admin removed you from this room.");
      onLeave();
    });
    s.on("queue:updated", (v) => {
      if (v.version < ver.current) return;
      if (ver.current >= 0 && v.version > ver.current + 1) {
        void refreshSnapshot();
        return;
      }
      ver.current = v.version;
      R((p) => ({ ...p, version: v.version, queue: v.queue }));
    });
    s.on("skip:progress", (skipVoteProgress) => {
      if (skipVoteProgress.version > ver.current + 1) {
        void refreshSnapshot();
        return;
      }
      ver.current = Math.max(
        ver.current,
        skipVoteProgress.version || ver.current,
      );
      R((p) => ({ ...p, skipVoteProgress }));
    });
    s.on("room:presence", (v) => OnlineIds(v.userIds || []));
    s.on("room:reaction", (v) => {
      const id = Date.now() + Math.random();
      FloatingReactions((p) => [...p, { ...v, id }]);
      setTimeout(
        () => FloatingReactions((p) => p.filter((x) => x.id !== id)),
        2200,
      );
    });
    s.on("chat:message", (m) =>
      Msg((p) => (p.some((x) => x.id === m.id) ? p : [...p, m])),
    );
    s.on("chat:reaction", (v) =>
      Msg((p) =>
        p.map((m) => (m.id === v.id ? { ...m, reactions: v.reactions } : m)),
      ),
    );
    s.on("disconnect", () => {
      Connection("reconnecting");
      Connecting(true);
    });
    s.on("connect_error", () => {
      Connection("offline");
      X("Realtime connection failed");
      Connecting(false);
    });
    const tick = () => {
      if (document.visibilityState === "visible" && s.connected) {
        const t0 = Date.now();
        s.emit("time:ping", { t0 }, (r) => {
          if (r) {
            O(r.serverNow - (t0 + (Date.now() - t0) / 2));
            PingRTT(Date.now() - t0);
          }
        });
      }
    };
    document.addEventListener("visibilitychange", tick);
    const timer = setInterval(tick, 30000);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      s.disconnect();
      audioCtx.current?.close();
    };
  }, [a.token, code]);
  useEffect(() => {
    let live = true;
    api(a.token)
      .get("/rooms/" + code + "/messages")
      .then((r) => live && Msg(r.data.data))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [a.token, code]);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, tab]);
  useEffect(() => {
    const timer = setInterval(() => {
      const el = audio.current;
      if (!el || el.paused || !room.playback.isPlaying) return;
      const delta = el.currentTime * 1000 - expected();
      D(Math.round(delta));
      S(el.currentTime);
      if (Math.abs(delta) > 500) {
        el.currentTime = Math.max(0, expected() / 1000);
        el.playbackRate = 1;
      } else if (Math.abs(delta) > 60)
        el.playbackRate = delta > 0 ? 0.97 : 1.03;
      else el.playbackRate = 1;
    }, 1000);
    return () => clearInterval(timer);
  }, [room, offset]);
  const [preloadTrack, PreloadTrack] = useState(null);
  useEffect(() => {
    const next = queue[0]?.track;
    if (!next || !room.playback.isPlaying) {
      PreloadTrack(null);
      return;
    }
    const remaining = (track?.durationMs || 0) - expected(),
      timer = setTimeout(
        () => PreloadTrack(next),
        Math.max(0, remaining - 15000),
      );
    return () => clearTimeout(timer);
  }, [queue[0]?.id, track?.id, room.playback.version, room.playback.isPlaying]);
  useEffect(() => {
    const el = audio.current;
    if (!el || !track) return;
    const sync = () => {
      const player = audio.current;
      if (!player) return;
      if (room.playback.isPlaying) {
        const pos = Math.max(0, expected() / 1000);
        if (player.readyState >= 1 && Math.abs(player.currentTime - pos) > 0.25)
          player.currentTime = pos;
        player
          .play()
          .then(() => {
            Tap(false);
            AX("");
          })
          .catch(() => Tap(true));
      } else {
        player.pause();
        if (player.readyState >= 1)
          player.currentTime = Math.max(0, room.playback.positionMs / 1000);
      }
    };
    if (el.readyState >= 1) sync();
    else el.addEventListener("loadedmetadata", sync, { once: true });
    return () => el.removeEventListener("loadedmetadata", sync);
  }, [track?.id, room.playback.version, room.playback.isPlaying]);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(
      () =>
        api(a.token)
          .get("/tracks", { params: { search: query, room: code } })
          .then((r) => live && T(r.data.data))
          .catch((e) => live && X(err(e))),
      350,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, a.token, code]);
  function emit(event, data = {}) {
    return new Promise((ok, no) => {
      if (!socket.current?.connected) return no(Error("Realtime disconnected"));
      const versioned = [
          "playback:command",
          "queue:add",
          "queue:vote",
          "queue:remove",
          "queue:reorder",
          "skip:vote",
        ].includes(event),
        payload = {
          code,
          ...data,
          ...(versioned
            ? {
                expectedVersion: ver.current >= 0 ? ver.current : undefined,
                commandId:
                  globalThis.crypto?.randomUUID?.() ||
                  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(
                    /[xy]/g,
                    (c) => {
                      const r = (Math.random() * 16) | 0;
                      return (c === "x" ? r : (r & 3) | 8).toString(16);
                    },
                  ),
              }
            : {}),
        };
      socket.current.emit(event, payload, (r) => {
        if (r?.success) return ok(r);
        if (
          r?.code === "STALE_ROOM_VERSION" ||
          r?.code === "DUPLICATE_COMMAND" ||
          r?.data?.room
        )
          void refreshSnapshot();
        no(Error(r?.error || r?.message || "Action failed"));
      });
    });
  }
  async function command(action, positionMs) {
    if (action === "PLAY" && audio.current) {
      audioStart();
      audio.current
        .play()
        .then(() => Tap(false))
        .catch(() => Tap(true));
    }
    try {
      await emit("playback:command", { action, positionMs });
      X("");
    } catch (e) {
      X(e.message);
    }
  }
  async function queueAction(event, data) {
    try {
      await emit(event, data);
      X("");
      return true;
    } catch (e) {
      X(e.message);
      return false;
    }
  }
  async function send(e) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    try {
      await emit("chat:message", { text });
      F("");
      X("");
    } catch (e) {
      X(e.message);
    }
  }
  async function react(messageId, emoji) {
    try {
      await emit("chat:reaction", { messageId, emoji });
      X("");
    } catch (e) {
      X(e.message);
    }
  }
  async function share() {
    try {
      if (navigator.share)
        await navigator.share({
          title: room.name,
          text: "Join my Jam Room",
          url: invite,
        });
      else {
        await copyText(invite);
        Copy(true);
        setTimeout(() => Copy(false), 2000);
      }
    } catch (e) {
      if (e.name !== "AbortError")
        X("Select the invite link field and copy it.");
    }
  }
  async function leaveRoom() {
    try {
      await api(a.token).post("/rooms/" + code + "/leave");
      onLeave();
    } catch (e) {
      X(err(e));
    }
  }

  return (
    <div className="layout room-layout">
      <Sidebar user={a.user} logout={a.logout} />
      <main className="main">
        <Top user={a.user} logout={a.logout} />
        {connecting && (
          <LoadingScreen message="Joining everyone in the room?" />
        )}
        <section className="room-banner">
          <div className="banner-art">â™«</div>
          <div className="banner-copy">
            <p className="eyebrow">JAM ROOM Â· {code}</p>
            <h1>{room.name}</h1>
            <p>
              {room.members.length} listening <span>â€¢</span>{" "}
              {track?.title || "Shared listening room"}
            </p>
            <div className="invite">
              <input
                readOnly
                value={invite}
                onFocus={(e) => e.target.select()}
                aria-label="Invite link"
              />
              <button className="primary" onClick={share}>
                {copied
                  ? "Copied âœ“"
                  : navigator.share
                    ? "Share room â†—"
                    : "Copy invite link â†—"}
              </button>
            </div>
          </div>
        </section>
        {error && <p className="error">{error}</p>}
        {notice && <p className="success-note">{notice}</p>}
        <div className="bar-label">
          <p className="eyebrow">LISTENING NOW</p>
          <span className="sync">
            â— {Math.abs(drift) < 100 ? "IN SYNC" : "SYNCING"}{" "}
            <b>
              {drift > 0 ? "+" : ""}
              {drift} ms
            </b>
          </span>
        </div>
        <SyncDiagnostics
          connection={connection}
          offset={offset}
          rtt={rtt}
          drift={drift}
          lastResync={lastResync ? clock(lastResync) : null}
          resyncing={resyncing}
          connecting={connecting}
          onResync={manualResync}
        />
        <section className="room-grid">
          <RoomPlayer
            a={a}
            me={me}
            canControl={canControl}
            track={track}
            room={room}
            floatingReactions={floatingReactions}
            audio={audio}
            apiBase={apiBase}
            preloadTrack={preloadTrack}
            S={S}
            audioError={audioError}
            AX={AX}
            tap={tap}
            audioStart={audioStart}
            Tap={Tap}
            time={time}
            seconds={seconds}
            command={command}
            queueAction={queueAction}
            volume={volume}
            V={V}
            gain={gain}
          />
          <RoomSocialPanel
            tab={tab}
            Tab={Tab}
            queue={queue}
            messages={messages}
            me={me}
            a={a}
            canControl={canControl}
            queueAction={queueAction}
            query={query}
            Q={Q}
            tracks={tracks}
            room={room}
            uploading={uploading}
            roomLicence={roomLicence}
            RoomLicence={RoomLicence}
            uploadTrack={uploadTrack}
            globalLicence={globalLicence}
            GlobalLicence={GlobalLicence}
            draft={draft}
            F={F}
            send={send}
            end={end}
            react={react}
            clock={clock}
          />
        </section>
        <RoomMembersPanel
          room={room}
          me={me}
          onlineIds={onlineIds}
          manage={manage}
          a={a}
          X={X}
        />
      </main>
    </div>
  );
}
