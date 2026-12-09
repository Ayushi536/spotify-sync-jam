export default function RoomPlayer({
  a,
  me,
  canControl,
  track,
  room,
  floatingReactions,
  audio,
  apiBase,
  preloadTrack,
  S,
  audioError,
  AX,
  tap,
  audioStart,
  Tap,
  time,
  seconds,
  command,
  queueAction,
  volume,
  V,
  gain,
}) {
  return (
    <article className="player-card">
      <div className="album">
        <div className="floating-reactions" aria-live="polite">
          {floatingReactions.map((x) => (
            <span key={x.id} title={x.name}>
              {x.emoji}
            </span>
          ))}
        </div>
        <div className="orbit" />
        <span>â™«</span>
        <div className="equalizer">
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
      </div>
      <div className="track-meta">
        <div>
          <p className="eyebrow">
            {room.playback.isPlaying ? "NOW PLAYING" : "READY WHEN YOU ARE"}
          </p>
          <h2>{track?.title || "No track selected"}</h2>
          <p>{track?.artist || "Search and add a track"}</p>
          <small>
            {track?.attribution} Â· {track?.licence}
          </small>
        </div>
        <button className="heart" aria-label="Like track">
          â™¡
        </button>
      </div>
      <audio
        className="room-audio"
        ref={audio}
        crossOrigin="anonymous"
        playsInline
        src={
          track?.audioUrl
            ? new URL(track.audioUrl, apiBase).toString()
            : undefined
        }
        preload="auto"
        onTimeUpdate={(e) => S(e.currentTarget.currentTime)}
        onError={() =>
          AX("This track could not be loaded. Try another song result.")
        }
      />
      <audio
        className="preload-audio"
        aria-hidden="true"
        tabIndex={-1}
        crossOrigin="anonymous"
        preload="auto"
        src={
          preloadTrack?.audioUrl
            ? new URL(preloadTrack.audioUrl, apiBase).toString()
            : undefined
        }
      />
      {audioError && <p className="audio-error">{audioError}</p>}
      {tap && (
        <button
          className="secondary tap"
          onClick={() => {
            audioStart();
            audio.current
              ?.play()
              .then(() => Tap(false))
              .catch(() => AX("Check your device audio output."));
          }}
        >
          Tap to start audio
        </button>
      )}
      <div className="seek">
        <span>{time(seconds)}</span>
        <input
          type="range"
          min="0"
          max={Math.max(1, (track?.durationMs || 12000) / 1000)}
          step=".1"
          value={Math.min(seconds, (track?.durationMs || 12000) / 1000)}
          disabled={!canControl}
          onChange={(e) => {
            if (audio.current) {
              audio.current.currentTime = Number(e.target.value);
              S(Number(e.target.value));
            }
          }}
          onPointerUp={(e) =>
            canControl && command("SEEK", Number(e.currentTarget.value) * 1000)
          }
          onKeyUp={(e) =>
            canControl && command("SEEK", Number(e.currentTarget.value) * 1000)
          }
        />
        <span>{time((track?.durationMs || 0) / 1000)}</span>
      </div>
      <div className="controls">
        <button disabled={!canControl} onClick={() => command("SEEK", 0)}>
          â†º
        </button>
        <button
          className="play"
          disabled={!canControl}
          onClick={() => command(room.playback.isPlaying ? "PAUSE" : "PLAY")}
        >
          {room.playback.isPlaying ? "â…¡" : "â–¶"}
        </button>
        <button disabled={!canControl} onClick={() => command("SKIP")}>
          â† 
        </button>
      </div>
      {me && me.role !== "host" && me.role !== "admin" && (
        <button
          className={
            room.skipVotes?.includes(a.user.id)
              ? "skip-vote active"
              : "skip-vote"
          }
          onClick={() => queueAction("skip:vote", {})}
        >
          {room.skipVotes?.includes(a.user.id)
            ? "Remove skip vote"
            : "Vote to skip"}{" "}
          <span>
            {room.skipVoteProgress?.votes || 0}/
            {room.skipVoteProgress?.needed || 1} ?{" "}
            {room.skipVoteProgress?.thresholdPct || 60}%
          </span>
        </button>
      )}
      <div className="volume-row">
        <label htmlFor="volume">YOUR VOLUME</label>
        <input
          id="volume"
          type="range"
          min="0"
          max="1.8"
          step=".05"
          value={volume}
          onChange={(e) => {
            const n = Number(e.target.value);
            V(n);
            if (gain.current) gain.current.gain.value = n;
            else if (audio.current) audio.current.volume = Math.min(1, n);
          }}
        />
        <span>{Math.round(volume * 100)}%</span>
      </div>
      <div className="player-foot">
        <span>â™« Shared playback</span>
        <span>
          {room.playback.isPlaying
            ? "Playing for everyone"
            : "Paused for everyone"}
        </span>
      </div>
    </article>
  );
}
