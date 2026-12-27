import React,{useEffect,useMemo,useRef,useState}from"react";
import { Activity, Radio, MessageCircle, Brain, Mic, Trophy, BookOpen, LogIn, LogOut, Menu, Send, Volume2, RefreshCw, Bell, Wifi, WifiOff, ChevronRight, ShieldCheck, Star, Pencil, Trash2 } from "lucide-react";
import{api,getToken,wsUrl,API_BASE}from"./api";
const tabs=[["Live Match",Activity],["Prediction Arena",Trophy],["Fan Chat",MessageCircle],["AI Assistant",Brain],["Daily Quiz",BookOpen]];
function App(){
 const[token,setToken]=useState(getToken()),[user,setUser]=useState(null),[tab,setTab]=useState("Live Match"),[match,setMatch]=useState(null),[balls,setBalls]=useState([]),[commentary,setCommentary]=useState([]),[connected,setConnected]=useState(false),[error,setError]=useState("");
 const [refreshing, setRefreshing] = useState(false);
 useEffect(() => {
  if (!error) return;

  const isSuccess = /enabled|already enabled/i.test(error);
  const delay = isSuccess ? 3000 : 5000;

  const timer = setTimeout(() => {
    setError("");
  }, delay);
  return () => clearTimeout(timer);
}, [error]);
const [showProfile, setShowProfile] = useState(false);
const [chat,setChat]=useState([]),[leader,setLeader]=useState([]),[points,setPoints]=useState(0),[summary,setSummary]=useState([]),[summaryHistory,setSummaryHistory]=useState([]),[authMode,setAuthMode]=useState("login");
const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[name,setName]=useState("");
 const [generatingCommentary, setGeneratingCommentary] = useState(false);
const [aiCommentary, setAiCommentary] = useState("");
const [commentaryError, setCommentaryError] = useState("");
 const socket=useRef(null),lastSeq=useRef(0);
 const score=match?`${match.runs}/${match.wickets}`:"—";
 const overs=match?`${Math.floor(match.legalBalls/6)}.${match.legalBalls%6}`:"0.0";
 const battingTeam = match?.innings % 2 === 0
  ? match?.teamB
  : match?.teamA;

const bowlingTeam = match?.innings % 2 === 0
  ? match?.teamA
  : match?.teamB;

const displayInnings = match?.innings
  ? ((match.innings - 1) % 2) + 1
  : 1;

const matchCycle = match?.innings
  ? Math.ceil(match.innings / 2)
  : 1;
async function refresh() {
  if (refreshing) return;
  setRefreshing(true);

  try {
    const ms = await api("/matches");

    if (!Array.isArray(ms) || ms.length === 0) {
      setError("No matches available.");
      return;
    }

    const sorted = [...ms].sort(
      (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
    );

    const m =
      ms.find(x => String(x._id) === "demo") ||
      ms.find(x => String(x._id) === String(match?._id)) ||
      sorted.find(x => x.status === "live") ||
      sorted[0];

    setMatch(m);

    const completedSummaries = m.inningsSummaries || [];
    setSummaryHistory(completedSummaries);

    const latestSummary = completedSummaries.length
      ? completedSummaries[completedSummaries.length - 1]
      : null;

    setSummary(latestSummary?.highlights || []);

    const [b, c, ch, l] = await Promise.all([
      api(`/matches/${m._id}/balls?since=0`),
      api(`/matches/${m._id}/commentary`).catch(() => []),
      api(`/matches/${m._id}/chat`),
      api(`/matches/${m._id}/leaderboard`)
    ]);

    setBalls(b.balls || []);
    lastSeq.current = Math.max(
      0,
      ...(b.balls || []).map(x => x.seq)
    );

    setCommentary(c);
    setChat(ch);
    setLeader(l);

    setError("");
  } catch (e) {
    setError(`Refresh failed: ${e.message}`);
  } finally {
    setRefreshing(false);
  }
}
useEffect(() => {
  refresh();

  const timer = setInterval(() => {
    refresh();
  }, 15000);

  return () => clearInterval(timer);
}, []);
useEffect(() => {
  if (!match) return;

  let alive = true;

  const connect = () => {
    const ws = new WebSocket(
      `${wsUrl()}?matchId=${match._id}&since=${lastSeq.current}`
    );

    socket.current = ws;

    ws.onopen = () => {
      if (alive) setConnected(true);
    };

    ws.onclose = () => {
      setConnected(false);
      if (alive) setTimeout(connect, 1500);
    };

    ws.onerror = () => setConnected(false);

    ws.onmessage = (e) => {
      try {
        const d = JSON.parse(e.data);

        if (d.type === "ball" && d.seq > lastSeq.current) {
          lastSeq.current = d.seq;
          setBalls(old => [...old, d].slice(-100));

          if (d.score) {
            setMatch(old => old ? {
              ...old,
              innings: d.score.innings,
              runs: d.score.runs,
              wickets: d.score.wickets,
              legalBalls: d.score.legalBalls,
              seq: d.score.seq
            } : old);
          }
        }

        if (d.type === "commentary") {
  setCommentary(old => {
    const existing = old.some(
      item => Number(item.seq) === Number(d.seq)
    );

    const updated = existing
      ? old.map(item =>
          Number(item.seq) === Number(d.seq)
            ? { ...item, text: d.text }
            : item
        )
      : [...old, { seq: d.seq, text: d.text }];

    return updated
      .sort((a, b) => Number(a.seq) - Number(b.seq))
      .slice(-30);
  });
}
        if (d.type === "chat") {
          setChat(old => [...old, d.message].slice(-60));
        }

        if (d.type === "chat-updated") {
          setChat(old =>
            old.map(m =>
              String(m._id || m.id) === String(d.message.id)
                ? { ...m, ...d.message }
                : m
            )
          );
        }

        if (d.type === "chat-deleted") {
          setChat(old =>
            old.filter(m =>
              String(m._id || m.id) !== String(d.messageId)
            )
          );
        }

        if (d.type === "chat-cleared") {
          setChat([]);
        }
        if (d.type === "innings-summary") {
  setSummary(d.highlights || []);

  setSummaryHistory(old => [
    ...old.filter(item => item.innings !== d.innings),
    {
      innings: d.innings,
      cycle: d.cycle,
      highlights: d.highlights || []
    }
  ].sort((a, b) => a.innings - b.innings));
}
        if (d.type === "innings-start") {
          setMatch(old => old ? {
            ...old,
            innings: d.innings,
            runs: 0,
            wickets: 0,
            legalBalls: 0,
            currentOver: 0,
            status: "live"
          } : old);
        }

        if (d.type === "match-completed") {
          setMatch(old => old ? {
            ...old,
            status: "completed"
          } : old);
        }
      } catch (error) {
        console.error("WebSocket message error:", error);
      }
    };
  };

  connect();

  return () => {
    alive = false;
    socket.current?.close();
  };
}, [match?._id]);
 useEffect(()=>{if(token)api("/me").then(setUser).catch(()=>{setToken("");localStorage.removeItem("krikbuzz-token")})},[token]);
 async function submitAuth(e){e.preventDefault();try{const d=await api(`/auth/${authMode}`,{method:"POST",body:JSON.stringify(authMode==="signup"?{name,email,password}:{email,password})});localStorage.setItem("krikbuzz-token",d.token);setToken(d.token);setUser(d.user);setError("")}catch(e){setError(e.message)}}

async function enablePush() {
  try {
    if (
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      setError("Push notifications are not supported in this browser.");
      return;
    }

    if (!match?._id) {
      setError("No active match found. Please refresh the page.");
      return;
    }

    const keyData = await api("/push/public-key");

    if (!keyData.publicKey) {
      setError("Configure VAPID keys on the server first.");
      return;
    }

    const permission = await Notification.requestPermission();

    if (permission !== "granted") {
      setError("Notification permission was not granted.");
      return;
    }

    const reg = await navigator.serviceWorker.ready;

    const b64 = keyData.publicKey
      .replace(/-/g, "+")
      .replace(/_/g, "/");

    const raw = Uint8Array.from(
      atob(b64),
      c => c.charCodeAt(0)
    );

    let subscription = await reg.pushManager.getSubscription();

    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: raw
      });
    }

    await api("/push/subscribe", {
      method: "POST",
      body: JSON.stringify({
        subscription,
        matchId: String(match._id)
      })
    });

    setError("Wicket alerts enabled for the current match!");

  } catch (e) {
    console.error("Push subscription error:", e);
    setError(e.message);
  }
}
 async function logout(){localStorage.removeItem("krikbuzz-token");setToken("");setUser(null)}
 async function generateAICommentary() {
  if (!match?._id || generatingCommentary) return;

  setGeneratingCommentary(true);
  setCommentaryError("");

  try {
    const data = await api(`/matches/${match._id}/ai-commentary`, {
      method: "POST",
      body: "{}"
    });

    setAiCommentary(data.commentary);
  } catch (error) {
    setCommentaryError(error.message || "Unable to generate commentary.");
  } finally {
    setGeneratingCommentary(false);
  }
}

