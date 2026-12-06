import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, sendPasswordResetEmail, sendEmailVerification, EmailAuthProvider, reauthenticateWithCredential, verifyBeforeUpdateEmail } from "firebase/auth";
import { collection, doc, setDoc, updateDoc, deleteDoc, addDoc, onSnapshot, query, orderBy, serverTimestamp } from "firebase/firestore";
import { auth, db, ADMIN_EMAIL } from "./firebase";
import { useInstallState, isStandalone, isIOS, isIOSSafari, isAndroid, promptInstall, installDismissed, dismissInstall, applyUpdate, checkForUpdate } from "./install";

// gf / ga = goals for / goals against.
const rec = () => ({ w: 0, d: 0, l: 0, gf: 0, ga: 0 });
const addRes = (r, f, a) => { r.gf += f; r.ga += a; if (f > a) r.w++; else if (f < a) r.l++; else r.d++; };
const pts = (r) => r.w * 3 + r.d;

function compute(players, matches) {
  const P = {}, S = {}, H = {};
  players.forEach((p) => { P[p.id] = p; S[p.id] = rec(); H[p.id] = {}; });
  matches.forEach((m) => {
    if (!P[m.a] || !P[m.b] || m.a === m.b) return;
    addRes(S[m.a], m.sa, m.sb); addRes(S[m.b], m.sb, m.sa);
    H[m.a][m.b] = H[m.a][m.b] || rec(); H[m.b][m.a] = H[m.b][m.a] || rec();
    addRes(H[m.a][m.b], m.sa, m.sb); addRes(H[m.b][m.a], m.sb, m.sa);
  });
  return { P, S, H };
}

