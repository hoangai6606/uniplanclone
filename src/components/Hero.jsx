import { useEffect, useState } from "react";
import planner from "../assets/illustrations/planner.jpg";
import calendar from "../assets/illustrations/calendar.jpg";
import reminders from "../assets/illustrations/reminders.jpg";
import team from "../assets/illustrations/team.jpg";
import progress from "../assets/illustrations/progress.jpg";
import celebrate from "../assets/illustrations/celebrate.jpg";

export const ART = { planner, calendar, reminders, team, progress, celebrate };

// Banner minh hoạ đầu trang: chữ bên trái, ảnh bên phải, có thể kèm "chip" nổi.
// compact: dải tóm tắt gọn không ảnh (trang con) – nội dung chính lên sát đầu trang.
export function PageHero({ art, eyebrow, title, text, actions, chips = [], tone = "violet", compact = false }) {
  if (compact) {
    return (
      <section className={`page-strip hero-${tone}`}>
        <div className="page-strip-t">
          {eyebrow && <span className="hero-eyebrow">{eyebrow}</span>}
          <h2>{title}</h2>
          {text && <p>{text}</p>}
          {actions && <div className="hero-actions">{actions}</div>}
        </div>
        {chips.length > 0 && (
          <div className="page-strip-stats">
            {chips.map(c => <span key={c.label} className={`ps-stat ${c.tone || ""}`}><b>{c.value}</b><small>{c.label}</small></span>)}
          </div>
        )}
      </section>
    );
  }
  return (
    <section className={`page-hero hero-${tone}`}>
      <div className="page-hero-body">
        {eyebrow && <span className="hero-eyebrow">{eyebrow}</span>}
        <h2 className="hero-title">{title}</h2>
        {text && <p className="hero-text">{text}</p>}
        {actions && <div className="hero-actions">{actions}</div>}
      </div>
      <div className="page-hero-art">
        <img src={ART[art]} alt="" loading="lazy" />
        {chips.map((c, i) => (
          <span key={c.label} className={`hero-chip chip-${i}`}>
            <i className={`hero-chip-icon ${c.tone || ""}`}>{c.icon}</i>
            <span><b>{c.value}</b>{c.label}</span>
          </span>
        ))}
      </div>
    </section>
  );
}

// Trình chiếu ảnh tự chuyển cho màn hình đăng nhập.
export function HeroSlider({ slides, interval = 4500 }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI(x => (x + 1) % slides.length), interval);
    return () => clearInterval(t);
  }, [slides.length, interval]);

  return (
    <div className="hero-slider">
      <div className="hero-slider-frame">
        {slides.map((s, k) => (
          <img key={s.art} src={ART[s.art]} alt={s.caption} className={k === i ? "on" : ""} />
        ))}
        <div className="hero-slider-caption" key={i}>{slides[i].caption}</div>
      </div>
      <div className="hero-dots">
        {slides.map((s, k) => (
          <button key={s.art} className={k === i ? "on" : ""} onClick={() => setI(k)} aria-label={`Ảnh ${k + 1}`} />
        ))}
      </div>
    </div>
  );
}
