import { QueuePanel } from "./QueuePanel.jsx";
import { ChatPanel } from "./ChatPanel.jsx";

export default function RoomSocialPanel(props) {
  const { tab, Tab, queue, messages } = props;
  return (
    <aside className="social-card">
      <div className="tabs">
        <button
          className={tab === "queue" ? "chosen" : ""}
          onClick={() => Tab("queue")}
        >
          Queue <b>{queue.length}</b>
        </button>
        <button
          className={tab === "chat" ? "chosen" : ""}
          onClick={() => Tab("chat")}
        >
          Chat <b>{messages.length}</b>
        </button>
      </div>
      {tab === "queue" ? <QueuePanel {...props} /> : <ChatPanel {...props} />}
    </aside>
  );
}