// Shrinks a picked photo to a small square so it fits in the database for free.
function shrink(file, size = 160) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = c.height = size;
      const s = Math.min(img.width, img.height);
      c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      resolve(c.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

// ---------- small pieces ----------
const ICONS = {
  trophy: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3",
  vs: "M7 4l-4 4 4 4M3 8h13M17 20l4-4-4-4M21 16H8",
  list: "M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01",
  user: "M20 21a8 8 0 0 0-16 0M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z",
  shield: "M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3zM9 12l2 2 4-4",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  down: "M12 3v12M7 10l5 5 5-5M5 21h14",
  share: "M12 15V3M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  cam: "M4 8h3l2-3h6l2 3h3v11H4V8zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  more: "M12 5h.01M12 12h.01M12 19h.01",
  plus: "M12 5v14M5 12h14",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
};
const Crown = () => <svg className="crown" width="15" height="12" viewBox="0 0 24 18" aria-label="Leader"><path d="M2 5l5 4 5-7 5 7 5-4-2 12H4L2 5z" fill="#f2b705" stroke="#b98300" strokeWidth="1.2" strokeLinejoin="round" /><circle cx="12" cy="2.4" r="1.6" fill="#f2b705" /></svg>;
const Credit = ({ light }) => <footer className={"credit" + (light ? " light" : "")}>Designed by <b>Elvis</b></footer>;
const Ic = ({ n, s = 22 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[n]} /></svg>;

function Avatar({ p, size = "md" }) {
  return <div className={"av " + size}>{p?.photo ? <img src={p.photo} alt="" loading="lazy" /> : (p?.name || "?").slice(0, 2).toUpperCase()}</div>;
}

function Splash({ onDone }) {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const quick = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t1 = setTimeout(() => setOut(true), quick ? 300 : 1700);
    const t2 = setTimeout(onDone, quick ? 500 : 2100);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);
  return (
    <div className={"splash" + (out ? " out" : "")} aria-hidden="true">
      <div className="splash-ball"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="#fff" /><polygon points="50,30 69,44 62,66 38,66 31,44" fill="#10261a" /><g stroke="#10261a" strokeWidth="3" fill="none"><path d="M50 30V8M69 44L90 36M62 66L76 84M38 66L24 84M31 44L10 36" /></g></svg></div>
      <div className="splash-shadow" />
      <div className="splash-title">FC27</div>
      <div className="splash-sub">Leaderboard</div>
    </div>
  );
}

function InstallSheet({ onClose }) {
  const { deferred } = useInstallState();
  const [busy, setBusy] = useState(false);
  const close = () => { dismissInstall(); onClose(); };
  async function go() { setBusy(true); const r = await promptInstall(); setBusy(false); if (r !== "unavailable") onClose(); }
  const steps = isIOS
    ? isIOSSafari
      ? [["Tap the Share button", <span className="inl"><Ic n="share" s={18} /></span>, "at the bottom of Safari"], ["Scroll down and tap", <b>Add to Home Screen</b>, ""], ["Tap", <b>Add</b>, "in the top corner"]]
      : [["Open this link in", <b>Safari</b>, "(copy the link, paste it into Safari)"], ["Tap Share, then", <b>Add to Home Screen</b>, ""]]
    : [["Tap the", <b>⋮ menu</b>, "in your browser"], ["Tap", <b>Install app</b>, "or Add to Home screen"]];
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="Install FC27">
      <div className="sheet-bg" />
      <button className="sheet-x" onClick={close} aria-label="Close"><Ic n="plus" s={22} /></button>
      <div className="sheet-body">
        <img className="sheet-icon" src="./icon-192.png" alt="" width="96" height="96" />
        <h2>Get the FC27 app</h2>
        <p className="sheet-lead">Add it to your home screen for one-tap access to the board.</p>
        <ul className="perks">
          <li><b>⚡</b> Opens instantly, full screen</li>
          <li><b>📶</b> Shows the latest standings even offline</li>
          <li><b>🏆</b> No download, no app store, tiny size</li>
        </ul>
        {deferred ? (
          <button className="big" onClick={go} disabled={busy}><Ic n="down" s={20} /> Install app</button>
        ) : (
          <ol className="steps">{steps.map((s, i) => <li key={i}><span className="n">{i + 1}</span><span>{s[0]} {s[1]} {s[2]}</span></li>)}</ol>
        )}
        {deferred === null && isAndroid && <div className="sheet-hint">If you don't see an Install option, open this link in Chrome.</div>}
        <button className="sheet-skip" onClick={close}>Not now</button>
      </div>
    </div>
  );
}

function usePull(onRefresh) {
  const [pull, setPull] = useState(0); const [spin, setSpin] = useState(false);
  const fn = useRef(onRefresh); fn.current = onRefresh;
  useEffect(() => {
    let y0 = null, d = 0;
    const ts = (e) => { y0 = window.scrollY <= 0 && !e.target.closest?.("input,select,textarea,.sheet,.splash") ? e.touches[0].clientY : null; d = 0; };
    const tm = (e) => {
      if (y0 == null) return;
      d = e.touches[0].clientY - y0;
      if (d > 0) { if (e.cancelable) e.preventDefault(); setPull(Math.min(90, d * 0.5)); } else setPull(0);
    };
    const te = async () => {
      if (y0 == null) return; y0 = null;
      if (d * 0.5 >= 60) { setSpin(true); setPull(56); await fn.current(); setTimeout(() => { setSpin(false); setPull(0); }, 800); } else setPull(0);
      d = 0;
    };
    document.addEventListener("touchstart", ts, { passive: true });
    document.addEventListener("touchmove", tm, { passive: false });
    document.addEventListener("touchend", te);
    return () => { document.removeEventListener("touchstart", ts); document.removeEventListener("touchmove", tm); document.removeEventListener("touchend", te); };
  }, []);
  return { pull, spin };
}

const useOnline = () => {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => { const a = () => setOn(true), b = () => setOn(false); addEventListener("online", a); addEventListener("offline", b); return () => { removeEventListener("online", a); removeEventListener("offline", b); }; }, []);
  return on;
};

