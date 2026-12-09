export default function SyncDiagnostics({
  connection,
  offset,
  rtt,
  drift,
  lastResync,
  resyncing,
  connecting,
  onResync,
}) {
  return (
    <section
      className="sync-diagnostics"
      aria-label="Playback synchronization diagnostics"
    >
      <strong>Sync diagnostics</strong>
      <span>
        Connection <b>{connection}</b>
      </span>
      <span>
        Clock offset <b>{Math.round(offset)} ms</b>
      </span>
      <span>
        Ping <b>{rtt === null ? "—" : `${rtt} ms`}</b>
      </span>
      <span>
        Current drift <b>{drift} ms</b>
      </span>
      <span>
        Last resync <b>{lastResync || "Not yet"}</b>
      </span>
      <button
        className="manage-button"
        disabled={resyncing || connecting || connection !== "connected"}
        onClick={onResync}
      >
        {resyncing ? "Resyncing…" : "Resync now"}
      </button>
    </section>
  );
}
