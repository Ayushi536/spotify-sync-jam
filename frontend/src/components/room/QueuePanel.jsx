export function QueuePanel({
  queue,
  me,
  a,
  canControl,
  queueAction,
  query,
  Q,
  tracks,
  room,
  uploading,
  roomLicence,
  RoomLicence,
  uploadTrack,
  globalLicence,
  GlobalLicence,
}) {
  return (
    <div className="queue-pane">
      <div className="pane-title">
        <div>
          <p className="eyebrow">UP NEXT</p>
          <h2>Room queue</h2>
        </div>
        <small>{queue.length} tracks</small>
      </div>
      {!queue.length && (
        <div className="empty">
          â™«<p>The queue is yours to shape.</p>
          <small>Search below and add a track.</small>
        </div>
      )}
      <div className="queue-list">
        {queue.map((item, i) => (
          <div className="queue-item" key={item.id}>
            <span className="num">{String(i + 1).padStart(2, "0")}</span>
            <span className="thumb">â™«</span>
            <div className="song">
              <b>{item.track.title}</b>
              <small>{item.track.artist}</small>
              <small>Added by {item.addedByName || "a listener"}</small>
            </div>
            <button
              className={item.votes.includes(a.user.id) ? "vote on" : "vote"}
              disabled={me?.role === "admin"}
              onClick={() => queueAction("queue:vote", { itemId: item.id })}
              aria-label="Vote for this song"
            >
              â†‘ {item.votes.length}
            </button>
            {canControl && (
              <div className="queue-tools">
                <button
                  disabled={i === 0}
                  aria-label="Move song up"
                  onClick={() =>
                    queueAction("queue:reorder", {
                      itemId: item.id,
                      toIndex: i - 1,
                    })
                  }
                >
                  â†‘
                </button>
                <button
                  disabled={i === queue.length - 1}
                  aria-label="Move song down"
                  onClick={() =>
                    queueAction("queue:reorder", {
                      itemId: item.id,
                      toIndex: i + 1,
                    })
                  }
                >
                  â†“
                </button>
              </div>
            )}
            {(item.addedBy === a.user.id || canControl) && (
              <button
                className="remove"
                onClick={() => queueAction("queue:remove", { itemId: item.id })}
                aria-label="Remove song"
              >
                Ã—
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="mood-picks" aria-label="Quick music searches">
        <span>QUICK PICKS</span>
        {[
          ["Bollywood feel-good", "happy bollywood songs"],
          ["Hindi party", "upbeat hindi party songs"],
          ["Happy pop", "feel good pop hits"],
          ["Indie energy", "upbeat indie songs"],
        ].map(([label, term]) => (
          <button type="button" key={term} onClick={() => Q(term)}>
            {label}
          </button>
        ))}
      </div>
      <label className="search-label">
        FIND A SONG
        <input
          value={query}
          onChange={(e) => Q(e.target.value)}
          placeholder="Search songs or artists; try Bollywood or pop"
        />
      </label>
      <div className="results">
        {tracks.map((t) => (
          <div className="search-result" key={t.id}>
            <button
              disabled={
                me?.role === "admin" ||
                (me?.role === "listener" &&
                  room.settings?.allowListenerAdd === false)
              }
              onClick={async () => {
                const startNow =
                  canControl &&
                  !room.playback.isPlaying &&
                  !queue.length &&
                  !room.playback.positionMs;
                if (
                  (await queueAction("queue:add", {
                    trackId: t.id,
                  })) &&
                  startNow
                )
                  command("SKIP");
              }}
            >
              <span>
                <b>{t.title}</b>
                <small>{t.artist}</small>
              </span>
              <strong>＋</strong>
            </button>
            {t.sourceUrl && (
              <a
                className="track-credit"
                href={t.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                Artist &amp; licence · Jamendo
              </a>
            )}
          </div>
        ))}
        {!tracks.length && (
          <small>No matching tracks. Try another search.</small>
        )}
      </div>
      <p className="catalog-note">
        45 original 36-second synthesized demos are included across five genres;
        they are demo tunes, not commercial song recordings. For a larger
        licensed catalogue, set JAMENDO_CLIENT_ID in the backend environment;
        tracks play in JamRoom with artist credits.
      </p>
      {me?.role === "host" && (
        <div className="upload-box">
          <label>
            Room track licence
            <input
              className="license-input"
              value={roomLicence}
              onChange={(e) => RoomLicence(e.target.value)}
              placeholder="e.g. CC BY 4.0 (only if verified)"
              required
            />
          </label>
          <label className="upload-label">
            Upload licensed room audio
            <input
              type="file"
              accept="audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/aac"
              disabled={uploading || !roomLicence.trim()}
              onChange={(e) =>
                uploadTrack(e.target.files?.[0], "room", roomLicence)
              }
            />
          </label>
        </div>
      )}
      {a.user.role === "ADMIN" && (
        <div className="upload-box">
          <label>
            Global track licence
            <input
              className="license-input"
              value={globalLicence}
              onChange={(e) => GlobalLicence(e.target.value)}
              placeholder="e.g. CC BY 4.0 (only if verified)"
              required
            />
          </label>
          <label className="upload-label">
            Upload licensed global audio
            <input
              type="file"
              accept="audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/aac"
              disabled={uploading || !globalLicence.trim()}
              onChange={(e) =>
                uploadTrack(e.target.files?.[0], "global", globalLicence)
              }
            />
          </label>
        </div>
      )}
    </div>
  );
}