function speakCommentary(text) {
  if (!text || !("speechSynthesis" in window)) return;

  // Clicking again while speaking stops playback.
  if (window.speechSynthesis.speaking) {
    window.speechSynthesis.cancel();
    return;
  }

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-IN";
  utterance.rate = 1;

  window.speechSynthesis.speak(utterance);
} 
const nav = (
  <>
    {tabs.map(([label, Icon]) => (
      <button
        key={label}
        type="button"
        onClick={() => setTab(label)}
        className={`navitem ${tab === label ? "active" : ""}`}
        aria-current={tab === label ? "page" : undefined}
      >
        <Icon size={17} aria-hidden="true" />
        <span>{label}</span>
      </button>
    ))}
  </>
); if(!token)return <div className="authscreen"><div className="authcard"><div className="brand"><span className="brandmark">K</span><span>KRIKBUZZ<span className="lime"> LIVE</span></span></div><p className="muted">Every ball. Every moment. One cricket home.</p><h1>{authMode==="login"?"Welcome back":"Join the fans"}</h1>

<form onSubmit={submitAuth}>
  {authMode === "signup" && (
    <input
      aria-label="Your name"
      placeholder="Your name"
      autoComplete="name"
      value={name}
      onChange={e => setName(e.target.value)}
      required
    />
  )}

  <input
    type="email"
    aria-label="Email address"
    placeholder="Email address"
    autoComplete="email"
    value={email}
    onChange={e => setEmail(e.target.value)}
    required
  />
  <input
    type="password"
    aria-label="Password"
    placeholder="Password (8+ characters)"
    autoComplete={authMode === "login" ? "current-password" : "new-password"}
    value={password}
    onChange={e => setPassword(e.target.value)}
    minLength="8"
    required
  />
  <button type="submit" className="primary full">
    {authMode === "login" ? "Sign in" : "Create account"}
  </button>
</form>
 {error&&<p className="error">{error}</p>}<button className="linkbtn" onClick={()=>setAuthMode(authMode==="login"?"signup":"login")}>{authMode==="login"?"New here? Create an account":"Already registered? Sign in"}</button><small className="muted">Admin access is assigned only to the configured bootstrap email.</small></div></div>;
 if (token && !user) {
   return <div className="authscreen"><h2>Loading your dashboard...</h2></div>;
 }
 if (user?.role === "admin") {
return <AdminDashboard user={user} match={match} balls={balls} chat={chat} setChat={setChat} leader={leader} refresh={refresh} refreshing={refreshing} logout={logout} error={error} setError={setError}/>; }
 return <div className="app"><aside className="sidebar"><div className="brand"><span className="brandmark">K</span><span>KRIKBUZZ<span className="lime"> LIVE</span></span></div><div className="livepill"><i/> LIVE CRICKET CENTRE</div><nav aria-label="Main navigation">{nav}</nav><div className="sidebottom">
<button
  type="button"
  className="userchip"
  onClick={() => setShowProfile(!showProfile)}
>
  <div className="avatar">{user?.name?.[0] || "F"}</div>
  <div>
    <b>{user?.name || "Fan"}</b>
    <small>View profile</small>
  </div>
</button><button className="navitem" onClick={logout}><LogOut size={17}/> Sign out</button></div></aside><main className="main"><header className="topbar"><div><span className="eyebrow">CRICKET, CONNECTED</span><h2>{tab}</h2></div><div className="topright">
  <span className={`connection ${connected ? "online" : ""}`}role="status"aria-live="polite">{connected?<Wifi size={15}/>:<WifiOff size={15}/>} {connected?"Live connection":"Reconnecting"}</span>
<button
  type="button"
  className="iconbtn"
  onClick={refresh}
  disabled={refreshing}
  title={refreshing ? "Refreshing..." : "Refresh dashboard"}
  aria-label="Refresh dashboard"
>
  <RefreshCw
    size={17}
    className={refreshing ? "spin" : ""}
  />
</button>
<button
  type="button"
  className="iconbtn logout-top-btn"
  onClick={logout}
  title="Sign out"
  aria-label="Sign out"
>
  <LogOut size={17}/>
