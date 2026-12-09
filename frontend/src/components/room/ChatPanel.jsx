export function ChatPanel({
  messages,
  me,
  a,
  draft,
  F,
  send,
  end,
  react,
  clock,
}) {
  return (
    <div className="chat-pane">
      <div className="pane-title">
        <div>
          <p className="eyebrow">ROOM CONVERSATION</p>
          <h2>Say something</h2>
        </div>
        <small className="chat-live">â— LIVE</small>
      </div>
      <div className="chat-messages">
        {!messages.length && (
          <div className="empty">
            âœ¦<p>Say hi to your listening room.</p>
            <small>Messages disappear after 7 days.</small>
          </div>
        )}
        {messages.map((m) => (
          <div className="message" key={m.id}>
            <i>{m.name?.[0]?.toUpperCase()}</i>
            <div>
              <div className="message-head">
                <b>{m.name}</b>
                <time>{clock(m.at)}</time>
              </div>
              <p>{m.text}</p>
              <div className="reactions">
                {me?.role !== "admin" &&
                  [
                    "\u2764\uFE0F",
                    "\uD83D\uDE02",
                    "\uD83D\uDD25",
                    "\uD83D\uDC4F",
                  ].map((emoji) => (
                    <button
                      key={emoji}
                      onClick={() => react(m.id, emoji)}
                      className={
                        m.reactions?.some(
                          (r) => r.emoji === emoji && r.userId === a.user.id,
                        )
                          ? "reacted"
                          : ""
                      }
                    >
                      {emoji}{" "}
                      {m.reactions?.filter((r) => r.emoji === emoji).length ||
                        ""}
                    </button>
                  ))}
              </div>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form className="chat-compose" onSubmit={send}>
        <input
          value={draft}
          onChange={(e) => F(e.target.value)}
          disabled={me?.role === "admin"}
          maxLength="300"
          placeholder="Message everyoneâ€¦"
          aria-label="Chat message"
        />
        <button
          disabled={!draft.trim() || me?.role === "admin"}
          aria-label="Send message"
        >
          â†‘
        </button>
      </form>
    </div>
  );
}