// ---------- login ----------
function Auth() {
  const [mode, setMode] = useState("login");
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [show, setShow] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      if (mode === "login") await signInWithEmailAndPassword(auth, f.email.trim(), f.password);
      else {
        const name = f.name.trim();
        if (name.length < 2 || name.length > 24) throw new Error("Username must be 2 to 24 characters.");
        const cred = await createUserWithEmailAndPassword(auth, f.email.trim(), f.password);
        try { await sendEmailVerification(cred.user); } catch {}
        await setDoc(doc(db, "profiles", cred.user.uid), { name, photo: "", approved: false, createdAt: serverTimestamp() });
      }
    } catch (x) { setErr(x.message.replace("Firebase: ", "")); }
    setBusy(false);
  }
  async function reset() {
    if (!f.email) return setErr("Type your email first.");
    try { await sendPasswordResetEmail(auth, f.email.trim()); setErr("Password reset email sent."); } catch (x) { setErr(x.message); }
  }
  return (
    <div className="login">
      <div className="login-top">
        <img src="./icon-192.png" alt="" width="84" height="84" />
        <h1>FC27</h1>
        <p>{mode === "login" ? "Welcome back, champ." : "Join the league."}</p>
      </div>
      <form className="glass" onSubmit={submit}>
        <div className="seg2" role="tablist">
          <button type="button" className={mode === "login" ? "on" : ""} onClick={() => { setMode("login"); setErr(""); }}>Sign in</button>
          <button type="button" className={mode === "signup" ? "on" : ""} onClick={() => { setMode("signup"); setErr(""); }}>Sign up</button>
        </div>
        {mode === "signup" && <input placeholder="FC27 username" autoComplete="nickname" maxLength={24} value={f.name} onChange={set("name")} required />}
        <input type="email" placeholder="Email" autoComplete="email" inputMode="email" autoCapitalize="none" value={f.email} onChange={set("email")} required />
        <div className="pw">
          <input type={show ? "text" : "password"} placeholder="Password (6+ characters)" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={6} value={f.password} onChange={set("password")} required />
          <button type="button" className="eye" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}><Ic n="eye" s={20} /></button>
        </div>
        <button className="big" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</button>
        {err && <div className="err">{err}</div>}
        {mode === "login" && <button type="button" className="link" onClick={reset}>Forgot password?</button>}
        {mode === "signup" && <div className="hint">After you sign up, the admin approves you and you appear on the board.</div>}
      </form>
      <Credit light />
    </div>
  );
}

