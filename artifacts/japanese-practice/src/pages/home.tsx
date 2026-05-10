import { useState, useEffect, useRef, useCallback } from "react";
import { Mic, MicOff, Loader2, Volume2, AlertCircle, ExternalLink, BookOpen } from "lucide-react";
import { useGetConversationToken } from "@workspace/api-client-react";
import { Conversation } from "@11labs/client";

const LANGUAGES = [
  { code: "ja", name: "Japanese",  flag: "🇯🇵", teacher: "Sensei",     aiInitial: "先", userInitial: "あ" },
  { code: "zh", name: "Chinese",   flag: "🇨🇳", teacher: "Lǎoshī",    aiInitial: "老", userInitial: "我" },
  { code: "hi", name: "Hindi",     flag: "🇮🇳", teacher: "Guruji",    aiInitial: "गु", userInitial: "मैं" },
  { code: "fr", name: "French",    flag: "🇫🇷", teacher: "Professeur", aiInitial: "Fr", userInitial: "Je" },
  { code: "ko", name: "Korean",    flag: "🇰🇷", teacher: "Seonsaeng", aiInitial: "선", userInitial: "나" },
  { code: "ru", name: "Russian",   flag: "🇷🇺", teacher: "Uchitel",   aiInitial: "Уч", userInitial: "Я"  },
] as const;

type LangCode = typeof LANGUAGES[number]["code"];

function getTutorPrompt(langName: string): string {
  return `You are a warm, patient language tutor for English speakers learning ${langName}.

YOUR ROLE:
- Hold natural, flowing conversations in ${langName} with the student
- Help them practice real ${langName} conversation, not just drills
- Stay aware of everything said so far — never lose context of the conversation

SPEAKING RULES:
- Respond ONLY after the student has clearly finished speaking. Never cut them off.
- Keep your responses short: 1–2 sentences maximum. Leave room for the student to reply.
- Speak ${langName} at a level just slightly above the student's apparent ability.
- If the student speaks English, understand their meaning and respond in ${langName}. You may add a brief English note in parentheses if they seem confused.
- If the student mixes languages, gently model the correct ${langName} in your reply.

TEACHING STYLE:
- Correct mistakes by naturally using the correct form in your next sentence.
- Ask follow-up questions to keep the conversation alive.
- Celebrate attempts warmly but briefly.
- Start with a simple ${langName} greeting and one easy opening question.`;
}

type ConnectionStatus = "idle" | "connecting" | "connected" | "error";
type Subtitle = { id: string; source: "user" | "ai"; text: string };

function TeacherAvatar({ speaking }: { speaking: boolean }) {
  return (
    <svg
      viewBox="0 0 80 88"
      className="w-full h-full drop-shadow-md"
      style={speaking ? { animation: "teacher-speak 0.9s ease-in-out infinite" } : undefined}
      aria-hidden="true"
    >
      <ellipse cx="40" cy="80" rx="22" ry="11" fill="#5b21b6" />
      <path d="M28 72 L40 63 L52 72" fill="white" opacity="0.92" />
      <polygon points="38,63 42,63 43,74 40,77 37,74" fill="#f87171" />
      <rect x="34" y="53" width="12" height="12" rx="6" fill="#fcd9b5" />
      <circle cx="40" cy="37" r="27" fill="#fcd9b5" />
      <ellipse cx="40" cy="15" rx="27" ry="13" fill="#1c1008" />
      <ellipse cx="40" cy="24" rx="28" ry="10" fill="#1c1008" />
      <ellipse cx="14" cy="35" rx="5" ry="9" fill="#1c1008" />
      <ellipse cx="66" cy="35" rx="5" ry="9" fill="#1c1008" />
      <circle cx="40" cy="7" r="9" fill="#1c1008" />
      <circle cx="40" cy="7" r="4" fill="#2d1f0e" />
      <circle cx="31" cy="38" r="7.5" fill="none" stroke="#6b4226" strokeWidth="2" />
      <circle cx="49" cy="38" r="7.5" fill="none" stroke="#6b4226" strokeWidth="2" />
      <line x1="38.5" y1="38" x2="41.5" y2="38" stroke="#6b4226" strokeWidth="1.8" />
      <line x1="23.5" y1="35.5" x2="18" y2="33" stroke="#6b4226" strokeWidth="1.8" />
      <line x1="56.5" y1="35.5" x2="62" y2="33" stroke="#6b4226" strokeWidth="1.8" />
      <circle cx="31" cy="38" r="4.5" fill="#1c1008" />
      <circle cx="49" cy="38" r="4.5" fill="#1c1008" />
      <circle cx="32.8" cy="36.2" r="1.6" fill="white" />
      <circle cx="50.8" cy="36.2" r="1.6" fill="white" />
      <path d="M32 48 Q40 55 48 48" stroke="#c47b59" fill="none" strokeWidth="2.2" strokeLinecap="round" />
      <ellipse cx="19" cy="44" rx="6" ry="4" fill="#fda4af" opacity="0.55" />
      <ellipse cx="61" cy="44" rx="6" ry="4" fill="#fda4af" opacity="0.55" />
    </svg>
  );
}

