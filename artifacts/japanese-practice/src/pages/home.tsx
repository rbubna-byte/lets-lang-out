import { useState, useEffect, useRef, useCallback } from "react";
import { Mic, MicOff, Loader2, Volume2, AlertCircle, ExternalLink } from "lucide-react";
import { useGetConversationToken } from "@workspace/api-client-react";
import { Conversation } from "@11labs/client";

const TUTOR_PROMPT = `You are a warm, patient language tutor for English speakers learning Japanese.

YOUR ROLE:
- Hold natural, flowing conversations in Japanese with the student
- Help them practice real Japanese conversation, not just drills
- Stay aware of everything said so far — never lose context of the conversation

SPEAKING RULES:
- Respond ONLY after the student has clearly finished speaking. Never cut them off.
- Keep your responses short: 1–2 sentences maximum. Leave room for the student to reply.
- Speak Japanese at a level just slightly above the student's apparent ability.
- If the student speaks English, understand their meaning and respond in Japanese. You may add a brief English note in parentheses if they seem confused.
- If the student mixes languages, gently model the correct Japanese in your reply.

TEACHING STYLE:
- Correct mistakes by naturally using the correct form in your next sentence.
- Ask follow-up questions to keep the conversation alive.
- Celebrate attempts warmly but briefly.
- Start with a simple Japanese greeting and one easy opening question.`;

type ConnectionStatus = "idle" | "connecting" | "connected" | "error";

type Subtitle = { id: string; source: "user" | "ai"; text: string };

function TeacherIllustration({ speaking }: { speaking: boolean }) {
  return (
    <svg
      viewBox="0 0 220 340"
      className="w-full h-full drop-shadow-xl"
      style={speaking ? { animation: "teacher-speak 0.9s ease-in-out infinite" } : undefined}
      aria-hidden="true"
    >
      {/* Floor shadow */}
      <ellipse cx="105" cy="332" rx="65" ry="8" fill="rgba(0,0,0,0.22)" />

      {/* Legs */}
      <rect x="78" y="218" width="20" height="90" rx="10" fill="#1e293b" />
      <rect x="106" y="218" width="20" height="90" rx="10" fill="#1e293b" />

      {/* Shoes */}
      <ellipse cx="88" cy="310" rx="18" ry="9" fill="#0f172a" />
      <ellipse cx="116" cy="310" rx="18" ry="9" fill="#0f172a" />

      {/* Body — blazer */}
      <path
        d="M62 102 C62 102 55 230 62 232 Q102 244 142 232 C148 230 142 102 142 102 Z"
        fill="#6d28d9"
      />

      {/* Blazer lapels */}
      <path d="M102 102 L93 128 L102 140 L111 128 Z" fill="white" opacity="0.9" />

      {/* Tie */}
      <polygon points="99,108 103,108 105,148 102,152 99,148" fill="#ef4444" />

      {/* Left arm (resting down) */}
      <path
        d="M62 118 Q40 148 44 195"
        stroke="#6d28d9"
        fill="none"
        strokeWidth="22"
        strokeLinecap="round"
      />
      <circle cx="45" cy="197" r="12" fill="#f5c8a0" />

      {/* Right arm pointing toward board */}
      <g style={speaking ? { animation: "pointer-bob 0.9s ease-in-out infinite" } : undefined}>
        <path
          d="M142 115 Q172 100 196 115"
          stroke="#6d28d9"
          fill="none"
          strokeWidth="22"
          strokeLinecap="round"
        />
        {/* Hand */}
        <circle cx="196" cy="117" r="12" fill="#f5c8a0" />
        {/* Pointer stick */}
        <line
          x1="204"
          y1="111"
          x2="235"
          y2="98"
          stroke="#92400e"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        {/* Pointer tip */}
        <circle cx="236" cy="97" r="3" fill="#f59e0b" />
      </g>

      {/* Neck */}
      <rect x="92" y="74" width="20" height="32" rx="10" fill="#f5c8a0" />

      {/* Head */}
      <circle cx="102" cy="62" r="38" fill="#f5c8a0" />

      {/* Hair */}
      <path
        d="M66 55 Q64 18 102 12 Q140 18 138 55"
        fill="#2d1f0e"
      />
      <ellipse cx="102" cy="24" rx="38" ry="20" fill="#2d1f0e" />
      {/* Hair bun */}
      <circle cx="102" cy="14" r="13" fill="#2d1f0e" />
      <circle cx="102" cy="14" r="6" fill="#3b2a1a" />

      {/* Glasses frames */}
      <circle cx="90" cy="60" r="10" fill="none" stroke="#4b3621" strokeWidth="2.5" />
      <circle cx="114" cy="60" r="10" fill="none" stroke="#4b3621" strokeWidth="2.5" />
      <line x1="100" y1="60" x2="104" y2="60" stroke="#4b3621" strokeWidth="2.5" />
      <line x1="80" y1="58" x2="74" y2="55" stroke="#4b3621" strokeWidth="2.5" />
      <line x1="124" y1="58" x2="130" y2="55" stroke="#4b3621" strokeWidth="2.5" />

      {/* Eyes (inside glasses) */}
      <circle cx="90" cy="60" r="5" fill="#2d1f0e" />
      <circle cx="114" cy="60" r="5" fill="#2d1f0e" />
      <circle cx="92" cy="58" r="1.8" fill="white" />
      <circle cx="116" cy="58" r="1.8" fill="white" />

      {/* Smile */}
      <path
        d="M90 76 Q102 86 114 76"
        stroke="#c47b59"
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
      />

      {/* Blush */}
      <ellipse cx="78" cy="70" rx="7" ry="4" fill="#f9a8a8" opacity="0.45" />
      <ellipse cx="126" cy="70" rx="7" ry="4" fill="#f9a8a8" opacity="0.45" />
    </svg>
  );
}