// ---------- leaderboard ----------
function Board({ T, players, matches }) {
  const [open, setOpen] = useState(null);
  if (!players.length) return <div className="card muted">No players on the board yet.</div>;
  const formOf = (id) => {
    const out = [];
    for (const m of matches) { // newest first
      if ((m.a !== id && m.b !== id) || !T.P[m.a] || !T.P[m.b]) continue;
      const f = m.a === id ? m.sa : m.sb, g = m.a === id ? m.sb : m.sa;
      out.push(f > g ? "W" : f < g ? "L" : "D");
      if (out.length === 5) break;
    }
    return out.reverse();
  };
  const rows = players.map((p) => {
    const s = T.S[p.id], P = s.w + s.d + s.l;
    return { p, s, P, wp: P ? s.w / P : 0, pt: pts(s), gd: s.gf - s.ga };
  });
  rows.sort((a, b) => b.pt - a.pt || b.gd - a.gd || b.s.gf - a.s.gf || b.wp - a.wp || a.p.name.localeCompare(b.p.name));
  const n = rows.length, relFrom = Math.max(3, n - 3); // top 3 = qualification, last 3 = relegation (never overlapping)
  return (
    <>
      <div className="card tcard"><table className="lb">
        <colgroup><col className="c-pos" /><col /><col className="c-n" /><col className="c-n" /><col className="c-n" /><col className="c-n" /><col className="c-gd" /><col className="c-wp" /><col className="c-pt" /></colgroup>
        <thead><tr><th>#</th><th className="pl">Player</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Win%</th><th>Pts</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <Fragment key={r.p.id}>
              <tr className={"pr" + (i < 3 ? " top" : i >= relFrom ? " rel" : "") + (i === 0 ? " first" : "") + (open === r.p.id ? " open" : "")} onClick={() => setOpen(open === r.p.id ? null : r.p.id)}>
                <td><span className="pos">{i + 1}</span></td>
                <td className="pl"><div className="pc"><div className="avw">{i === 0 && <Crown />}<Avatar p={r.p} size="sm" /></div><div className="nmx">{r.p.name}</div></div></td>
                <td>{r.P}</td><td>{r.s.w}</td><td>{r.s.d}</td><td>{r.s.l}</td>
                <td className={"gd" + (r.gd > 0 ? " up" : r.gd < 0 ? " dn" : "")}>{r.gd > 0 ? "+" : ""}{r.gd}</td>
                <td className="wp">{Math.round(r.wp * 100)}%</td>
                <td className="k hl">{r.pt}</td>
              </tr>
              {open === r.p.id && (
                <tr className="more"><td colSpan={9}>
                  <div className="det">
                    <div className="formline"><span>Form</span><span className="form">{formOf(r.p.id).length ? formOf(r.p.id).map((x, k) => <i key={k} className={x}>{x}</i>) : "–"}</span></div>
                    <div className="formline"><span>Goals for : against</span><b>{r.s.gf} : {r.s.ga} ({r.gd > 0 ? "+" : ""}{r.gd})</b></div>
                    {!Object.keys(T.H[r.p.id]).length && <div className="muted">No matches played yet.</div>}
                    {Object.entries(T.H[r.p.id]).map(([k, h]) => (
                      <div className="vs" key={k}><span className="vn"><Avatar p={T.P[k]} size="xs" />{T.P[k].name}</span><span>W{h.w} D{h.d} L{h.l} · GD {h.gf - h.ga > 0 ? "+" : ""}{h.gf - h.ga}</span></div>
                    ))}
                  </div>
                </td></tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      <div className="legend"><span><i className="lg top" />Top 3</span><span><i className="lg rel" />Bottom 3</span></div>
      <div className="foot">Ranked by points (win = 3, draw = 1). P played · W won · D drawn · L lost · GD goal difference. Win % = wins ÷ played. Tap a player for form and record against each opponent. Scores are goals.</div></div>
    </>
  );
}

// ---------- fixtures ----------
const dayKey = (d) => d.toDateString();
function dayLabel(d) {
  const t = new Date(), y = new Date(Date.now() - 864e5);
  if (dayKey(d) === dayKey(t)) return "Today";
  if (dayKey(d) === dayKey(y)) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() === t.getFullYear() ? undefined : "numeric" });
}
function Fixture({ m, T, flip }) {
  const A = T.P[flip ? m.b : m.a], B = T.P[flip ? m.a : m.b], sa = flip ? m.sb : m.sa, sb = flip ? m.sa : m.sb;
  const d = m.ts?.toDate?.();
  return (
    <div className="fx">
      <div className={"fs l" + (sa > sb ? " win" : sa < sb ? " lose" : "")}><span className="fn">{A.name}</span><Avatar p={A} /></div>
      <div className="fscore"><div className="sc2"><b className={sa > sb ? "w" : ""}>{sa}</b><i>-</i><b className={sb > sa ? "w" : ""}>{sb}</b></div><small>FT{d ? " · " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}</small></div>
      <div className={"fs r" + (sb > sa ? " win" : sb < sa ? " lose" : "")}><Avatar p={B} /><span className="fn">{B.name}</span></div>
    </div>
  );
}
function FixtureList({ list, T, flipFor }) {
  const groups = [];
  list.forEach((m) => {
    const d = m.ts?.toDate?.() || new Date();
    const k = dayKey(d);
    if (!groups.length || groups[groups.length - 1].k !== k) groups.push({ k, d, items: [] });
    groups[groups.length - 1].items.push(m);
  });
  return groups.map((g) => (
    <div className="card fxcard" key={g.k}>
      <div className="fxhead">{dayLabel(g.d)}</div>
      {g.items.map((m) => <Fixture key={m.id} m={m} T={T} flip={flipFor ? m.a !== flipFor : false} />)}
    </div>
  ));
}

