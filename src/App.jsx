import { Fragment, useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, sendPasswordResetEmail, sendEmailVerification } from "firebase/auth";
import { collection, doc, setDoc, updateDoc, deleteDoc, addDoc, onSnapshot, query, orderBy, serverTimestamp, writeBatch } from "firebase/firestore";
import { auth, db, ADMIN_EMAIL } from "./firebase";

const rec = () => ({ w: 0, d: 0, l: 0, gf: 0, ga: 0 });
const addRes = (r, f, a) => { r.gf += f; r.ga += a; if (f > a) r.w++; else if (f < a) r.l++; else r.d++; };
const pts = (r) => r.w * 3 + r.d;
const line = (r) => `P${r.w + r.d + r.l} · W${r.w} D${r.d} L${r.l} · ${r.gf}:${r.ga}`;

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

function Avatar({ p, small }) {
  return <div className={"av" + (small ? " sm" : "")}>{p.photo ? <img src={p.photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (p.name || "?").slice(0, 2).toUpperCase()}</div>;
}

function Auth() {
  const [mode, setMode] = useState("login");
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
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
    <form className="card col" onSubmit={submit}>
      <b>{mode === "login" ? "Sign in" : "Create your player account"}</b>
      {mode === "signup" && <input placeholder="Your FC27 username (suggestion)" maxLength={24} value={f.name} onChange={set("name")} required />}
      <input type="email" placeholder="Email" value={f.email} onChange={set("email")} required />
      <input type="password" placeholder="Password (6+ characters)" minLength={6} value={f.password} onChange={set("password")} required />
      <button disabled={busy}>{mode === "login" ? "Sign in" : "Sign up"}</button>
      {err && <div className="err">{err}</div>}
      <div className="flex">
        <button type="button" className="g" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setErr(""); }}>{mode === "login" ? "New here? Sign up" : "Have an account? Sign in"}</button>
        {mode === "login" && <button type="button" className="g" onClick={reset}>Forgot password</button>}
      </div>
      {mode === "signup" && <div className="muted">After you sign up, the admin approves you and you appear on the board.</div>}
    </form>
  );
}

