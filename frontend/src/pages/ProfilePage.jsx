import { useEffect, useState } from "react";

export default function ProfilePage({ auth: a, api, err, Sidebar, Top }) {
  (([name, Name] = useState(a.user.name || "")),
    ([bio, Bio] = useState("")),
    ([avatar, Avatar] = useState(a.user.avatarUrl || "")),
    ([genres, Genres] = useState((a.user.favoriteGenres || []).join(", "))),
    ([notice, Notice] = useState("")),
    ([error, ErrorText] = useState("")),
    ([busy, Busy] = useState(false)));
  useEffect(() => {
    api(a.token)
      .get("/profile")
      .then((r) => {
        const p = r.data.data;
        Name(p.name || "");
        Bio(p.bio || "");
        Avatar(p.avatarUrl || "");
        Genres((p.favoriteGenres || []).join(", "));
      })
      .catch((e) => ErrorText(err(e)));
  }, [a.token]);
  async function save(e) {
    e.preventDefault();
    Busy(true);
    Notice("");
    ErrorText("");
    try {
      const r = await api(a.token).patch("/profile", {
        name,
        bio,
        avatarUrl: avatar,
        favoriteGenres: genres
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean)
          .slice(0, 8),
      });
      a.save({ token: a.token, user: r.data.data });
      Notice("Profile saved.");
    } catch (e) {
      ErrorText(err(e));
    } finally {
      Busy(false);
    }
  }
  return (
    <div className="layout">
      <Sidebar
        user={{ ...a.user, name, avatarUrl: avatar }}
        logout={a.logout}
        active="profile"
      />
      <main className="main">
        <Top user={a.user} logout={a.logout} />
        <section className="page-hero">
          <p className="eyebrow">MAKE IT YOURS</p>
          <h1>Your profile</h1>
          <p>A little about you and what you love listening to.</p>
        </section>
        <form className="profile-editor" onSubmit={save}>
          <div className="profile-preview">
            {avatar ? (
              <img src={avatar} alt="Profile preview" />
            ) : (
              <span>{name[0]?.toUpperCase() || "J"}</span>
            )}
            <div>
              <b>{name || "Your name"}</b>
              <small>{a.user.email}</small>
            </div>
          </div>
          <label>
            Display name
            <input
              value={name}
              onChange={(e) => Name(e.target.value)}
              maxLength="40"
              required
            />
          </label>
          <label>
            Avatar image URL
            <input
              type="url"
              value={avatar}
              onChange={(e) => Avatar(e.target.value)}
              placeholder="https://…"
            />
          </label>
          <label>
            About you
            <textarea
              value={bio}
              onChange={(e) => Bio(e.target.value)}
              maxLength="240"
              rows="4"
              placeholder="What do you love listening to?"
            />
          </label>
          <label>
            Favorite genres
            <input
              value={genres}
              onChange={(e) => Genres(e.target.value)}
              placeholder="Indie pop, Bollywood, jazz"
            />
          </label>
          <small className="muted">
            Separate genres with commas (up to 8).
          </small>
          {error && <p className="error">{error}</p>}
          {notice && <p className="success-note">{notice}</p>}
          <button className="primary" disabled={busy}>
            {busy ? "Saving…" : "Save profile"}
          </button>
        </form>
      </main>
    </div>
  );
}