function Matches({ T, matches }) {
  const L = matches.filter((m) => T.P[m.a] && T.P[m.b]).slice(0, 60);
  if (!L.length) return <div className="card muted">No matches yet.</div>;
  return <FixtureList list={L} T={T} />;
}

function H2H({ T, players, matches }) {
  const [a, setA] = useState(""); const [b, setB] = useState("");
  const A = a || players[0]?.id, B = b || players[1]?.id;
  if (players.length < 2) return <div className="card muted">Need at least two players to compare.</div>;
  const h = T.H[A]?.[B];
  const list = matches.filter((m) => (m.a === A && m.b === B) || (m.a === B && m.b === A));
  const tot = h ? h.w + h.d + h.l : 0;
  return (
    <>
      <div className="card">
        <div className="h2h-top">
          <div className="hp"><Avatar p={T.P[A]} size="lg" /><select value={A} onChange={(e) => setA(e.target.value)}>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div className="vsb">VS</div>
          <div className="hp"><Avatar p={T.P[B]} size="lg" /><select value={B} onChange={(e) => setB(e.target.value)}>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        </div>
        {A === B ? <div className="muted c">Pick two different players.</div> : !h ? <div className="muted c">They haven't played each other yet.</div> : (
          <>
            <div className="h2h-nums"><div><b>{h.w}</b><small>wins</small></div><div><b>{h.d}</b><small>draws</small></div><div><b>{h.l}</b><small>wins</small></div></div>
            <div className="bar2"><i style={{ width: (h.w / tot) * 100 + "%" }} className="a" /><i style={{ width: (h.d / tot) * 100 + "%" }} className="d" /><i style={{ width: (h.l / tot) * 100 + "%" }} className="b" /></div>
            <div className="muted c" style={{ marginTop: 8 }}>Matches won {h.gf} : {h.ga}</div>
          </>
        )}
      </div>
      {h && A !== B && <FixtureList list={list} T={T} flipFor={A} />}
    </>
  );
}

// ---------- profile ----------
function ChangeEmail({ user }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState(""); const [pw, setPw] = useState("");
  const [msg, setMsg] = useState(""); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  async function go(e) {
    e.preventDefault(); setMsg(""); setOk(false); setBusy(true);
    try {
      const next = email.trim();
      if (next.toLowerCase() === (user.email || "").toLowerCase()) throw new Error("That is already your email.");
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, pw)); // confirms it's really you
      await verifyBeforeUpdateEmail(user, next);
      setOk(true); setMsg(`We sent a confirmation link to ${next}. Open it to finish the change, then sign in again with the new email.`); setPw("");
    } catch (x) {
      const c = x.code || "";
      setMsg(c.includes("wrong-password") || c.includes("invalid-credential") ? "Wrong current password." : c.includes("email-already") ? "That email is already used by another account." : c.includes("invalid-email") ? "That email doesn't look right." : c.includes("too-many") ? "Too many tries. Wait a minute and try again." : x.message.replace("Firebase: ", ""));
    }
    setBusy(false);
  }
  if (!open) return <button type="button" className="g" onClick={() => setOpen(true)}><Ic n="mail" s={18} /> Change email</button>;
  return (
    <form className="col notice" onSubmit={go}>
      <b>Change email</b>
      <div className="muted">Now: {user.email}</div>
      <input type="email" placeholder="New email" autoComplete="email" inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input type="password" placeholder="Current password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
      <div className="flex nw"><button disabled={busy}>{busy ? "Please wait…" : "Send link"}</button><button type="button" className="g" onClick={() => { setOpen(false); setMsg(""); }}>Cancel</button></div>
      {msg && <div className={ok ? "muted" : "err"}>{msg}</div>}
    </form>
  );
}