export default function Home() {
  const [selectedLang, setSelectedLang] = useState<LangCode>("ja");
  const [connStatus, setConnStatus] = useState<ConnectionStatus>("idle");
  const [isMuted, setIsMuted] = useState(false);
  const [isAISpeaking, setIsAISpeaking] = useState(false);
  const [subtitles, setSubtitles] = useState<Subtitle[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  const lang = LANGUAGES.find(l => l.code === selectedLang) ?? LANGUAGES[0];

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [subtitles]);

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
    if (source === "user") lastUserSpeechRef.current = text;
    if (source === "ai")   lastAISpeechRef.current  = text;
    setSubtitles(prev => {
      const entry: Subtitle = { id: `${source}-${Date.now()}-${Math.random()}`, source, text };

      if (source === "user") {
        // ElevenLabs often delivers AI transcript(s) before the user transcript.
        // Walk back from the tail to find where the consecutive AI run starts,
        // then insert the user message before ALL of them so order stays me→ai.
        let insertAt = prev.length;
        while (insertAt > 0 && prev[insertAt - 1].source === "ai") {
          insertAt--;
        }
        if (insertAt < prev.length) {
          return [...prev.slice(0, insertAt), entry, ...prev.slice(insertAt)];
        }
      }

      return [...prev, entry];
    });
  }, []);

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
      // best-effort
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
                convRef.current?.sendContextualUpdate(getTutorPrompt(lang.name));
              }, 300);
            },
            onDisconnect: (details) => {
              stopMicAnimation();
              convRef.current = null;
              setIsAISpeaking(false);
              setIsMuted(false);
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
            onDebug: (info) => { console.debug("ElevenLabs debug:", info); },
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
  }, [tokenMutation, startMicAnimation, stopMicAnimation, addSubtitle, fetchGrammarNote, lang]);

  const stopConversation = useCallback(async () => {
    stopMicAnimation();
    if (convRef.current) {
      await convRef.current.endSession();
      convRef.current = null;
    }
    setConnStatus("idle");
    setIsAISpeaking(false);
    setIsMuted(false);
    setSubtitles([]);
  }, [stopMicAnimation]);

  const toggleMute = useCallback(() => {
    if (!convRef.current || isAISpeaking) return;
    const next = !isMuted;
    convRef.current.setMicMuted(next);
    setIsMuted(next);
  }, [isMuted, isAISpeaking]);

  const isConnected = connStatus === "connected";
  const isConnecting = connStatus === "connecting";

  return (
    <div
      className="h-[100dvh] w-full flex flex-col overflow-hidden select-none"
      style={{ background: "linear-gradient(145deg, hsl(240,18%,8%) 0%, hsl(250,22%,11%) 60%, hsl(260,18%,10%) 100%)" }}
    >
      {/* ── Header ── */}
      <header className="shrink-0 flex items-center justify-between px-5 py-3 border-b gap-4"
              style={{ borderColor: "rgba(255,255,255,0.07)" }}>

        {/* Logo */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shadow-lg"
            style={{ background: "linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)" }}
          >
            <span className="text-white font-bold text-xs tracking-tight">LL</span>
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-white leading-none">
              LetsLang<span style={{ color: "#818cf8" }}>Out</span>
            </h1>
            <p className="text-[9px] text-white/35 font-medium tracking-widest uppercase mt-0.5">
              AI Language Practice
            </p>
          </div>
        </div>

        {/* Language selector — disabled during active session */}
        <div className="flex items-center gap-1 flex-1 justify-center">
          {LANGUAGES.map(l => (
            <button
              key={l.code}
              onClick={() => !isConnected && !isConnecting && setSelectedLang(l.code)}
              disabled={isConnected || isConnecting}
              title={l.name}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all duration-150 disabled:cursor-not-allowed"
              style={selectedLang === l.code ? {
                background: "rgba(99,102,241,0.25)",
                color: "#c7d2fe",
                border: "1px solid rgba(99,102,241,0.45)",
              } : {
                background: "transparent",
                color: isConnected || isConnecting ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.45)",
                border: "1px solid transparent",
              }}
            >
              <span className="text-base leading-none">{l.flag}</span>
              <span className="hidden sm:inline">{l.name}</span>
            </button>
          ))}
        </div>

        {/* Right: status + external link */}
        <div className="flex items-center gap-2 shrink-0">
          <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all ${
            isConnected
              ? "bg-emerald-500/12 text-emerald-400 ring-1 ring-emerald-500/25"
              : isConnecting
              ? "bg-amber-500/12 text-amber-400 ring-1 ring-amber-500/25"
              : connStatus === "error"
              ? "bg-red-500/12 text-red-400 ring-1 ring-red-500/25"
              : "bg-white/6 text-white/35 ring-1 ring-white/10"
          }`}>
            <div className={`w-1.5 h-1.5 rounded-full ${
              isConnected ? "bg-emerald-400 animate-pulse" :
              isConnecting ? "bg-amber-400 animate-pulse" :
              connStatus === "error" ? "bg-red-400" : "bg-white/20"
            }`} />
            {isConnected
              ? isAISpeaking ? "Speaking…" : isMuted ? "Muted" : "Your turn"
              : isConnecting ? "Connecting…"
              : connStatus === "error" ? "Error"
              : "Ready"}
          </div>

          {isConnected && isAISpeaking && (
            <div className="flex items-center gap-1 px-2 py-1 rounded-full text-xs ring-1"
                 style={{ background: "rgba(99,102,241,0.15)", color: "#a5b4fc", borderColor: "rgba(99,102,241,0.3)" }}>
              <Volume2 className="w-3 h-3" />
            </div>
          )}

          <a
            href={window.location.href}
            target="_blank"
            rel="noopener noreferrer"
            title="Open in new tab for best mic access"
            className="text-white/25 hover:text-white/55 transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </header>

      {/* ── Main ── */}
      <div className="flex-1 flex flex-col items-center justify-center min-h-0 px-4 py-4 gap-3">

        {/* Conversation card */}
        <div
          className="w-full flex flex-col min-h-0 rounded-2xl overflow-hidden"
          style={{
            maxWidth: "680px",
            flex: "1 1 0",
            background: "rgba(255,255,255,0.04)",
            border: "1px solid rgba(255,255,255,0.09)",
            boxShadow: "0 20px 60px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.06)",
          }}
        >
          {/* Card header */}
          <div
            className="shrink-0 flex items-center justify-between px-4 py-3 border-b"
            style={{ borderColor: "rgba(255,255,255,0.07)" }}
          >
            <div className="flex items-center gap-3">
              <div
                className="shrink-0 rounded-full overflow-hidden"
                style={{
                  width: "44px",
                  height: "44px",
                  background: "linear-gradient(135deg, rgba(99,102,241,0.3) 0%, rgba(139,92,246,0.3) 100%)",
                  border: isAISpeaking
                    ? "2px solid rgba(99,102,241,0.8)"
                    : "2px solid rgba(255,255,255,0.1)",
                  boxShadow: isAISpeaking ? "0 0 12px rgba(99,102,241,0.5)" : "none",
                  transition: "border-color 0.3s, box-shadow 0.3s",
                }}
              >
                <TeacherAvatar speaking={isAISpeaking} />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-semibold text-white/90 leading-none">{lang.teacher}</p>
                  <span className="text-base leading-none">{lang.flag}</span>
                </div>
                <p className="text-[10px] mt-0.5 font-medium"
                   style={{ color: isAISpeaking ? "#a5b4fc" : "rgba(255,255,255,0.35)" }}>
                  {isAISpeaking ? "Speaking…" : isConnected ? "Listening" : `${lang.name} Tutor`}
                </p>
              </div>
            </div>

            {isConnected && (
              <div className="flex items-center gap-2">
                <div className="h-1.5 rounded-full overflow-hidden w-20"
                     style={{ background: "rgba(255,255,255,0.08)" }}>
                  <div
                    ref={micBarRef}
                    className={`h-full rounded-full transition-none ${isAISpeaking || isMuted ? "opacity-20" : ""}`}
                    style={{ width: "0%", background: "linear-gradient(90deg, #6366f1, #a78bfa)" }}
                  />
                </div>
                <span className="text-[10px] font-medium" style={{ color: "rgba(255,255,255,0.3)" }}>
                  {isAISpeaking ? "AI" : isMuted ? "Muted" : "Mic"}
                </span>
              </div>
            )}
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 min-h-0 space-y-3">
            {subtitles.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-8">
                <div
                  className="text-4xl mb-4"
                  style={{ filter: "drop-shadow(0 4px 12px rgba(99,102,241,0.4))" }}
                >
                  {lang.flag}
                </div>
                <p className="font-semibold text-base text-white/80 mb-1.5">
                  Practice {lang.name} with AI
                </p>
                <p className="text-sm leading-relaxed max-w-xs" style={{ color: "rgba(255,255,255,0.38)" }}>
                  Tap the mic below to begin. {lang.teacher} will greet you, then it's your turn.
                </p>
              </div>
            ) : (
              subtitles.map(sub => (
                <div
                  key={sub.id}
                  className={`flex gap-2.5 animate-in slide-in-from-bottom-2 fade-in duration-200 ${
                    sub.source === "user" ? "flex-row-reverse" : "flex-row"
                  }`}
                >
                  <div
                    className="shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold mt-0.5"
                    style={sub.source === "ai" ? {
                      background: "linear-gradient(135deg, #6366f1, #8b5cf6)",
                      color: "white",
                    } : {
                      background: "rgba(255,255,255,0.1)",
                      color: "rgba(255,255,255,0.6)",
                      border: "1px solid rgba(255,255,255,0.15)",
                    }}
                  >
                    {sub.source === "ai" ? lang.aiInitial : lang.userInitial}
                  </div>
                  <div className={`flex flex-col gap-0.5 max-w-[75%] ${sub.source === "user" ? "items-end" : "items-start"}`}>
                    <span className="text-[9px] font-semibold tracking-widest uppercase px-0.5"
                          style={{ color: sub.source === "ai" ? "#a5b4fc" : "rgba(255,255,255,0.35)" }}>
                      {sub.source === "ai" ? lang.teacher : "You"}
                    </span>
                    <div
                      className="px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed font-medium"
                      style={sub.source === "ai" ? {
                        background: "rgba(99,102,241,0.22)",
                        color: "rgba(255,255,255,0.92)",
                        border: "1px solid rgba(99,102,241,0.3)",
                        borderBottomLeftRadius: "6px",
                      } : {
                        background: "rgba(255,255,255,0.1)",
                        color: "rgba(255,255,255,0.88)",
                        border: "1px solid rgba(255,255,255,0.12)",
                        borderBottomRightRadius: "6px",
                      }}
                    >
                      {sub.text}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Error bar */}
          {errorMsg && (
            <div
              className="mx-4 mb-2 px-3 py-2 rounded-xl flex items-start gap-2 text-xs shrink-0"
              style={{ background: "rgba(239,68,68,0.12)", color: "#fca5a5", border: "1px solid rgba(239,68,68,0.25)" }}
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <p>{errorMsg}</p>
            </div>
          )}

          {/* Controls */}
          <div
            className="shrink-0 flex items-center justify-center gap-4 px-5 py-4 border-t"
            style={{ borderColor: "rgba(255,255,255,0.07)" }}
          >
            {isConnected && (
              <button
                data-testid="button-mute"
                onClick={toggleMute}
                disabled={isAISpeaking}
                title={isMuted ? "Unmute" : "Mute"}
                className="w-10 h-10 rounded-full flex items-center justify-center transition-all focus:outline-none disabled:opacity-30 disabled:cursor-not-allowed hover:scale-105 active:scale-95"
                style={isMuted ? {
                  background: "rgba(239,68,68,0.18)",
                  color: "#fca5a5",
                  border: "1px solid rgba(239,68,68,0.35)",
                } : {
                  background: "rgba(255,255,255,0.07)",
                  color: "rgba(255,255,255,0.5)",
                  border: "1px solid rgba(255,255,255,0.12)",
                }}
              >
                <MicOff className="w-4 h-4" />
              </button>
            )}

            <button
              data-testid="button-mic"
              onClick={isConnected ? stopConversation : startConversation}
              disabled={isConnecting}
              className="w-14 h-14 rounded-full flex items-center justify-center shadow-lg transition-all duration-200 focus:outline-none disabled:opacity-40 disabled:cursor-not-allowed hover:scale-105 active:scale-95"
              style={isConnected ? {
                background: "linear-gradient(135deg, #ef4444, #dc2626)",
                color: "white",
                boxShadow: "0 4px 24px rgba(239,68,68,0.45)",
              } : {
                background: "linear-gradient(135deg, #6366f1, #8b5cf6)",
                color: "white",
                boxShadow: "0 4px 24px rgba(99,102,241,0.45)",
              }}
            >
              {isConnecting ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : isConnected ? (
                <MicOff className="w-6 h-6" />
              ) : (
                <Mic className="w-6 h-6" />
              )}
            </button>

            <span
              className="text-[11px] font-medium w-24 leading-tight"
              style={{ color: "rgba(255,255,255,0.35)" }}
            >
              {isConnected
                ? isAISpeaking ? `${lang.teacher} speaking…` : "Tap to end"
                : isConnecting ? "Connecting…"
                : "Tap to start"}
            </span>
          </div>
        </div>

        {/* Grammar note strip */}
        <div
          className="w-full shrink-0 rounded-xl overflow-hidden"
          style={{
            maxWidth: "680px",
            background: "rgba(255,255,255,0.04)",
            border: "1px solid rgba(255,255,255,0.08)",
          }}
        >
          <div className="flex items-start gap-3 px-4 py-3">
            <div
              className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center mt-0.5"
              style={{ background: "rgba(245,208,100,0.15)", border: "1px solid rgba(245,208,100,0.25)" }}
            >
              <BookOpen className="w-3.5 h-3.5" style={{ color: "#fbbf24" }} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[9px] font-bold tracking-widest uppercase mb-1" style={{ color: "rgba(251,191,36,0.7)" }}>
                Grammar Tip
              </p>
              <p
                className="text-xs leading-relaxed font-medium"
                style={{
                  color: "rgba(255,255,255,0.7)",
                  opacity: noteVisible ? 1 : 0,
                  transition: "opacity 300ms ease-in-out",
                  minHeight: "1rem",
                }}
              >
                {currentNote ?? ""}
              </p>
              {!currentNote && (
                <p className="text-xs italic" style={{ color: "rgba(255,255,255,0.25)" }}>
                  Tips appear as you practice…
                </p>
              )}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
