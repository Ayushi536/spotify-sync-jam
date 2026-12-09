import { useEffect, useState } from "react";

export default function LibraryPage({ auth: a, api, err, Sidebar, Top }) {
  (([saved, Saved] = useState([])),
    ([results, Results] = useState([])),
    ([query, Query] = useState("")),
    ([error, ErrorText] = useState("")),
    ([busy, Busy] = useState(false)));
  const reload = () =>
    api(a.token)
      .get("/library")
      .then((r) => Saved(r.data.data || []))
      .catch((e) => ErrorText(err(e)));
  useEffect(() => {
    reload();
  }, [a.token]);
  useEffect(() => {
    if (!query.trim()) {
      Results([]);
      return;
    }
    let live = true;
    const timer = setTimeout(
      () =>
        api(a.token)
          .get("/tracks", { params: { search: query } })
          .then(
            (r) =>
              live &&
              Results(
                (r.data.data || []).filter((t) => /^[a-f\d]{24}$/i.test(t.id)),
              ),
          )
          .catch((e) => live && ErrorText(err(e))),
      250,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, a.token]);
  async function toggle(track, isSaved) {
    Busy(true);
    try {
      if (isSaved) await api(a.token).delete("/library/" + track.id);
      else await api(a.token).put("/library/" + track.id);
      await reload();
    } catch (e) {
      ErrorText(err(e));
    } finally {
      Busy(false);
    }
  }
  return (
    <div className="layout">
      <Sidebar user={a.user} logout={a.logout} active="library" />
      <main className="main">
        <Top user={a.user} logout={a.logout} />
        <section className="page-hero">
          <p className="eyebrow">YOUR MUSIC, YOUR SPACE</p>
          <h1>Your library</h1>
          <p>Save the tracks you want to find again.</p>
        </section>
        {error && <p className="error">{error}</p>}
        <section className="library-panel">
          <label className="library-search">
            Find songs to save
            <input
              value={query}
              onChange={(e) => Query(e.target.value)}
              placeholder="Search demo songs by title or mood"
            />
          </label>
          {query && (
            <div className="library-results">
              {results.map((t) => (
                <article className="library-track" key={t.id}>
                  <span className="library-disc">♫</span>
                  <span>
                    <b>{t.title}</b>
                    <small>
                      {t.artist} · {t.genre || "Original"}
                    </small>
                  </span>
                  <button
                    disabled={busy || saved.some((x) => x.id === t.id)}
                    onClick={() => toggle(t, false)}
                  >
                    {saved.some((x) => x.id === t.id) ? "Saved" : "＋ Save"}
                  </button>
                </article>
              ))}
              {!results.length && (
                <p className="muted">
                  No local match yet. Search a demo track title, or add a
                  catalogue track to a room first.
                </p>
              )}
            </div>
          )}
          <div className="library-heading">
            <div>
              <p className="eyebrow">COLLECTED TRACKS</p>
              <h2>{saved.length} saved</h2>
            </div>
          </div>
          {!saved.length ? (
            <div className="library-empty">
              <span>♫</span>
              <h3>Your next favorite goes here.</h3>
              <p>Search above, or save tracks from room search.</p>
            </div>
          ) : (
            <div className="library-grid">
              {saved.map((t) => (
                <article className="library-card" key={t.id}>
                  <div className="library-cover">♫</div>
                  <b>{t.title}</b>
                  <small>{t.artist}</small>
                  <small>{t.genre || t.licence || "Saved track"}</small>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => toggle(t, true)}
                  >
                    Remove from library
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