function Me({ user, profile, onRefresh }) {
  const [name, setName] = useState(profile?.name || ""); const [msg, setMsg] = useState("");
  useEffect(() => { if (profile) setName(profile.name); }, [profile?.name]);
  async function create() {
    try { await setDoc(doc(db, "profiles", user.uid), { name: name.trim(), photo: "", approved: false, createdAt: serverTimestamp() }); } catch (e) { setMsg("Could not create profile (name must be 2 to 24 characters)."); }
  }
  async function save() {
    try { await updateDoc(doc(db, "profiles", user.uid), { name: name.trim() }); setMsg("Name updated."); } catch (e) { setMsg("Could not update (name must be 2 to 24 characters)."); }
  }
  async function photo(e) {
    const f = e.target.files[0]; if (!f) return;
    try { await updateDoc(doc(db, "profiles", user.uid), { photo: await shrink(f) }); setMsg("Photo updated."); } catch (x) { setMsg("Could not update photo."); }
  }
  return (
    <div className="card col">
      {profile && (
        <div className="me-top">
          <label className="me-av"><Avatar p={profile} size="xl" /><span className="camb"><Ic n="cam" s={16} /></span><input type="file" accept="image/*" hidden onChange={photo} /></label>
          <div><b className="me-name">{profile.name}</b><div className="muted">{user.email}</div>
            <span className={"chip " + (profile.approved ? "ok" : "wait")}>{profile.approved ? "On the leaderboard" : "Waiting for approval"}</span></div>
        </div>
      )}
      {!profile && <div className="muted">{user.email}</div>}
      {!user.emailVerified && (
        <div className="col notice">
          <div className="muted">Verify your email: we sent you a link. Tap it, then press the button below.</div>
          <div className="flex">
            <button onClick={onRefresh}>I've verified</button>
            <button className="g" onClick={() => sendEmailVerification(user).then(() => setMsg("Verification email sent.")).catch((e) => setMsg(e.message))}>Resend email</button>
          </div>
        </div>
      )}
      {!profile ? <>
        <input value={name} maxLength={24} placeholder="Choose a username" onChange={(e) => setName(e.target.value)} />
        <button onClick={create}>Create profile</button>
      </> : <>
        <label className="lbl">Username</label>
        <div className="flex nw"><input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} /><button onClick={save}>Update</button></div>
        <div className="muted">{profile.approved ? "Only the admin can record results." : "The admin will approve you soon."}</div>
      </>}
      <ChangeEmail user={user} />
      {msg && <div className="muted">{msg}</div>}
      <button className="g" onClick={() => signOut(auth)}>Sign out</button>
    </div>
  );
}