function Board({ T, players, matches }) {
  const [open, setOpen] = useState(null);
  const [by, setBy] = useState("win");
  if (!players.length) return <div className="card muted">No players on the board yet.</div>;
  const formOf = (id) => {
    const out = [];
    for (const m of matches) { // matches are newest first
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
  rows.sort(by === "win"
    ? (a, b) => b.wp - a.wp || b.pt - a.pt || b.gd - a.gd || b.s.gf - a.s.gf || a.p.name.localeCompare(b.p.name)
    : (a, b) => b.pt - a.pt || b.gd - a.gd || b.s.gf - a.s.gf || b.wp - a.wp || a.p.name.localeCompare(b.p.name));
  return (
    <>
      <div className="seg">
        <button className={by === "win" ? "on" : ""} onClick={() => setBy("win")}>Rank by win %</button>
        <button className={by === "pts" ? "on" : ""} onClick={() => setBy("pts")}>Rank by points</button>
      </div>
      <div className="card tcard"><div className="scroll"><table>
        <thead><tr><th className="pl">Player</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Win %</th><th>Form</th><th>Pts</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <Fragment key={r.p.id}>
              <tr className={i === 0 ? "first" : ""} style={{ cursor: "pointer" }} onClick={() => setOpen(open === r.p.id ? null : r.p.id)}>
                <td className="pl"><div className="pc"><div className="pos">{i + 1}</div><Avatar p={r.p} small /><div className="nmx">{r.p.name}</div></div></td>
                <td>{r.P}</td><td>{r.s.w}</td><td>{r.s.d}</td><td>{r.s.l}</td><td>{r.s.gf}</td><td>{r.s.ga}</td>
                <td>{r.gd > 0 ? "+" : ""}{r.gd}</td>
                <td className={"wp" + (by === "win" ? " hl" : "")}>{Math.round(r.wp * 100)}%</td>
                <td className="form">{formOf(r.p.id).map((x, k) => <i key={k} className={x}>{x}</i>)}</td>
                <td className={"k" + (by === "pts" ? " hl" : "")}>{r.pt}</td>
              </tr>
              {open === r.p.id && (
                <tr key={r.p.id + "x"}><td colSpan={11} style={{ textAlign: "left", padding: "4px 10px 10px 36px" }}>
                  {!Object.keys(T.H[r.p.id]).length && <div className="muted">No matches played yet.</div>}
                  {Object.entries(T.H[r.p.id]).map(([k, h]) => <div className="vs" key={k}><span>vs {T.P[k].name}</span><span>{line(h)}</span></div>)}
                </td></tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table></div>
      <div className="foot">P played · W won · D drawn · L lost · GF/GA goals for/against · GD goal difference · Form: last 5, oldest to newest. Win % = wins ÷ played.</div></div>
    </>
  );
}

function MatchRow({ m, T }) {
  return (
    <div className="mt">
      <div className="t">{T.P[m.a].name} vs {T.P[m.b].name}</div>
      <div className="s">{m.sa} : {m.sb}</div>
    </div>
  );
}

function H2H({ T, players, matches }) {
  const [a, setA] = useState(""); const [b, setB] = useState("");
  const A = a || players[0]?.id, B = b || players[1]?.id;
  if (players.length < 2) return <div className="card muted">Need at least two players to compare.</div>;
  const h = T.H[A]?.[B];
  const list = matches.filter((m) => (m.a === A && m.b === B) || (m.a === B && m.b === A));
  return (
    <div className="card">
      <b>Head to head</b>
      <div className="flex" style={{ margin: "8px 0" }}>
        <select value={A} onChange={(e) => setA(e.target.value)}>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <span className="muted">vs</span>
        <select value={B} onChange={(e) => setB(e.target.value)}>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </div>
      {A === B ? <div className="muted">Pick two different players.</div> : !h ? <div className="muted">They haven't played each other yet.</div> : (
        <>
          <div style={{ marginBottom: 6 }}>{T.P[A].name} {h.w} wins · {h.d} draws · {T.P[B].name} {h.l} wins · goals {h.gf}:{h.ga}</div>
          {list.map((m) => m.a === A
            ? <div className="mt" key={m.id}><div className="t">{T.P[A].name} vs {T.P[B].name}</div><div className="s">{m.sa} : {m.sb}</div></div>
            : <div className="mt" key={m.id}><div className="t">{T.P[A].name} vs {T.P[B].name}</div><div className="s">{m.sb} : {m.sa}</div></div>)}
        </>
      )}
    </div>
  );
}

function Matches({ T, matches }) {
  const L = matches.filter((m) => T.P[m.a] && T.P[m.b]).slice(0, 40);
  return (
    <div className="card"><b>Recent matches</b>
      {!L.length && <div className="muted">No matches yet.</div>}
      {L.map((m) => <MatchRow key={m.id} m={m} T={T} />)}
    </div>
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
      <b>My profile</b>
      <div className="muted">{user.email}</div>
      {!user.emailVerified && (
        <div className="col">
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
        <div className="flex"><Avatar p={profile} /><label className="muted">Change photo <input type="file" accept="image/*" onChange={photo} /></label></div>
        <div className="flex"><input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} /><button onClick={save}>Update name</button></div>
        <div className="muted">{profile.approved ? "You're on the leaderboard. Only the admin can record results." : "Waiting for the admin to approve you."}</div>
      </>}
      {msg && <div className="muted">{msg}</div>}
      <button className="g" onClick={() => signOut(auth)}>Sign out</button>
    </div>
  );
}

function Admin({ user, profiles, players, T }) {
  const pending = profiles.filter((p) => !p.approved);
  const [bulk, setBulk] = useState(""); const [bmsg, setBmsg] = useState("");
  async function addPlayers() {
    const have = new Set(profiles.map((p) => p.name.toLowerCase()));
    const names = [...new Set(bulk.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean))];
    const ok = names.filter((x) => x.length >= 2 && x.length <= 24 && !have.has(x.toLowerCase()));
    if (!ok.length) return setBmsg("Enter names of 2 to 24 characters that aren't already on the list.");
    try {
      const batch = writeBatch(db);
      ok.forEach((name) => batch.set(doc(collection(db, "profiles")), { name, photo: "", approved: true, createdAt: serverTimestamp() }));
      await batch.commit();
      setBulk("");
      setBmsg(`Added ${ok.length} player${ok.length > 1 ? "s" : ""}${ok.length < names.length ? ` (skipped ${names.length - ok.length} duplicate or invalid)` : ""}.`);
    } catch (e) { setBmsg("Could not add: " + e.message); }
  }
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
      <div className="card col"><b>Add players</b>
        <div className="muted">One name per line, or separated by commas. Add as many as you like at once.</div>
        <textarea value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={"Kato\nBrian\nMukasa"} style={{ background: "var(--bg)", color: "var(--tx)", border: "1px solid var(--bd)", borderRadius: 8, padding: 8, minHeight: 90, font: "inherit" }} />
        <button onClick={addPlayers}>Add players</button>
        {bmsg && <div className="muted">{bmsg}</div>}
      </div>
      <div className="card"><b>Waiting for approval</b>
        {!pending.length && <div className="muted">No one waiting.</div>}
        {pending.map((p) => (
          <div className="row" key={p.id}><div className="nm"><b>{p.name}</b></div>
            <button onClick={() => updateDoc(doc(db, "profiles", p.id), { approved: true })}>Approve</button>
            <button className="g" onClick={() => confirm(`Remove ${p.name}?`) && deleteDoc(doc(db, "profiles", p.id))}>Reject</button></div>
        ))}
      </div>
      <div className="card"><b>Record a match</b>
        {players.length < 2 ? <div className="muted">Approve at least two players first.</div> : (
          <div className="flex" style={{ marginTop: 8 }}>
            <select value={A} onChange={(e) => setA(e.target.value)}>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <input className="sc" type="number" min="0" max="99" value={sa} onChange={(e) => setSa(e.target.value)} placeholder="0" />
            <span className="muted">:</span>
            <input className="sc" type="number" min="0" max="99" value={sb} onChange={(e) => setSb(e.target.value)} placeholder="0" />
            <select value={B} onChange={(e) => setB(e.target.value)}>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <button onClick={record}>Save</button>
          </div>
        )}
        {msg && <div className="muted" style={{ marginTop: 6 }}>{msg}</div>}
      </div>
      <div className="card"><b>Players</b>
        {players.map((p) => (
          <div className="row" key={p.id} style={{ flexWrap: "wrap" }}><Avatar p={p} /><div className="nm"><b>{p.name}</b></div>
            <button className="g" onClick={() => { const v = (prompt("New name", p.name) || "").trim(); if (v.length >= 2 && v.length <= 24) updateDoc(doc(db, "profiles", p.id), { name: v }); }}>Rename</button>
            <label className="muted">Photo <input type="file" accept="image/*" style={{ width: 90 }} onChange={(e) => setPhoto(p, e)} /></label>
            <button className="g" onClick={() => confirm(`Remove ${p.name} from the board?`) && updateDoc(doc(db, "profiles", p.id), { approved: false })}>Remove</button></div>
        ))}
      </div>
    </>
  );
}

export default function App() {
  const [user, setUser] = useState(undefined);
  const [, setTick] = useState(0);
  const [theme, setTheme] = useState(() => localStorage.getItem("theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  const [profiles, setProfiles] = useState([]);
  const [matches, setMatches] = useState([]);
  const [tab, setTab] = useState("board");
  const [loadErr, setLoadErr] = useState("");

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u || null)), []);
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("theme", theme);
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
    const e = () => setLoadErr("Could not load data. Check your Firebase setup.");
    const u1 = onSnapshot(collection(db, "profiles"), (s) => setProfiles(s.docs.map((d) => ({ id: d.id, ...d.data() }))), e);
    const u2 = onSnapshot(query(collection(db, "matches"), orderBy("ts", "desc")), (s) => setMatches(s.docs.map((d) => ({ id: d.id, ...d.data() }))), e);
    return () => { u1(); u2(); };
  }, []);

  const players = useMemo(() => profiles.filter((p) => p.approved), [profiles]);
  const T = useMemo(() => compute(players, matches), [players, matches]);
  const mine = user ? profiles.find((p) => p.id === user.uid) : null;

  const tabs = [["board", "Leaderboard"], ["h2h", "Head to head"], ["matches", "Matches"], ["me", user ? "My profile" : "Sign in"]];
  if (isAdmin) tabs.push(["admin", "Admin"]);

  if (user === undefined) return <main><div className="muted">Loading…</div></main>;
  return (
    <main>
      <div className="flex" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
        <h1>⚽ FC27 Leaderboard {isAdmin && <span className="tag">Admin</span>}</h1>
        <button className="g" aria-label="Toggle light or dark theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? "☀️ Light" : "🌙 Dark"}</button>
      </div>
      <div className="sub">Results are entered by the admin only and are final once recorded. Rank by win % or points. Win = 3 pts, draw = 1 pt. Tap a player for their record against each opponent.</div>
      <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}</div>
      {loadErr && <div className="err card">{loadErr}</div>}
      {tab === "board" && <Board T={T} players={players} matches={matches} />}
      {tab === "h2h" && <H2H T={T} players={players} matches={matches} />}
      {tab === "matches" && <Matches T={T} matches={matches} />}
      {tab === "me" && (user ? <Me user={user} profile={mine} onRefresh={refresh} /> : <Auth />)}
      {tab === "admin" && isAdmin && <Admin user={user} profiles={profiles} players={players} T={T} />}
    </main>
  );
}
