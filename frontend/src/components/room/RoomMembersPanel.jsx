export default function RoomMembersPanel({
  room,
  me,
  onlineIds,
  manage,
  a,
  X,
}) {
  return (
    <section className="people">
      <div>
        <p className="eyebrow">IN THIS ROOM</p>
        <h2>
          Room members <small>{room.members.length}</small>
        </h2>
        <p className="role-legend">
          Host controls room Â· DJ controls playback Â· Listener joins the queue
          Â· Admin moderates
        </p>
      </div>
      <div className="people-list">
        {room.members.map((m, i) => (
          <div className="person" key={m.userId}>
            <i className={"avatar shade-" + (i % 4)}>
              {m.name[0]?.toUpperCase()}
            </i>
            <span>
              <b>
                {m.name}
                {m.userId === a.user.id ? " (you)" : ""}
              </b>
              <small className={"role-badge role-" + m.role.toLowerCase()}>
                {m.role}
              </small>
              <small
                className={
                  onlineIds.includes(m.userId) ? "presence online" : "presence"
                }
              >
                {onlineIds.includes(m.userId) ? "? Online" : "? Away"}
              </small>
            </span>
            {me?.role === "host" && m.role !== "host" && m.role !== "admin" && (
              <>
                <select
                  aria-label={"Role for " + m.name}
                  value={m.role}
                  onChange={(e) =>
                    manage("SET_ROLE", {
                      targetUserId: m.userId,
                      role: e.target.value,
                    }).catch((e) => X(e.message))
                  }
                >
                  <option value="listener">Listener</option>
                  <option value="DJ">DJ</option>
                </select>
                <button
                  className="manage-button"
                  onClick={() =>
                    manage("TRANSFER_HOST", {
                      targetUserId: m.userId,
                    }).catch((e) => X(e.message))
                  }
                >
                  Make host
                </button>
              </>
            )}
            {(me?.role === "host" || a.user.role === "ADMIN") &&
              m.role !== "host" &&
              m.role !== "admin" && (
                <button
                  className="manage-button danger-button"
                  onClick={() =>
                    manage("KICK_USER", { targetUserId: m.userId }).catch((e) =>
                      X(e.message),
                    )
                  }
                >
                  Ban
                </button>
              )}
          </div>
        ))}
      </div>
      {me?.role === "host" && (
        <div className="room-settings">
          <label>
            <input
              type="checkbox"
              checked={room.settings?.allowListenerAdd !== false}
              onChange={(e) =>
                manage("SET_LISTENER_ADD", {
                  allowed: e.target.checked,
                }).catch((e) => X(e.message))
              }
            />{" "}
            Listeners can add songs
          </label>
          <label className="threshold-setting">
            Skip votes{" "}
            <select
              value={room.settings?.skipThresholdPct || 60}
              onChange={(e) =>
                manage("SET_SKIP_THRESHOLD", {
                  skipThresholdPct: Number(e.target.value),
                }).catch((e) => X(e.message))
              }
            >
              <option value={50}>50%</option>
              <option value={60}>60%</option>
              <option value={70}>70%</option>
              <option value={80}>80%</option>
            </select>
          </label>
          <button
            className="manage-button"
            onClick={() => manage("RESIGN_HOST").catch((e) => X(e.message))}
          >
            Resign host
          </button>
        </div>
      )}
      {(me?.role === "host" || a.user.role === "ADMIN") && (
        <button
          className="manage-button danger-button"
          onClick={() => manage("CLOSE_ROOM").catch((e) => X(e.message))}
        >
          Close room
        </button>
      )}
    </section>
  );
}