// ---------- admin ----------
function Admin({ user, profiles, players, T }) {
  const pending = profiles.filter((p) => !p.approved);
  const [a, setA] = useState(""); const [b, setB] = useState("");
  const [sa, setSa] = useState(""); const [sb, setSb] = useState(""); const [msg, setMsg] = useState("");
  const A = a || players[0]?.id, B = b || players[1]?.id;
  async function record() {
    const x = parseInt(sa, 10), y = parseInt(sb, 10);
    if (!A || !B || A === B) return setMsg("Pick two different players.");
    if (isNaN(x) || isNaN(y) || x < 0 || y < 0 || x > 99 || y > 99) return setMsg("Enter both scores (0 to 99).");
    if (!confirm(`${T.P[A].name} ${x} : ${y} ${T.P[B].name}\n\nOnce saved, nobody (including you) can change or delete this result. Save it?`)) return;
    try {
      await addDoc(collection(db, "matches"), { a: A, b: B, sa: x, sb: y, ts: serverTimestamp(), by: user.uid });
      setSa(""); setSb(""); setMsg("Saved.");
    } catch (e) { setMsg("Could not save: " + e.message); }
  }
  async function setPhoto(p, e) {
    const f = e.target.files[0]; if (f) await updateDoc(doc(db, "profiles", p.id), { photo: await shrink(f) });
  }
  return (
    <>
      <div className="card"><b>Waiting for approval</b>
        {!pending.length && <div className="muted" style={{ marginTop: 6 }}>No one waiting.</div>}
        {pending.map((p) => (
          <div className="row" key={p.id}><Avatar p={p} /><div className="nm"><b>{p.name}</b></div>
            <button onClick={() => updateDoc(doc(db, "profiles", p.id), { approved: true })}>Approve</button>
            <button className="g" onClick={() => confirm(`Remove ${p.name}?`) && deleteDoc(doc(db, "profiles", p.id))}>Reject</button></div>
        ))}
      </div>
      <div className="card"><b>Record a match</b>
        {players.length < 2 ? <div className="muted" style={{ marginTop: 6 }}>Approve at least two players first.</div> : (
          <div className="col" style={{ marginTop: 10 }}>
            <div className="pick"><Avatar p={T.P[A]} /><select value={A} onChange={(e) => setA(e.target.value)}>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              <input className="sc" type="number" inputMode="numeric" min="0" max="99" value={sa} onChange={(e) => setSa(e.target.value)} placeholder="0" aria-label="Goals scored by first player" /></div>
            <div className="vsb sm">VS</div>
            <div className="pick"><Avatar p={T.P[B]} /><select value={B} onChange={(e) => setB(e.target.value)}>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              <input className="sc" type="number" inputMode="numeric" min="0" max="99" value={sb} onChange={(e) => setSb(e.target.value)} placeholder="0" aria-label="Goals scored by second player" /></div>
            <div className="muted">Scores are goals scored by each player.</div>
            <button className="big" onClick={record}>Save result</button>
          </div>
        )}
        {msg && <div className="muted" style={{ marginTop: 6 }}>{msg}</div>}
      </div>
      <div className="card"><b>Players</b>
        {players.map((p) => (
          <div className="row" key={p.id}><Avatar p={p} /><div className="nm"><b>{p.name}</b></div>
            <label className="btn g">Photo<input type="file" accept="image/*" hidden onChange={(e) => setPhoto(p, e)} /></label>
            <button className="g" onClick={() => confirm(`Remove ${p.name} from the board?`) && updateDoc(doc(db, "profiles", p.id), { approved: false })}>Remove</button></div>
        ))}
      </div>
    </>
  );
}