</button><button
  type="button"
  className="avatar profile-avatar"
  onClick={() => setShowProfile(!showProfile)}
  aria-label="View profile"
>
  {user?.name?.[0] || "F"}
</button></div></header>
{showProfile && (
  <div className="profile-overlay" onClick={() => setShowProfile(false)}>
    <div
      className="profile-card"
      onClick={e => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-label="User profile"
    >
      <div className="profile-card-head">
        <div className="avatar">{user?.name?.[0] || "F"}</div>
        <div>
          <b>{user?.name || "Fan"}</b>
          <p>{user?.email || "Email unavailable"}</p>
        </div>
      </div>

      <button
        type="button"
        className="profile-close"
        onClick={() => setShowProfile(false)}
      >
        Close
      </button>
    </div>
  </div>
)}
{error && (
  <div className="notice" role="alert">
    {error}
    <button
      type="button"
      aria-label="Dismiss notification"
      onClick={() => setError("")}
    >
      ×
    </button>
  </div>
)} {tab==="Live Match"&&<><section className="hero"><div className="herohead"><span className={`livepill ${match?.status === "completed" ? "completedpill" : ""}`}>
  <i/>
  {match?.status === "completed"
    ? "MATCH COMPLETED"
    : "LIVE • " + (match?.title || "MATCH")}
</span><button className="secondary" onClick={enablePush}><Bell size={14}/> Enable wicket alerts</button></div><div className="teams"><div><div className="flag">🇮🇳</div><h3>{match?.teamA||"India"}</h3><small>HOME</small></div><div className="scoreblock"><strong>{score}</strong><span>{overs} overs</span><small>{match?.status||"Loading match"}</small></div><div><div className="flag">🇦🇺</div><h3>{match?.teamB||"Australia"}</h3><small>AWAY</small></div></div>
<div className="innings-info">
  <span>
    CYCLE {matchCycle} · INNINGS {displayInnings}
  </span>
  <h3>🏏 {battingTeam || "Waiting"} batting</h3>
  <p>🎯 {bowlingTeam || "Waiting"} bowling</p>
</div>
<div className="herofoot"><span><Activity size={15}/> Run rate: {match?.legalBalls?((match.runs/(match.legalBalls/6))||0).toFixed(2):"0.00"}</span><span><Radio size={15}/> Ball #{match?.seq||0}</span><span><ShieldCheck size={15}/> Live data</span></div></section>
{match?.status === "completed" && (
  <section style={{
    background: "#202d24",
    border: "1px solid #70c77b",
    borderRadius: "14px",
    padding: "22px",
    marginBottom: "20px",
    textAlign: "center"
  }}>
    <Trophy size={34} color="#8be09a" />
    <h2 style={{ color: "#8be09a", margin: "10px 0" }}>
      MATCH COMPLETED
    </h2>
    <h3>{match.teamA} vs {match.teamB}</h3>
    <h2>{match.runs}/{match.wickets}</h2>
    <p>
      Final innings score · {Math.floor(match.legalBalls / 6)}.
      {match.legalBalls % 6} overs
    </p>
    <p>
      Both innings have been completed. The final result is saved.
    </p>
  </section>
)}
{user?.role==="admin"&&<div className="adminbar">
  <span>Admin controls</span><button className="secondary" onClick={async()=>{try{await api(`/matches/${match._id}/simulate`,{method:"POST",body:"{}"});refresh()}catch(e){setError(e.message)}}}>Simulate one ball</button></div>}<div className="grid2"><section className="panel"><div className="panelhead"><div><span className="eyebrow">DELIVERY TRACKER</span><h3>Ball-by-ball feed</h3></div><span className="tag">REAL TIME</span></div><div className="ballstrip">{balls.slice(-12).reverse().map(b=><span key={b.seq} className={`ball ${b.wicket?"wicket":b.runs>=4?"boundary":""}`}>{b.wicket?"W":b.extraType?"EX":b.runs}</span>)}</div><div className="feed">{balls.slice(-8).reverse().map(b=><div className="feedrow" key={b.seq}><span className="feedover">{b.over}.{b.ballInOver}</span><span>{b.description}</span><b>{b.wicket?"WICKET":`+${b.runs}`}</b></div>)}</div></section><section className="panel">
  <section className="panel">
  <div className="panelhead">
    <div>
      <span className="eyebrow">AI GENERATED</span>
      <h3>Commentary & Highlights</h3>
    </div>
    <Brain size={19}/>
  </div>

  {/* Manual AI Commentary */}
  <button
    className="primary"
    onClick={generateAICommentary}
    disabled={generatingCommentary || !match?._id}
  >
    <Brain size={15}/>
    {generatingCommentary ? "Generating..." : "Generate AI Commentary"}
  </button>

  {commentaryError && (
    <p className="error">{commentaryError}</p>
  )}

  {aiCommentary && (
  <div className="ai-commentary">
    <p>{aiCommentary}</p>

    <button
      className="secondary"
      onClick={() => speakCommentary(aiCommentary)}
    >
      <Volume2 size={16} /> Listen
    </button>
  </div>
)}

  {/* Existing live commentary */}
  {commentary.length > 0 && (
    <>
      <p className="eyebrow">LIVE COMMENTARY FEED</p>
      {commentary.slice(-7).reverse().map((c, i) => (
        <p className="comment" key={`${c.seq}-${i}`}>
          {c.text}
        </p>
      ))}
    </>
  )}

  <hr/>

{/* Automatic AI Innings Highlights */}
<div className="panelhead">
  <div>
    <span className="eyebrow">AI MATCH ANALYSIS</span>
    <h3>Innings Highlights</h3>
  </div>
  <Star size={19}/>
</div>

<p className="muted">
  Three AI-generated highlights appear automatically after each innings
  is completed.
</p>

{summaryHistory.length > 0 ? (
  <div className="summary">
    {summaryHistory
      .slice()
      .sort((a, b) => a.innings - b.innings)
      .map(item => (
        <div key={item.innings} className="innings-summary">
          <h4>
            Cycle {item.cycle || Math.ceil(item.innings / 2)}
            {" · "}
            Innings {((item.innings - 1) % 2) + 1}
            {" · "}
            {item.innings % 2 === 1 ? "India" : "Australia"}
          </h4>

          {(item.highlights || []).map((highlight, i) => (
            <p key={i}>
              • {highlight.replace(/^\d+[\).\s]*/, "")}
            </p>
          ))}

          <hr />
        </div>
      ))}
    <button
      className="secondary"
      onClick={() =>
        speakCommentary(
          summaryHistory
            .flatMap(item => item.highlights || [])
            .join(". ")
        )
      }
    >
      <Volume2 size={16}/> Listen to all highlights
    </button>
  </div>
) : (
  <p className="muted">
    Highlights will appear here once the first innings is completed.
  </p>
)}
</section></section></div><div className="callout"><div><b>Stay ahead of every over</b><p>Make a prediction before the next over begins and climb the fan leaderboard.</p></div><button className="primary" onClick={()=>setTab("Prediction Arena")}>Play now <ChevronRight size={16}/></button></div></>}
 {tab==="Prediction Arena"&&<Prediction match={match} user={user} onUpdate={()=>{api(`/matches/${match?._id}/leaderboard`).then(setLeader).catch(()=>{})}} leader={leader} points={points} setPoints={setPoints}/>}
 {tab==="Fan Chat"&&<ChatPanel match={match} chat={chat} setChat={setChat}/>}
 {tab==="AI Assistant"&&<Assistant match={match}/>}
 {tab==="Daily Quiz"&&<QuizPanel/>}
 <footer>KRikbuzz Live <span>•</span> Free fan experience <span>•</span> Virtual points have no monetary value</footer></main></div>
}