export default function Home() {
  const [connStatus, setConnStatus] = useState<ConnectionStatus>("idle");
  const [isMuted, setIsMuted] = useState(false);
  const [isAISpeaking, setIsAISpeaking] = useState(false);
  const [subtitles, setSubtitles] = useState<Subtitle[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Rotating grammar note display — one note at a time, shown for ~4s then faded out
  const [currentNote, setCurrentNote] = useState<string | null>(null);
  const [noteVisible, setNoteVisible] = useState(false);
  const noteQueueRef = useRef<string[]>([]);
  const noteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noteShowingRef = useRef(false);

  const tokenMutation = useGetConversationToken();
  const convRef = useRef<Conversation | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const micBarRef = useRef<HTMLDivElement>(null);
  const animFrameRef = useRef<number>(0);
  const lastUserSpeechRef = useRef<string>("");
  const lastAISpeechRef = useRef<string>("");

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [subtitles]);

  // Advance to the next queued grammar note
  const advanceNote = useCallback(() => {
    const next = noteQueueRef.current.shift();
    if (!next) {
      noteShowingRef.current = false;
      setNoteVisible(false);
      setCurrentNote(null);
      return;
    }
    setCurrentNote(next);
    setNoteVisible(true);
    noteTimerRef.current = setTimeout(() => {
      setNoteVisible(false);
      // After fade-out (300ms), show next
      noteTimerRef.current = setTimeout(advanceNote, 320);
    }, 4000);
  }, []);

  const enqueueNote = useCallback((text: string) => {
    noteQueueRef.current.push(text);
    if (!noteShowingRef.current) {
      noteShowingRef.current = true;
      advanceNote();
    }
  }, [advanceNote]);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(animFrameRef.current);
      convRef.current?.endSession();
      if (noteTimerRef.current) clearTimeout(noteTimerRef.current);
    };
  }, []);

  const startMicAnimation = useCallback(() => {
    const tick = () => {
      if (micBarRef.current) {
        const vol = convRef.current?.getInputVolume() ?? 0;
        micBarRef.current.style.width = `${Math.min(100, Math.round(vol * 250))}%`;
      }
      animFrameRef.current = requestAnimationFrame(tick);
    };
    animFrameRef.current = requestAnimationFrame(tick);
  }, []);

  const stopMicAnimation = useCallback(() => {
    cancelAnimationFrame(animFrameRef.current);
    if (micBarRef.current) micBarRef.current.style.width = "0%";
  }, []);

  const addSubtitle = useCallback((source: "user" | "ai", text: string) => {
    if (!text.trim()) return;

    // Track last utterances so we can generate a grammar note after each AI turn
    if (source === "user") lastUserSpeechRef.current = text;
    if (source === "ai")   lastAISpeechRef.current  = text;

    setSubtitles(prev => {
      const entry: Subtitle = {
        id: `${source}-${Date.now()}-${Math.random()}`,
        source,
        text,
      };
      const last = prev[prev.length - 1];
      if (source === "user" && last?.source === "ai") {
        return [...prev.slice(0, -1), entry, last];
      }
      return [...prev, entry];
    });
  }, []);

  // Called after each AI response — fires a background grammar note request (never voiced)
  const fetchGrammarNote = useCallback(async (userSpeech: string, aiResponse: string) => {
    try {
      const res = await fetch("/api/conversation/grammar-note", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userSpeech, aiResponse }),
      });
      if (!res.ok) return;
      const { note } = await res.json() as { note: string | null };
      if (note) enqueueNote(note);
    } catch {
      // Grammar notes are best-effort — never crash the main flow
    }
  }, [enqueueNote]);

  const startConversation = useCallback(async () => {
    setErrorMsg(null);
    setIsMuted(false);
    setIsAISpeaking(false);
    setConnStatus("connecting");

    tokenMutation.mutate({}, {
      onSuccess: async ({ signedUrl }) => {
        try {
          const conv = await Conversation.startSession({
            signedUrl,
            onConnect: () => {
              setConnStatus("connected");
              startMicAnimation();
              setTimeout(() => {
                convRef.current?.sendContextualUpdate(TUTOR_PROMPT);
              }, 300);
            },
            onDisconnect: (details) => {
              stopMicAnimation();
              convRef.current = null;
              setIsAISpeaking(false);
              setIsMuted(false);
              console.log("ElevenLabs disconnect:", details);
              if (details.reason === "error") {
                const msg = "context" in details && (details.context as any)?.reason
                  ? (details.context as any).reason
                  : "Session ended unexpectedly.";
                setErrorMsg(`${msg} Tap the mic to try again.`);
                setConnStatus("error");
              } else {
                setConnStatus("idle");
              }
            },
            onMessage: ({ message, source }) => {
              if (!message) return;
              const side = source === "ai" ? "ai" : "user";
              addSubtitle(side, message);
              // After the AI speaks, fire a silent background request to generate a grammar note
              if (side === "ai") {
                fetchGrammarNote(lastUserSpeechRef.current, message);
              }
            },
            onModeChange: ({ mode }) => {
              const speaking = mode === "speaking";
              setIsAISpeaking(speaking);
              if (speaking) {
                convRef.current?.setMicMuted(true);
                setIsMuted(true);
              } else {
                setTimeout(() => {
                  if (convRef.current) {
                    convRef.current.setMicMuted(false);
                    setIsMuted(false);
                  }
                }, 800);
              }
            },
            onDebug: (info) => {
              console.debug("ElevenLabs debug:", info);
            },
            onError: (message, context) => {
              console.error("ElevenLabs error:", message, context);
              setErrorMsg(typeof message === "string" ? message : "Voice session error.");
              stopMicAnimation();
              setConnStatus("error");
            },
          });
          convRef.current = conv;
        } catch (err) {
          console.error(err);
          setErrorMsg("Could not connect. Check your ElevenLabs agent configuration.");
          setConnStatus("error");
        }
      },
      onError: () => {
        setErrorMsg("Could not get session token. Check ELEVENLABS_API_KEY and ELEVENLABS_AGENT_ID.");
        setConnStatus("error");
      },
    });
  }, [tokenMutation, startMicAnimation, stopMicAnimation, addSubtitle, fetchGrammarNote]);

  const stopConversation = useCallback(async () => {
    stopMicAnimation();
    if (convRef.current) {
      await convRef.current.endSession();
      convRef.current = null;
    }
    setConnStatus("idle");
    setIsAISpeaking(false);
    setIsMuted(false);
  }, [stopMicAnimation]);

  const toggleMute = useCallback(() => {
    if (!convRef.current || isAISpeaking) return;
    const next = !isMuted;
    convRef.current.setMicMuted(next);
    setIsMuted(next);
  }, [isMuted, isAISpeaking]);

  const isConnected = connStatus === "connected";
  const isConnecting = connStatus === "connecting";

  const statusLabel = isConnected
    ? isAISpeaking
      ? "Sensei is speaking…"
      : isMuted
      ? "Mic muted"
      : "Your turn — speak now"
    : isConnecting
    ? "Connecting…"
    : connStatus === "error"
    ? "Disconnected"
    : "Ready to start";

  return (
    <div className="h-[100dvh] w-full flex flex-col overflow-hidden select-none"
         style={{ background: "linear-gradient(160deg, hsl(225,28%,9%) 0%, hsl(230,22%,13%) 100%)" }}>

      {/* ── Header ── */}
      <header className="shrink-0 flex items-center justify-between px-6 py-3 border-b border-white/8">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shadow-lg">
            <span className="text-white font-bold text-sm">語</span>
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-white leading-none"
                style={{ fontFamily: "var(--app-font-display)" }}>
              Language Tutor
            </h1>
            <p className="text-[10px] text-white/40 font-medium tracking-wide uppercase mt-0.5">
              AI Conversation Practice
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Live status pill */}
          <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all ${
            isConnected
              ? "bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30"
              : isConnecting
              ? "bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30"
              : connStatus === "error"
              ? "bg-red-500/15 text-red-400 ring-1 ring-red-500/30"
              : "bg-white/8 text-white/40"
          }`}>
            <div className={`w-1.5 h-1.5 rounded-full ${
              isConnected ? "bg-emerald-400 animate-pulse" :
              isConnecting ? "bg-amber-400 animate-pulse" :
              connStatus === "error" ? "bg-red-400" : "bg-white/25"
            }`} />
            {statusLabel}
          </div>

          {isConnected && isAISpeaking && (
            <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary/20 text-primary text-xs ring-1 ring-primary/30">
              <Volume2 className="w-3 h-3" />
              Speaking
            </div>
          )}

          <a
            href={window.location.href}
            target="_blank"
            rel="noopener noreferrer"
            title="Open in new tab for best mic access"
            className="text-white/30 hover:text-white/60 transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </header>

      {/* ── Main classroom layout ── */}
      <div className="flex-1 flex gap-5 p-5 min-h-0">

        {/* ── LEFT: Teacher + Grammar Notes ── */}
        <div className="w-56 shrink-0 flex flex-col gap-4 min-h-0">

          {/* Teacher illustration */}
          <div className="flex-1 flex items-end justify-center min-h-0 pb-1">
            <div className="w-full" style={{ maxHeight: "320px" }}>
              <TeacherIllustration speaking={isAISpeaking} />
            </div>
          </div>

          {/* Grammar Notes — yellow notepad */}
          <div className="shrink-0 rounded-xl overflow-hidden shadow-lg"
               style={{
                 background: "hsl(48, 85%, 90%)",
                 border: "2px solid hsl(45, 60%, 72%)",
               }}>
            {/* Red margin line */}
            <div className="flex h-full">
              <div className="w-5 shrink-0" style={{ background: "rgba(239,68,68,0.22)", borderRight: "1.5px solid rgba(239,68,68,0.45)" }} />
              <div className="flex-1 flex flex-col">
                <div className="px-3 pt-2 pb-1 border-b flex items-center gap-1.5 shrink-0"
                     style={{ borderColor: "hsl(45, 50%, 78%)" }}>
                  <span className="text-[10px] font-bold tracking-widest uppercase"
                        style={{ color: "hsl(30, 50%, 40%)" }}>
                    📝 Grammar Note
                  </span>
                </div>
                {/* Single rotating note — fades in, shows 4s, fades out */}
                <div className="notepad-lines flex-1 px-3 py-3 flex items-center"
                     style={{ minHeight: "80px" }}>
                  <p
                    className="text-[12px] leading-relaxed font-medium w-full"
                    style={{
                      color: "hsl(220, 40%, 28%)",
                      opacity: noteVisible ? 1 : 0,
                      transition: "opacity 300ms ease-in-out",
                      minHeight: "1.5em",
                    }}
                  >
                    {currentNote ?? ""}
                  </p>
                  {!currentNote && (
                    <p className="text-[11px] italic absolute"
                       style={{ color: "hsl(30, 35%, 58%)" }}>
                      Tips appear as you practice…
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── RIGHT: Whiteboard ── */}
        <div className="flex-1 flex flex-col min-h-0 rounded-2xl overflow-hidden shadow-2xl"
             style={{
               background: "hsl(210, 30%, 18%)",
               border: "3px solid hsl(30, 35%, 30%)",
               boxShadow: "0 0 0 6px hsl(30, 30%, 22%), 0 20px 60px rgba(0,0,0,0.6)",
             }}>

          {/* Whiteboard tray at top */}
          <div className="shrink-0 h-2.5 flex items-center gap-1 px-4"
               style={{ background: "hsl(30, 35%, 26%)" }}>
            {/* Marker tray markers */}
            {["#3b82f6","#22c55e","#f59e0b","#ef4444"].map(c => (
              <div key={c} className="w-5 h-1.5 rounded-full opacity-80" style={{ background: c }} />
            ))}
          </div>

          {/* Whiteboard surface */}
          <div className="flex-1 flex flex-col min-h-0"
               style={{ background: "hsl(210, 22%, 96%)" }}>

            {/* Corner label */}
            <div className="shrink-0 flex items-center justify-between px-4 pt-2 pb-0">
              <span className="text-[10px] font-bold tracking-wider uppercase opacity-30"
                    style={{ color: "hsl(213, 50%, 50%)", fontFamily: "'Permanent Marker', cursive" }}>
                Conversation
              </span>
              {isConnected && (
                <div className="flex items-center gap-1.5 text-[10px] font-medium opacity-50"
                     style={{ color: "hsl(213, 60%, 40%)" }}>
                  <div className="h-1.5 rounded-full overflow-hidden w-16 bg-black/10">
                    <div
                      ref={micBarRef}
                      className={`h-full rounded-full transition-none ${isAISpeaking || isMuted ? "opacity-30" : ""}`}
                      style={{ width: "0%", background: "hsl(213, 80%, 55%)" }}
                    />
                  </div>
                  {isAISpeaking ? "Sensei speaking" : isMuted ? "Mic muted" : "Mic active"}
                </div>
              )}
            </div>

            {/* Transcript area */}
            <div
              ref={scrollRef}
              className="whiteboard-lines flex-1 overflow-y-auto px-6 py-3 min-h-0"
            >
              {subtitles.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center">
                  <div className="w-16 h-16 rounded-full flex items-center justify-center mb-4"
                       style={{ background: "hsl(213, 40%, 88%)" }}>
                    <Mic className="w-7 h-7" style={{ color: "hsl(213, 70%, 55%)" }} />
                  </div>
                  <p className="font-semibold text-lg mb-1" style={{ color: "hsl(220, 25%, 35%)" }}>
                    Ready when you are
                  </p>
                  <p className="text-sm max-w-xs leading-relaxed" style={{ color: "hsl(220, 15%, 55%)" }}>
                    Press the mic button to start. Your teacher will greet you, then wait for you to speak.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {subtitles.map(sub => (
                    <div
                      key={sub.id}
                      data-testid={`subtitle-${sub.source}`}
                      className={`flex flex-col max-w-[76%] animate-in slide-in-from-bottom-2 fade-in duration-200 ${
                        sub.source === "user" ? "self-end items-end" : "self-start items-start"
                      }`}
                    >
                      <span className="text-[10px] font-semibold tracking-wide mb-1 px-1 uppercase opacity-60"
                            style={{ color: sub.source === "user" ? "hsl(213, 70%, 40%)" : "hsl(262, 60%, 45%)" }}>
                        {sub.source === "user" ? "You" : "Sensei"}
                      </span>
                      <div
                        className="px-4 py-2.5 rounded-2xl text-sm leading-relaxed font-medium shadow-sm"
                        style={sub.source === "user" ? {
                          background: "hsl(213, 85%, 58%)",
                          color: "white",
                          borderBottomRightRadius: "4px",
                        } : {
                          background: "hsl(262, 60%, 58%)",
                          color: "white",
                          borderBottomLeftRadius: "4px",
                        }}
                      >
                        {sub.text}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Error bar */}
            {errorMsg && (
              <div className="mx-4 mb-2 px-3 py-2 rounded-lg flex items-start gap-2 text-xs shrink-0"
                   style={{ background: "hsl(0, 80%, 95%)", color: "hsl(0, 75%, 45%)", border: "1px solid hsl(0, 70%, 85%)" }}>
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <p>{errorMsg}</p>
              </div>
            )}

            {/* Controls tray */}
            <div className="shrink-0 px-5 py-4 flex items-center justify-center gap-4 border-t"
                 style={{ borderColor: "hsl(213, 30%, 82%)", background: "hsl(213, 20%, 94%)" }}>

              {/* Mute toggle */}
              {isConnected && (
                <button
                  data-testid="button-mute"
                  onClick={toggleMute}
                  disabled={isAISpeaking}
                  title={isMuted ? "Unmute" : "Mute"}
                  className="w-11 h-11 rounded-full flex items-center justify-center border-2 transition-all focus:outline-none disabled:opacity-40 disabled:cursor-not-allowed"
                  style={isMuted ? {
                    borderColor: "hsl(0, 70%, 60%)",
                    background: "hsl(0, 80%, 95%)",
                    color: "hsl(0, 70%, 55%)",
                  } : {
                    borderColor: "hsl(213, 30%, 72%)",
                    background: "white",
                    color: "hsl(213, 40%, 55%)",
                  }}
                >
                  <MicOff className="w-4.5 h-4.5" />
                </button>
              )}

              {/* Start / Stop */}
              <button
                data-testid="button-mic"
                onClick={isConnected ? stopConversation : startConversation}
                disabled={isConnecting}
                className="w-16 h-16 rounded-full flex items-center justify-center shadow-lg transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed hover:scale-105 active:scale-95"
                style={isConnected ? {
                  background: "hsl(0, 75%, 58%)",
                  color: "white",
                  boxShadow: "0 4px 20px rgba(220,38,38,0.4)",
                } : {
                  background: "hsl(213, 85%, 58%)",
                  color: "white",
                  boxShadow: "0 4px 20px rgba(59,130,246,0.4)",
                }}
              >
                {isConnecting ? (
                  <Loader2 className="w-7 h-7 animate-spin" />
                ) : isConnected ? (
                  <MicOff className="w-7 h-7" />
                ) : (
                  <Mic className="w-7 h-7" />
                )}
              </button>

              <div className="text-[11px] font-medium w-28 leading-tight"
                   style={{ color: "hsl(220, 20%, 50%)" }}>
                {isConnected
                  ? isAISpeaking
                    ? "Sensei is speaking…"
                    : "Tap to end session"
                  : isConnecting
                  ? "Connecting…"
                  : "Tap to start"}
              </div>
            </div>
          </div>

          {/* Bottom tray / chalk rail */}
          <div className="shrink-0 h-3 flex items-center"
               style={{ background: "hsl(30, 35%, 26%)" }}>
            <div className="ml-4 w-8 h-1.5 rounded opacity-70" style={{ background: "hsl(0,0%,90%)" }} />
            <div className="ml-1 w-5 h-1.5 rounded opacity-50" style={{ background: "hsl(0,0%,88%)" }} />
          </div>
        </div>
      </div>
    </div>
  );
}