// ---------- app ----------
export default function App() {
  const [user, setUser] = useState(undefined);
  const [, setTick] = useState(0);
  const [theme, setTheme] = useState(() => { try { const t = localStorage.getItem("theme"); if (t) return t; } catch {} return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; });
  const [profiles, setProfiles] = useState([]);
  const [matches, setMatches] = useState([]);
  const [tab, setTab] = useState("board");
  const [loadErr, setLoadErr] = useState("");
  const [rk, setRk] = useState(0);
  const [splash, setSplash] = useState(() => { try { return !sessionStorage.getItem("fc27-splash"); } catch { return true; } });
  const [sheet, setSheet] = useState(false);
  const online = useOnline();
  const inst = useInstallState();

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u || null)), []);
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try { localStorage.setItem("theme", theme); } catch {}
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0e1511" : "#0f9d58");
  }, [theme]);
  const isAdmin = !!user && user.emailVerified && (user.email || "").toLowerCase() === ADMIN_EMAIL.toLowerCase();
  async function refresh() {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    setTick((t) => t + 1);
  }

  useEffect(() => {
    const e = () => setLoadErr("Could not load data. Check your connection.");
    const u1 = onSnapshot(collection(db, "profiles"), (s) => { setLoadErr(""); setProfiles(s.docs.map((d) => ({ id: d.id, ...d.data() }))); }, e);
    const u2 = onSnapshot(query(collection(db, "matches"), orderBy("ts", "desc")), (s) => setMatches(s.docs.map((d) => ({ id: d.id, ...d.data() }))), e);
    return () => { u1(); u2(); };
  }, [rk]);
  const { pull, spin } = usePull(async () => { setRk((k) => k + 1); checkForUpdate(); try { await refresh(); } catch {} });

  // Show the install sheet once the opening animation is over, unless already installed or recently dismissed.
  function splashDone() {
    try { sessionStorage.setItem("fc27-splash", "1"); } catch {}
    setSplash(false);
    if (!isStandalone() && !installDismissed()) setTimeout(() => setSheet(true), 350);
  }
  useEffect(() => { if (!splash && !isStandalone() && !installDismissed()) setSheet(true); }, []); // eslint-disable-line
  useEffect(() => { if (inst.installed) setSheet(false); }, [inst.installed]);

  const players = useMemo(() => profiles.filter((p) => p.approved), [profiles]);
  const T = useMemo(() => compute(players, matches), [players, matches]);
  const mine = user ? profiles.find((p) => p.id === user.uid) : null;

  const tabs = [["board", "Board", "trophy"], ["h2h", "Versus", "vs"], ["matches", "Matches", "list"], ["me", user ? "Profile" : "Sign in", "user"]];
  if (isAdmin) tabs.push(["admin", "Admin", "shield"]);
  const canInstall = !isStandalone() && !inst.installed && (!!inst.deferred || isIOS || isAndroid);
  const loginScreen = tab === "me" && !user;

  return (
    <>
    {splash && <Splash onDone={splashDone} />}
    {user === undefined ? <div className="boot" /> :
    <div className={"app" + (loginScreen ? " is-login" : "")}>
      <div className="ptr" style={{ transform: `translate(-50%, ${pull - 44}px)`, opacity: Math.min(1, pull / 50) }}><div className={"spin" + (spin ? " go" : "")} style={spin ? null : { transform: `rotate(${pull * 4}deg)` }} /></div>
      {!online && <div className="offline">You're offline · showing the last saved results</div>}
      {!loginScreen && (
        <header className="hero">
          <div className="hero-in">
            <div><h1>FC27 {isAdmin && <span className="tag">Admin</span>}</h1><div className="hsub">Leaderboard · {players.length} players</div></div>
            <div className="hbtns">
              {canInstall && <button className="ib" aria-label="Install app" onClick={() => setSheet(true)}><Ic n="down" /></button>}
              <button className="ib" aria-label="Toggle light or dark theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}><Ic n={theme === "dark" ? "sun" : "moon"} /></button>
            </div>
          </div>
        </header>
      )}
      <main>
        {loadErr && !loginScreen && <div className="err card">{loadErr}</div>}
        {tab === "board" && <Board T={T} players={players} matches={matches} />}
        {tab === "h2h" && <H2H T={T} players={players} matches={matches} />}
        {tab === "matches" && <Matches T={T} matches={matches} />}
        {tab === "me" && (user ? <Me user={user} profile={mine} onRefresh={refresh} /> : <Auth />)}
        {tab === "admin" && isAdmin && <Admin user={user} profiles={profiles} players={players} T={T} />}
      </main>
      {!loginScreen && <Credit />}
      <nav className="bar" aria-label="Main">
        {tabs.map(([k, l, ic]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => { setTab(k); window.scrollTo({ top: 0 }); }} aria-current={tab === k ? "page" : undefined}><Ic n={ic} /><span>{l}</span></button>)}
      </nav>
      {inst.update && (
        <div className="toast"><span>New version available</span><button onClick={applyUpdate}>Update</button></div>
      )}
      {sheet && !splash && <InstallSheet onClose={() => setSheet(false)} />}
    </div>}
    </>
  );
}
