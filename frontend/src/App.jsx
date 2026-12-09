import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import axios from "axios";
import { io } from "socket.io-client";
import Room from "./components/Room.jsx";
import LibraryPage from "./pages/LibraryPage.jsx";
import ProfilePage from "./pages/ProfilePage.jsx";
const API =
    import.meta.env.VITE_API_URL ||
    window.location.protocol + "//" + window.location.hostname + ":5000",
  PUBLIC_APP_URL = (
    import.meta.env.VITE_PUBLIC_APP_URL || window.location.origin
  ).replace(/\/$/, ""),
  Auth = createContext(null),
  useAuth = () => useContext(Auth);
const api = (t) =>
    axios.create({
      baseURL: API + "/api/v1",
      headers: { Authorization: "Bearer " + t },
    }),
  err = (e) =>
    e.code === "ERR_NETWORK"
      ? "Cannot reach JamRoom. Start the backend and make sure it is using the same computer address."
      : e.response?.data?.error?.message || e.message || "Something went wrong";
function AuthProvider({ children }) {
  const [token, setToken] = useState(localStorage.getItem("jam-token") || ""),
    [user, setUser] = useState(
      JSON.parse(localStorage.getItem("jam-user") || "null"),
    );
  const value = useMemo(
    () => ({
      token,
      user,
      save: (d) => {
        localStorage.setItem("jam-token", d.token);
        localStorage.setItem("jam-user", JSON.stringify(d.user));
        setToken(d.token);
        setUser(d.user);
      },
      logout: () => {
        localStorage.removeItem("jam-token");
        localStorage.removeItem("jam-user");
        setToken("");
        setUser(null);
      },
    }),
    [token, user],
  );
  useEffect(() => {
    if (!token) return;
    let live = true;
    axios
      .get(API + "/api/v1/auth/me", {
        headers: { Authorization: "Bearer " + token },
      })
      .then((r) => {
        if (!live) return;
        const d = r.data.data;
        setUser(d.user);
        localStorage.setItem("jam-user", JSON.stringify(d.user));
        if (d.token) {
          localStorage.setItem("jam-token", d.token);
          setToken(d.token);
        }
      })
      .catch((e) => {
        if (live && e.response?.status === 401) {
          localStorage.removeItem("jam-token");
          localStorage.removeItem("jam-user");
          setToken("");
          setUser(null);
        }
      });
    return () => {
      live = false;
    };
  }, [token]);
  return <Auth.Provider value={value}>{children}</Auth.Provider>;
}
function LoadingScreen({ message = "Getting your room readyâ€¦" }) {
  return (
    <div className="loading-screen" role="status" aria-live="polite">
      <div className="loader-disc">
        <span>j</span>
      </div>
      <strong>jamroom</strong>
      <div className="loader-line">
        <i />
      </div>
      <p>{message}</p>
    </div>
  );
}
function Login() {
  const a = useAuth(),
    [mode, M] = useState("login"),
    [name, N] = useState(""),
    [email, E] = useState(""),
    [password, P] = useState(""),
    [error, X] = useState(""),
    [busy, B] = useState(false);
  async function submit(e) {
    e.preventDefault();
    B(true);
    X("");
    try {
      const r = await axios.post(
        API + "/api/v1/auth/" + mode,
        mode === "login" ? { email, password } : { name, email, password },
      );
      a.save(r.data.data);
    } catch (e) {
      X(err(e));
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    if (!error.startsWith("Cannot reach JamRoom.")) return;
    let active = true;
    const check = async () => {
      try {
        await axios.get(API + "/health", { timeout: 2500 });
        if (active) X("");
      } catch {}
    };
    check();
    const timer = setInterval(check, 2500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [error]);
  return (
    <main className="auth">
      <section className="auth-art">
        <div className="vinyl">â™«</div>
        <h2>
          Same song.
          <br />
          <em>Same moment.</em>
        </h2>
        <p>One room. Every beat together.</p>
      </section>
      <form className="auth-card" onSubmit={submit}>
        <a className="brand">
          <b>j</b> jamroom
        </a>
        <p className="eyebrow">LISTEN TOGETHER</p>
        <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p className="muted">
          {mode === "login"
            ? "Sign in to pick up where your room left off."
            : "Make a room and bring your people in."}
        </p>
        {mode === "register" && (
          <label>
            Name
            <input
              value={name}
              onChange={(e) => N(e.target.value)}
              autoComplete="name"
              required
            />
          </label>
        )}
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => E(e.target.value)}
            autoComplete="email"
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            minLength="8"
            value={password}
            onChange={(e) => P(e.target.value)}
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            required
          />
        </label>
        <div className="auth-help">
          <b>Using an Admin account?</b> If you already signed up with the email
          listed in <code>backend/.env</code> as <code>ADMIN_EMAILS</code>,
          choose <b>Log in</b>. If it is a new account, add that email first,
          restart the backend, then choose <b>Sign up</b>.
        </div>
        {error && <p className="error">{error}</p>}
        <button className="primary full" disabled={busy}>
          {busy ? "Signing you inâ€¦" : mode === "login" ? "Log in" : "Sign up"}
        </button>
        <button
          type="button"
          className="quiet"
          onClick={() => M(mode === "login" ? "register" : "login")}
        >
          {mode === "login"
            ? "New here? Create an account"
            : "Already registered? Log in"}
        </button>
        {busy && (
          <LoadingScreen
            message={
              mode === "login"
                ? "Signing you inâ€¦"
                : "Creating your accountâ€¦"
            }
          />
        )}
      </form>
    </main>
  );
}
function Sidebar({ user, logout, active = "home" }) {
  return (
    <aside className="sidebar">
      <a className="brand" href="/?page=home">
        <b>j</b> jamroom
      </a>
      <p className="eyebrow">MENU</p>
      <a
        className={"nav " + (active === "home" ? "active" : "")}
        href="/?page=home"
      >
        <span>⌂</span> Home
      </a>
      <a
        className={"nav " + (active === "library" ? "active" : "")}
        href="/?page=library"
      >
        <span>♫</span> Your library
      </a>
      <a className="nav" href="/?page=home">
        <span>♬</span> Listening rooms
      </a>
      <button
        className="profile profile-link"
        onClick={() => location.assign("/?page=profile")}
      >
        <i>
          {user.avatarUrl ? (
            <img src={user.avatarUrl} alt="" />
          ) : (
            user.name[0]?.toUpperCase()
          )}
        </i>
        <span>
          <b>{user.name}</b>
          <small>
            {active === "profile"
              ? "Edit your profile"
              : user.role === "ADMIN"
                ? "Admin account"
                : "Free listener"}
          </small>
        </span>
      </button>
      <button className="logout-link" onClick={logout}>
        Log out
      </button>
    </aside>
  );
}
function Top({ user, logout }) {
  return (
    <header className="top">
      <div className="arrows">
        <button>â€¹</button>
        <button>â€º</button>
      </div>
      <button className="profile-pill" onClick={logout}>
        <i>{user.name[0]?.toUpperCase()}</i>
        {user.name}âŒ„
      </button>
    </header>
  );
}
function Home({ onRoom }) {
  const a = useAuth(),
    invite = new URLSearchParams(location.search).get("room") || "";
  const [name, N] = useState("Late Night Listening"),
    [code, C] = useState(invite),
    [visibility, Visibility] = useState("private"),
    [cover, Cover] = useState(""),
    [publicRooms, PublicRooms] = useState([]),
    [error, X] = useState(""),
    [busy, B] = useState(false),
    attempted = useRef(false);
  async function join(c) {
    B(true);
    X("");
    try {
      const r = await api(a.token).post(
        "/rooms/" + c.trim().toUpperCase() + "/join",
      );
      onRoom(r.data.data);
    } catch (e) {
      X(err(e));
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    if (invite && !attempted.current) {
      attempted.current = true;
      join(invite);
    }
  }, [a.token]);
  useEffect(() => {
    let live = true;
    axios
      .get(API + "/api/v1/rooms/public")
      .then((r) => live && PublicRooms(r.data.data || []))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (
      ![
        "Unexpected server error. Check backend logs.",
        "Unexpected server error.",
      ].includes(error) &&
      !error.startsWith("Cannot reach JamRoom.")
    )
      return;
    let active = true;
    const check = async () => {
      try {
        const r = await api(a.token).get("/tracks");
        if (active && r.data.data?.length) X("");
      } catch {}
    };
    check();
    const timer = setInterval(check, 2500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [error, a.token]);
  async function create(e) {
    e.preventDefault();
    B(true);
    X("");
    try {
      const r = await api(a.token).post("/rooms", {
        name,
        visibility,
        coverUrl: cover.trim() || undefined,
      });
      onRoom(r.data.data);
    } catch (e) {
      X(err(e));
    } finally {
      B(false);
    }
  }
  return (
    <div className="layout">
      <Sidebar user={a.user} logout={a.logout} />
      <main className="main">
        <Top user={a.user} logout={a.logout} />
        {busy && <LoadingScreen message="Opening your listening room?" />}
        <section className="hero">
          <div>
            <p className="eyebrow">A ROOM FOR YOUR PEOPLE</p>
            <h1>
              Good music.
              <br />
              <em>Better together.</em>
            </h1>
            <p>Start a room, share the invite, listen in sync.</p>
          </div>
          <div className="hero-vinyl">?</div>
        </section>
        <p className="eyebrow">GET STARTED</p>
        <h2 className="section-title">Where should we listen?</h2>
        <section className="cards">
          <form className="card" onSubmit={create}>
            <span className="tile-icon">?</span>
            <p className="eyebrow">YOU?RE THE DJ</p>
            <h3>Create a room</h3>
            <p>Name it, choose who can find it, then invite your friends.</p>
            <input
              value={name}
              onChange={(e) => N(e.target.value)}
              required
              maxLength="60"
              aria-label="Room name"
            />
            <label className="field-label">
              ROOM PRIVACY
              <select
                value={visibility}
                onChange={(e) => Visibility(e.target.value)}
              >
                <option value="private">Private ? invite link only</option>
                <option value="public">Public ? listed for everyone</option>
              </select>
            </label>
            <label className="field-label">
              COVER IMAGE URL <small>Optional</small>
              <input
                type="url"
                value={cover}
                onChange={(e) => Cover(e.target.value)}
                placeholder="https://?"
                aria-label="Cover image URL"
              />
            </label>
            <button className="primary" disabled={busy}>
              Create listening room <b>?</b>
            </button>
          </form>
          <form
            className="card"
            onSubmit={(e) => {
              e.preventDefault();
              join(code);
            }}
          >
            <span className="tile-icon violet">?</span>
            <p className="eyebrow">GOT AN INVITE?</p>
            <h3>Join a room</h3>
            <p>Enter the six-character room code.</p>
            <input
              value={code}
              onChange={(e) => C(e.target.value.toUpperCase())}
              required
              minLength="6"
              maxLength="6"
              placeholder="A1B2C3"
              aria-label="Room code"
            />
            <button className="secondary" disabled={busy}>
              Join listening room <b>?</b>
            </button>
          </form>
        </section>
        {error && <p className="error">{error}</p>}
        {publicRooms.length > 0 && (
          <section className="public-room-section">
            <div>
              <p className="eyebrow">OPEN ROOMS</p>
              <h2 className="section-title">Join the listening party</h2>
            </div>
            <div className="public-room-grid">
              {publicRooms.map((r) => (
                <article className="public-room" key={r.code}>
                  <div className="public-room-art">?</div>
                  <div>
                    <b>{r.name}</b>
                    <small>
                      {r.track
                        ? `${r.track.title} ? ${r.track.artist}`
                        : "Ready for a song"}
                    </small>
                    <small>{r.listeners} listening</small>
                  </div>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => join(r.code)}
                  >
                    Join
                  </button>
                </article>
              ))}
            </div>
          </section>
        )}
        <footer>
          Licensed tracks play in JamRoom. Only upload audio you have rights to
          share.
        </footer>
      </main>
    </div>
  );
}
async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      return await navigator.clipboard.writeText(text);
    } catch {}
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  if (!copied) throw Error("Copy failed");
}
function time(x) {
  const n = Math.max(0, Math.floor(x || 0));
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}
function clock(x) {
  try {
    return new Date(x).toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}
function Content() {
  const a = useAuth(),
    [room, R] = useState(null),
    page = new URLSearchParams(location.search).get("page") || "home";
  if (!a.token || !a.user) return <Login />;
  if (room)
    return (
      <Room
        key={room.code}
        initial={room}
        onLeave={() => {
          R(null);
          history.replaceState({}, "", location.pathname);
        }}
        auth={a}
        api={api}
        err={err}
        apiBase={API}
        PUBLIC_APP_URL={PUBLIC_APP_URL}
        Sidebar={Sidebar}
        Top={Top}
        LoadingScreen={LoadingScreen}
        time={time}
        clock={clock}
        copyText={copyText}
      />
    );
  if (page === "library")
    return (
      <LibraryPage auth={a} api={api} err={err} Sidebar={Sidebar} Top={Top} />
    );
  if (page === "profile")
    return (
      <ProfilePage auth={a} api={api} err={err} Sidebar={Sidebar} Top={Top} />
    );
  return <Home onRoom={R} />;
}
export default function App() {
  return (
    <AuthProvider>
      <Content />
    </AuthProvider>
  );
}