function AdminDashboard({user,match,balls,chat,setChat,leader,refresh,refreshing,logout,error,setError}) {
  const [busy, setBusy] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

  useEffect(() => {
    if (!error) return;
    const isSuccess = /enabled|already enabled|successfully|cleared/i.test(error);
    const delay = isSuccess ? 3000 : 5000;

    const timer = setTimeout(() => {
      setError("");
    }, delay);

    return () => clearTimeout(timer);
  }, [error, setError]);

  const [activeSection, setActiveSection] = useState("overview");
  const [predictions, setPredictions] = useState([]);
  const [predictionStats, setPredictionStats] = useState({
    totalPredictions: 0,
    totalPointsAwarded: 0
  });
  const [predictionFilter, setPredictionFilter] = useState("all");
  const [predictionLoading, setPredictionLoading] = useState(false);
  const [quizAnalytics, setQuizAnalytics] = useState(null);
  const [quizLoading, setQuizLoading] = useState(false);

  async function loadPredictions() {
    if (!match?._id) return;

    setPredictionLoading(true);
    try {
      const data = await api(`/admin/matches/${match._id}/predictions`);

      setPredictions(data.predictions || []);
      setPredictionStats({
        totalPredictions: data.totalPredictions || 0,
        totalPointsAwarded: data.totalPointsAwarded || 0
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setPredictionLoading(false);
    }
  }

  async function loadQuizAnalytics() {
    setQuizLoading(true);

    try {
      const data = await api("/admin/quizzes/today");
      setQuizAnalytics(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setQuizLoading(false);
    }
  }

  useEffect(() => {
    loadPredictions();
    const timer = setInterval(loadPredictions, 10000);
    return () => clearInterval(timer);
  }, [match?._id]);

  useEffect(() => {
    if (activeSection === "quiz") {
      loadQuizAnalytics();
    }
  }, [activeSection]);

  async function simulateBall() {
    if (!match) return;
    setBusy(true);

    try {
      await api(`/matches/${match._id}/simulate`, {
        method: "POST",
        body: "{}"
      });
      await refresh();
      setError("Demo ball simulated successfully.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function clearEveryone() {
    if (!match) return;
    if (!window.confirm("Clear all chat messages for every user?")) return;

    setBusy(true);
    try {
      await api(`/matches/${match._id}/chat`, {method: "DELETE"});
      setChat([]);
      setError("Chat cleared for everyone.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const filteredPredictions = predictions.filter(p => {
    if (predictionFilter === "pending") return p.resultStatus === "pending";
    if (predictionFilter === "correct") return p.resultStatus === "correct";
    if (predictionFilter === "partial") return p.resultStatus === "partial";
    if (predictionFilter === "incorrect") return p.resultStatus === "incorrect";
    return true;
  });

  const pendingPredictions = predictions.filter(p => p.resultStatus === "pending").length;
  const correctPredictions = predictions.filter(p => p.resultStatus === "correct").length;
  const partialPredictions = predictions.filter(p => p.resultStatus === "partial").length;
  const incorrectPredictions = predictions.filter(p => p.resultStatus === "incorrect").length;

  const scoredCount = correctPredictions + partialPredictions + incorrectPredictions;
  const accuracy = scoredCount
    ? ((correctPredictions / scoredCount) * 100).toFixed(1)
    : "0.0";

  const navItems = [
    {id:"overview", label:"Overview", icon:Activity},
    {id:"operations", label:"Match Operations", icon:Radio},
    {id:"predictions", label:"Predictions", icon:Trophy},
    {id:"chat", label:"Chat Moderation", icon:MessageCircle},
    {id:"quiz", label:"Quiz Monitoring", icon:BookOpen}
  ];

  function renderPage() {
    switch (activeSection) {
      case "overview":
        return (
          <>
            <section className="panel admin-welcome">
              <span className="eyebrow">WELCOME BACK, ADMIN</span>
              <h2>Control your cricket experience.</h2>
              <p className="muted">
                Monitor matches, manage fan activity and moderate the community.
              </p>
            </section>

            <div className="admin-stats">
              <div className="panel admin-stat">
                <Activity size={20}/>
                <span>Current score</span>
                <strong>{match ? `${match.runs}/${match.wickets}` : "—"}</strong>
              </div>
              <div className="panel admin-stat">
                <Radio size={20}/>
                <span>Ball sequence</span>
                <strong>{match?.seq ?? 0}</strong>
              </div>
              <div className="panel admin-stat">
                <MessageCircle size={20}/>
                <span>Loaded chat messages</span>
                <strong>{chat.length}</strong>
              </div>
              <div className="panel admin-stat">
                <Trophy size={20}/>
                <span>Leaderboard entries</span>
                <strong>{leader.length}</strong>
              </div>
            </div>

            <section className="panel">
              <div className="panelhead">
                <div>
                  <span className="eyebrow">LIVE MATCH</span>
                  <h3>Current match status</h3>
                </div>
                <span className="tag">{match?.status || "Loading"}</span>
              </div>

              <div className="admin-score">
                <div>
                  <h3>{match?.teamA || "Team A"}</h3>
                  <strong>{match?.runs ?? 0}/{match?.wickets ?? 0}</strong>
                  <p className="muted">
                    {Math.floor((match?.legalBalls || 0) / 6)}.
                    {(match?.legalBalls || 0) % 6} overs
                  </p>
                </div>
                <div>
                  <h3>{match?.teamB || "Team B"}</h3>
                  <p className="muted">Opposition</p>
                </div>
              </div>

              <button className="primary" onClick={() => setActiveSection("operations")}>
                Manage match <Radio size={15}/>
              </button>
            </section>

            <section className="panel">
              <div className="panelhead">
                <h3>Recent deliveries</h3>
                <Activity size={19}/>
              </div>

              {balls.length ? balls.slice(-7).reverse().map(b => (
                <div className="feedrow" key={b.seq}>
                  <span className="feedover">{b.over}.{b.ballInOver}</span>
                  <span>{b.description || `${b.runs} runs`}</span>
                  <b>{b.wicket ? "WICKET" : `+${b.runs}`}</b>
                </div>
              )) : <p className="muted">No deliveries available.</p>}
            </section>
          </>
        );

      case "operations":
        return (
          <>
            <section className="panel admin-match">
              <div className="panelhead">
                <div>
                  <span className="eyebrow">MATCH OPERATIONS</span>
                  <h3>Live match control</h3>
                </div>
                <span className="tag">{match?.status || "Loading"}</span>
              </div>

              <div className="admin-score">
                <div>
                  <h3>{match?.teamA || "Team A"}</h3>
                  <strong>{match?.runs ?? 0}/{match?.wickets ?? 0}</strong>
                  <p className="muted">
                    {Math.floor((match?.legalBalls || 0) / 6)}.
                    {(match?.legalBalls || 0) % 6} overs
                  </p>
                </div>
                <div>
                  <h3>{match?.teamB || "Team B"}</h3>
                  <p className="muted">Opposition</p>
                </div>
              </div>

              <div className="admin-actions">
                <button
                  className="primary"
                  onClick={simulateBall}
                  disabled={!match || match.status !== "live" || busy}
                >
                  {busy ? "Please wait..." : "Simulate one ball"}
                </button>

                <button className="secondary" onClick={refresh}>
                  <RefreshCw size={15}/> Refresh match
                </button>
              </div>

              <p className="muted">
                Simulation uses your existing admin-protected demo endpoint.
              </p>
            </section>

            <section className="panel">
              <div className="panelhead">
                <h3>Recent deliveries</h3>
                <Activity size={19}/>
              </div>

              {balls.length ? balls.slice(-15).reverse().map(b => (
                <div className="feedrow" key={b.seq}>
                  <span className="feedover">{b.over}.{b.ballInOver}</span>
                  <span>{b.description || `${b.runs} runs`}</span>
                  <b>{b.wicket ? "WICKET" : `+${b.runs}`}</b>
                </div>
              )) : <p className="muted">No deliveries available.</p>}
            </section>
          </>
        );

      case "predictions":
        return (
          <>
            <div className="admin-stats">
              <div className="panel admin-stat">
                <Trophy size={18}/>
                <span>Total predictions</span>
                <strong>{predictionStats.totalPredictions}</strong>
              </div>
              <div className="panel admin-stat">
                <Activity size={18}/>
                <span>Pending</span>
                <strong>{pendingPredictions}</strong>
              </div>
              <div className="panel admin-stat">
                <Activity size={18}/>
                <span>Correct</span>
                <strong>{correctPredictions}</strong>
              </div>
              <div className="panel admin-stat">
                <Trophy size={18}/>
                <span>Partially correct</span>
                <strong>{partialPredictions}</strong>
              </div>
              <div className="panel admin-stat">
                <Activity size={18}/>
                <span>Incorrect</span>
                <strong>{incorrectPredictions}</strong>
              </div>
              <div className="panel admin-stat">
                <Trophy size={18}/>
                <span>Points awarded</span>
                <strong>{predictionStats.totalPointsAwarded}</strong>
              </div>
              <div className="panel admin-stat">
                <Activity size={18}/>
                <span>Exact accuracy</span>
                <strong>{accuracy}%</strong>
              </div>
            </div>

            <section className="panel">
              <div className="panelhead">
                <div>
                  <span className="eyebrow">PREDICTION MANAGEMENT</span>
                  <h3>Prediction history</h3>
                </div>

                <button
                  className="secondary"
                  onClick={loadPredictions}
                  disabled={predictionLoading}
                >
                  <RefreshCw size={15}/>
                  {predictionLoading ? "Loading..." : "Refresh"}
                </button>
              </div>

              <h3>Filter predictions</h3>

              <div className="admin-actions">
                {[
                  ["all", "All"],
                  ["pending", "Pending"],
                  ["correct", "Correct"],
                  ["partial", "Partially correct"],
                  ["incorrect", "Incorrect"]
                ].map(([value, label]) => (
                  <button
                    key={value}
                    className={predictionFilter === value ? "primary" : "secondary"}
                    onClick={() => setPredictionFilter(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <h3>Prediction history</h3>

              {predictionLoading ? (
                <p className="muted">Loading predictions...</p>
              ) : filteredPredictions.length ? (
                filteredPredictions.map(p => (
                  <div className="feedrow" key={p._id}>
                    <div>
                      <b>{p.userName || "Unknown user"}</b>
                      <p className="muted">Innings {p.innings} · Over {p.over}</p>
                      <p className="muted">Predicted: {p.bucket}</p>
                      <p className="muted">Actual runs: {p.actualRuns ?? "Not available"}</p>
                      <p className="muted">Actual bucket: {p.actualBucket || "Pending"}</p>
                    </div>
                    <div>
                      <b>
                        {p.resultStatus === "correct" ? "CORRECT" :
                         p.resultStatus === "partial" ? "PARTIALLY CORRECT" :
                         p.resultStatus === "incorrect" ? "INCORRECT" : "PENDING"}
                      </b>
                      <p className="muted">
                        {p.scored ? `${p.points} points` : "Awaiting result"}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <p className="muted">No predictions found for this filter.</p>
              )}
            </section>

            <section className="panel">
              <div className="panelhead">
                <h3>Fan leaderboard</h3>
                <Trophy size={19}/>
              </div>

              {leader.length ? leader.slice(0, 10).map((x, i) => (
                <div className="leaderrow" key={x._id}>
                  <span className="rank">{i + 1}</span>
                  <b>{x.name}</b>
                  <strong>{x.points} pts</strong>
                </div>
              )) : <p className="muted">No leaderboard entries yet.</p>}

              <p className="muted">
                Exact accuracy = exact predictions divided by all scored predictions.
                Partially correct predictions earn 3 points.
              </p>
            </section>
          </>
        );

      case "chat":
        return (
          <section className="panel admin-moderation">
            <div className="panelhead">
              <div>
                <span className="eyebrow">COMMUNITY MANAGEMENT</span>
                <h3>Chat moderation</h3>
              </div>

              <button
                className="secondary"
                onClick={clearEveryone}
                disabled={busy || !match}
              >
                <Trash2 size={15}/> Clear chat for everyone
              </button>
            </div>

            <p className="muted">
              Admins can delete other users' messages and clear the entire match chat.
            </p>

            <ChatPanel match={match} chat={chat} setChat={setChat}/>
          </section>
        );

      case "quiz":
        return (
          <>
            <section className="panel">
              <div className="panelhead">
                <div>
                  <span className="eyebrow">DAILY QUIZ ANALYTICS</span>
                  <h3>Quiz Monitoring</h3>
                  <p className="muted">
                    Date: {quizAnalytics?.date || "Loading..."}
                  </p>
                </div>

                <button
                  className="secondary"
                  onClick={loadQuizAnalytics}
                  disabled={quizLoading}
                >
                  {quizLoading ? "Loading..." : "Refresh"}
                </button>
              </div>

              {!quizAnalytics ? (
                <p>Loading analytics...</p>
              ) : !quizAnalytics.quizExists ? (
                <p>Today's quiz has not been created yet.</p>
              ) : (
                <div className="admin-stats">
                  <div className="panel admin-stat">
                    <span>Total participants</span>
                    <strong>{quizAnalytics.totalAttempts}</strong>
                  </div>

                  <div className="panel admin-stat">
                    <span>Total questions</span>
                    <strong>{quizAnalytics.totalQuestions}</strong>
                  </div>

                  <div className="panel admin-stat">
                    <span>Average score</span>
                    <strong>{quizAnalytics.averageScore}</strong>
                  </div>

                  <div className="panel admin-stat">
                    <span>Highest score</span>
                    <strong>{quizAnalytics.highestScore}</strong>
                  </div>

                  <div className="panel admin-stat">
                    <span>Perfect scores</span>
                    <strong>{quizAnalytics.perfectScores}</strong>
                  </div>
                </div>
              )}
            </section>

            {quizAnalytics?.quizExists && (
              <>
                <section className="panel">
                  <div className="panelhead">
                    <h3>Participant Leaderboard</h3>
                  </div>

                  {quizAnalytics.leaderboard?.length > 0 ? (
                    quizAnalytics.leaderboard.map(x => (
                      <div className="leaderrow" key={x.rank}>
                        <span className="rank">{x.rank}</span>
                        <b>{x.userName}</b>
                        <strong>{x.score}/{x.total}</strong>
                      </div>
                    ))
                  ) : (
                    <p className="muted">No participants yet.</p>
                  )}
                </section>

                <section className="panel">
                  <div className="panelhead">
                    <h3>Question-wise Performance</h3>
                  </div>

                  {quizAnalytics.questionStats?.map((q, i) => (
                    <div className="feedrow" key={i}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <b>Question {i + 1}</b>
                        <p>{q.question}</p>
                        <p className="muted">
                          Correct: {q.correctCount} · Incorrect: {q.incorrectCount}
                        </p>
                      </div>
                      <strong>{q.accuracy}%</strong>
                    </div>
                  ))}
                </section>
              </>
            )}
          </>
        );

      default:
        return <section className="panel">Page not found.</section>;
    }
  }

  return (
    <div className="app admin-app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brandmark">K</span>
          <span>KRIKBUZZ<span className="lime"> LIVE</span></span>
        </div>

        <div className="livepill"><i/> ADMIN CONTROL CENTER</div>

        <nav aria-label="Admin navigation">
          {navItems.map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`navitem ${activeSection === item.id ? "active" : ""}`}
                onClick={() => setActiveSection(item.id)}
              >
                <Icon size={17}/>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebottom">
          <div className="userchip">
            <div className="avatar">{user?.name?.[0] || "A"}</div>
            <div>
              <b>{user?.name || "Admin"}</b>
              <small>Administrator</small>
            </div>
          </div>

          <button className="navitem" onClick={logout}>
            <LogOut size={17}/> Sign out
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <span className="eyebrow">KRIKBUZZ LIVE MANAGEMENT</span>
            <h2>
              {navItems.find(x => x.id === activeSection)?.label || "Admin Dashboard"}
            </h2>
          </div>

          <div className="topright">
            <span className="tag">ADMIN</span>

            <button
              type="button"
              className="iconbtn"
              onClick={refresh}
              disabled={busy}
              title="Refresh dashboard"
              aria-label="Refresh dashboard"
            >
              <RefreshCw size={17} className={refreshing ? "spin" : ""}/>
            </button>

            <button
              type="button"
              className="iconbtn"
              onClick={() => setShowProfile(true)}
              title="View admin profile"
              aria-label="View admin profile"
            >
              <span className="avatar">{user?.name?.[0] || "A"}</span>
            </button>

            <button
              type="button"
              className="logout-top-btn"
              onClick={logout}
              title="Logout"
            >
              <LogOut size={16}/>
              <span>Logout</span>
            </button>
          </div>
        </header>

        {showProfile && (
          <div
            className="profile-overlay"
            onClick={() => setShowProfile(false)}
          >
            <div
              className="profile-card"
              onClick={e => e.stopPropagation()}
            >
              <div className="panelhead">
                <h3>Admin Profile</h3>

                <button
                  type="button"
                  className="iconbtn"
                  onClick={() => setShowProfile(false)}
                  aria-label="Close profile"
                >
                  ×
                </button>
              </div>

              <div className="profile-info">
                <div className="avatar">
                  {user?.name?.[0] || "A"}
                </div>

                <h3>{user?.name || "Admin"}</h3>
                <p className="muted">
                  {user?.email || "Email not available"}
                </p>
                <span className="tag">Administrator</span>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="notice">
            {error}
            <button onClick={() => setError("")}>×</button>
          </div>
        )}

        {renderPage()}

        <footer>
          KRIKBUZZ LIVE <span>•</span> Administrator Control Center
        </footer>
      </main>
    </div>
  );
}

function Prediction({match,user,leader,points,setPoints,onUpdate}){const[bucket,setBucket]=useState("6-10"),[msg,setMsg]=useState("");async function predict(){try{await api(`/matches/${match._id}/predictions`,{method:"POST",body:JSON.stringify({innings:match.innings,over:match.currentOver+1,bucket})});setMsg("Prediction submitted. Good luck!");onUpdate()}catch(e){setMsg(e.message)}}return <div className="contentgrid"><section className="panel"><span className="eyebrow">FREE • ENTERTAINMENT ONLY</span><h3>Predict the next over</h3><p className="muted">Choose the total runs you think will be scored in over {match?.currentOver+1||1}. Predictions lock when the over begins.</p><div className="bucketrow">{["0-5", "6-10", "11+"].map(x => (
  <button
    key={x}
    type="button"
    onClick={() => setBucket(x)}
    className={`bucket ${bucket === x ? "selected" : ""}`}
    aria-pressed={bucket === x}>
    <b>{x}</b><small>runs</small></button>
))}  </div><button className="primary" onClick={predict} disabled={!match}>Submit prediction</button>{msg&&<p className="notice">{msg}</p>}<div className="rules"><b>Scoring rules</b><p>Exact bucket: 10 points · Adjacent bucket: 3 points · Otherwise: 0 points.</p><small>No deposits, purchases, cash conversion, withdrawals or money transfers.</small></div></section><section className="panel"><div className="panelhead"><h3><Trophy size={18}/> Fan leaderboard</h3><span className="tag">TOP 50</span></div>{leader.length?leader.map((x,i)=><div className="leaderrow" key={x._id}><span className="rank">{i+1}</span><b>{x.name}</b><strong>{x.points} pts</strong></div>):<p className="muted">Predictions will appear here as fans participate.</p>}</section></div>}
function ChatPanel({match,chat,setChat}) {
  const [text,setText] = useState("");
  const [msg,setMsg] = useState("");
  const [currentUser,setCurrentUser] = useState(null);
  const [editingId,setEditingId] = useState(null);
  const [editText,setEditText] = useState("");
  const [hiddenIds,setHiddenIds] = useState([]);
  useEffect(() => {
    api("/me")
      .then(setCurrentUser)
      .catch(e => setMsg(e.message));
  }, []);
  useEffect(() => {
  if (!currentUser || !match?._id) return;

  const key = `krikbuzz-hidden-chat-${currentUser._id}-${match._id}`;

  try {
    const saved = JSON.parse(localStorage.getItem(key) || "[]");
    setHiddenIds(saved);
  } catch {
    setHiddenIds([]);
  }
}, [currentUser, match?._id]);

  async function send(e) {
    e.preventDefault();
    if (!text.trim()) return;

    try {
      await api(`/matches/${match._id}/chat`, {
        method:"POST",
        body:JSON.stringify({text:text.trim()})
      });
      setText("");
      setMsg("");
    } catch(e) {
      setMsg(e.message);
    }
  }

  async function saveEdit(id) {
    if (!editText.trim()) {
      setMsg("Message cannot be empty");
      return;
    }

    try {
      await api(`/matches/${match._id}/chat/${id}`, {
        method:"PATCH",
        body:JSON.stringify({text:editText.trim()})
      });
      setEditingId(null);
      setEditText("");
      setMsg("");
    } catch(e) {
      setMsg(e.message);
    }
  }

  async function deleteMessage(id) {
    if (!window.confirm("Delete this message for everyone?")) return;

    try {
      await api(`/matches/${match._id}/chat/${id}`, {
        method:"DELETE"
      });
      setMsg("");
    } catch(e) {
      setMsg(e.message);
    }
  }

  function clearForMe() {
  if (!currentUser) return;

  const ids = [
    ...new Set([
      ...hiddenIds,
      ...chat.map(m => String(m._id || m.id))
    ])
  ];

  const key = `krikbuzz-hidden-chat-${currentUser._id}-${match._id}`;

  localStorage.setItem(key, JSON.stringify(ids));
  setHiddenIds(ids);
}

  return (
    <section className="panel chatpanel">

      <div className="panelhead">
        <div>
          <span className="eyebrow">MATCH COMMUNITY</span>
          <h3>Fan chat</h3>
        </div>
        <span className="tag">5 MESSAGES / 10 SEC</span>
      </div>

      <div className="chat-actions">
        <button
          type="button"
          className="chat-clear-btn"
          onClick={clearForMe}
          title="Clear chat for me"
        >
          Clear for me
        </button>
      </div>

      <div className="chatlist">
        {chat
  .filter(m => !hiddenIds.includes(String(m._id || m.id)))
  .map((m,i) => {
          const id = String(m._id || m.id);
          const mine = currentUser &&
            String(m.userId) === String(currentUser._id);
          const canDelete = mine || currentUser?.role === "admin";

          return (
            <div
              className={`chatmsg ${mine ? "own-message" : ""}`}
              key={id || i}
            >
              <div className="avatar mini">
                {m.userName?.[0] || "F"}
              </div>

              <div className="chatmsg-content">
                <div className="chatmsg-top">
                  <b>{mine ? "You" : (m.userName || "Fan")}</b>

                  <div className="chatmsg-tools">
                    {editingId !== id && mine && (
                      <button
                        type="button"
                        className="chat-icon-btn"
                        title="Edit message"
                        aria-label="Edit message"
                        onClick={() => {
                          setEditingId(id);
                          setEditText(m.text);
                          setMsg("");
                        }}
                      >
                        <Pencil size={14}/>
                      </button>
                    )}

                    {editingId !== id && canDelete && (
                      <button
                        type="button"
                        className="chat-icon-btn delete-icon"
                        title="Delete message"
                        aria-label="Delete message"
                        onClick={() => deleteMessage(id)}
                      >
                        <Trash2 size={14}/>
                      </button>
                    )}
                  </div>
                </div>

                {editingId === id ? (
                  <div className="chat-edit-box">
                    <input
                      value={editText}
                      onChange={e=>setEditText(e.target.value)}
                      maxLength="500"
                      autoFocus
                    />
                    <button
                      type="button"
                      className="chat-save-btn"
                      onClick={()=>saveEdit(id)}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className="chat-cancel-btn"
                      onClick={()=>{
                        setEditingId(null);
                        setEditText("");
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <>
                    <p>{m.text}</p>
                    {m.isEdited && <small className="chat-edited">Edited</small>}
                  </>
                )}
              </div>
            </div>
          );
        })}

        {chat.length === 0 && (
          <p className="chat-empty">No messages yet. Start the conversation!</p>
        )}
      </div>

      <form className="chatform" onSubmit={send}>
        <label htmlFor="fan-chat-message" className="muted">
  Write your message
</label>

<input
  id="fan-chat-message"
  aria-label="Fan chat message"
  value={text}
  onChange={e => setText(e.target.value)}
  maxLength="500"
  placeholder="Share your match thoughts…"
  required
/>
        <button className="primary" type="submit" aria-label="Send message">
          <Send size={16}/>
        </button>
      </form>

      {msg && <p className="error">{msg}</p>}

    </section>
  );
}


function Assistant({match}) {
  const [q,setQ] = useState("What is the current score?");
  const [answer,setAnswer] = useState("");
  const [busy,setBusy] = useState(false);
  const [err,setErr] = useState("");

  async function ask(question=q) {
    if (!question.trim()) {
      setErr("Please enter a question.");
      return;
    }

    setBusy(true);
    setErr("");

    try {
      const d = await api(`/matches/${match._id}/ask`, {
        method:"POST",
        body:JSON.stringify({question})
      });
      setAnswer(d.answer);
    } catch(e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  function voice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SR) {
      setErr("Speech recognition is not supported in this browser.");
      return;
    }

    const rec = new SR();
    rec.lang = "en-IN";
    rec.onresult = e => {
      const spoken = e.results[0][0].transcript;
      setQ(spoken);
      ask(spoken);
    };
    rec.onerror = () => setErr("Could not recognize speech. Please try again.");
    rec.start();
  }

 function speak() {
  if (!answer || !("speechSynthesis" in window)) return;

  if (window.speechSynthesis.speaking) {
    window.speechSynthesis.cancel();
    return;
  }

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(answer);
  utterance.lang = "en-IN";
  window.speechSynthesis.speak(utterance);
}
  return (
    <div className="assistantgrid">
      <section className="panel">
        <span className="eyebrow">ASK THE MATCH</span>
        <h3>Your AI cricket companion</h3>
        <p className="muted">
          Ask questions about the selected live match.
          Score facts are retrieved from stored match data.
        </p>

        <div className="askbox">
          <label htmlFor="match-question" className="muted">
  Ask a question about the live match
</label>

<textarea
  id="match-question"
  aria-label="Question about the live match"
  value={q}
  onChange={e => setQ(e.target.value)}
  rows="3"
  placeholder="Ask something about the match..."
/>

          <div className="askactions">
            <button
              className="primary"
              onClick={()=>ask()}
              disabled={busy}
            >
              {busy ? "Thinking…" : "Ask question"}
            </button>

            <button className="secondary" onClick={voice} title="Ask by voice">
              <Mic size={16}/> Speak
            </button>
          </div>
        </div>

        {err && <p className="error">{err}</p>}

        {answer && (
  <div className="ai-answer">
    <p>{answer}</p>
    <button className="secondary" onClick={speak}>
      <Volume2 size={16} /> Listen
    </button>
  </div>
)}
      </section>

      <section className="panel">
        <span className="eyebrow">CRICKET CHATBOT</span>
        <h3>General cricket questions</h3>
        <p className="muted">
          Ask about rules, formats, strategy and cricket terminology.
        </p>
        <Chatbot/>
      </section>
    </div>
  );
}

function Chatbot() {
  const [q,setQ] = useState("Explain the powerplay in cricket");
  const [a,setA] = useState("");
  const [err,setErr] = useState("");
  const [busy,setBusy] = useState(false);

  async function go(question=q) {
    if (!question.trim()) {
      setErr("Please enter a question.");
      return;
    }

    setBusy(true);
    setErr("");

    try {
      const d = await api("/chatbot", {
        method:"POST",
        body:JSON.stringify({question})
      });
      setA(d.answer);
    } catch(e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  function voice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SR) {
      setErr("Speech recognition is not supported in this browser.");
      return;
    }

    const rec = new SR();
    rec.lang = "en-IN";
    rec.onresult = e => {
      const spoken = e.results[0][0].transcript;
      setQ(spoken);
      go(spoken);
    };
    rec.onerror = () => setErr("Could not recognize speech. Please try again.");
    rec.start();
  }

  function speak() {
  if (!a || !("speechSynthesis" in window)) return;

  if (window.speechSynthesis.speaking) {
    window.speechSynthesis.cancel();
    return;
  }

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(a);
  utterance.lang = "en-IN";
  window.speechSynthesis.speak(utterance);
}

  return (
    <>
      <label htmlFor="cricket-question" className="muted">
  Ask a general cricket question
</label>

<textarea
  id="cricket-question"
  aria-label="General cricket question"
  rows="3"
  value={q}
  onChange={e => setQ(e.target.value)}
  placeholder="Ask a cricket question..."
/>

      <div className="askactions">
        <button
          className="primary"
          onClick={()=>go()}
          disabled={busy}
        >
          {busy ? "Thinking…" : "Ask cricket chatbot"}
        </button>

        <button className="secondary" onClick={voice} title="Ask by voice">
          <Mic size={16}/> Speak
        </button>
      </div>

      {err && <p className="error">{err}</p>}

      {a && (
        <div className="answer">
          <div className="panelhead">
            <b><Brain size={17}/> Answer</b>
            <button
              className="iconbtn"
              onClick={speak}
              title="Read answer aloud"
            >
              <Volume2 size={16}/>
            </button>
          </div>
          {a}
        </div>
      )}
    </>
  );
}

function QuizPanel() {
  const [quiz, setQuiz] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [attempted, setAttempted] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    async function loadQuiz() {
      try {
        const q = await api("/quizzes/today");
        setQuiz(q);

        const previous = await api(
          `/quizzes/${q._id}/my-attempt`
        );

        if (previous.attempted) {
          setAttempted(true);
          setResult(previous);
        }
      } catch (e) {
        setErr(e.message);
      }
    }

    loadQuiz();
  }, []);

  async function submit() {
    try {
      const d = await api(`/quizzes/${quiz._id}/attempt`, {
        method: "POST",
        body: JSON.stringify({
          answers: quiz.questions.map((_, i) =>
            Number(answers[i] ?? -1)
          )
        })
      });

      setResult(d);
      setAttempted(true);
    } catch (e) {
      setErr(e.message);
    }
  }

  return (
    <section className="panel quizpanel">
      <div className="panelhead">
        <div>
          <span className="eyebrow">DAILY CHALLENGE</span>
          <h3>Cricket quick quiz</h3>
        </div>
        <BookOpen size={22} />
      </div>

      {quiz?.questions.map((q, i) => (
        <fieldset className="question" key={i}>
  <legend>{i + 1}. {q.question}</legend>
          {q.options.map((o, j) => (
            <label className="option" key={j}>
              <input
                type="radio"
                name={`q${i}`}
                checked={String(answers[i]) === String(j)}
                disabled={attempted}
                onChange={() =>
                  setAnswers(a => ({ ...a, [i]: j }))
                }
              />
              {o}
            </label>
          ))}
          </fieldset>
      ))}

      {quiz && (
        <button
          className="primary"
          onClick={submit}
          disabled={attempted || Object.keys(answers).length !== quiz.questions.length}
        >
          Submit answers
        </button>
      )}

      {result && (
        <div className="answer">
          <h3>You scored {result.score}/{result.total} points</h3>
          {result.explanations.map((x, i) => (
            <p key={i}>• {x}</p>
          ))}
          <p>You have completed today's quiz.</p>
        </div>
      )}

      {err && <p className="error">{err}</p>}
    </section>
  );
}
export default App;
