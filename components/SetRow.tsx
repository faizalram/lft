import { LIFT_LABEL, VERDICT_LABEL, formatDate } from "@/lib/labels";
import type { SetSummary } from "@/lib/sets";
import { Chevron, LiftIcon } from "./Icons";

export default function SetRow({ s, onOpen, showDate = true }: { s: SetSummary; onOpen: () => void; showDate?: boolean }) {
  const meta = [s.loadKg ? `${s.loadKg} kg × ${s.reps}` : `${s.reps} rep`, s.view === "front" ? "depan" : null, showDate ? formatDate(s.createdAt) : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <li>
      <button className="set-row" onClick={onOpen}>
        <span className="set-icon">
          <LiftIcon lift={s.lift} size={30} />
        </span>
        <span className="set-main">
          <span className="set-title">{LIFT_LABEL[s.lift]}</span>
          <span className="set-meta">{meta}</span>
          {s.headline && <span className="set-sub">{s.headline}</span>}
        </span>
        <span className="set-side">
          {s.verdict && <span className={`verdict verdict-${s.verdict}`}>{VERDICT_LABEL[s.verdict]}</span>}
          {s.meanSpeed !== null && <span className="set-speed">{s.meanSpeed.toFixed(2)} m/s</span>}
        </span>
        <Chevron />
      </button>
    </li>
  );
}
