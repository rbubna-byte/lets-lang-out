import { useState, useEffect, useRef, useCallback } from "react";
import { Mic, MicOff, Loader2, Volume2, AlertCircle, ExternalLink } from "lucide-react";
import { useGetConversationToken } from "@workspace/api-client-react";
import { Conversation } from "@11labs/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const SENSEI_PROMPT = `You are 先生 (Sensei), a warm, patient Japanese conversation tutor for English speakers.

YOUR ROLE:
- Hold natural, flowing conversations in Japanese with the student
- Help them practice real Japanese conversation, not just drills
- Stay aware of everything said so far — never lose context of the conversation

SPEAKING RULES:
- Respond ONLY after the student has clearly finished speaking. Never cut them off.
- Keep your responses short: 1–2 sentences maximum. Leave room for the student to reply.
- Speak Japanese at a level just slightly above the student's apparent ability.
- If the student speaks English, understand their meaning and respond in Japanese. You may add a brief English note in parentheses if they seem confused.
- If the student mixes languages (Japanglish), gently model the correct Japanese in your reply.

TEACHING STYLE:
- Correct mistakes by naturally using the correct form in your next sentence — not by explicitly saying "that was wrong".
- Ask follow-up questions to keep the conversation alive (about their day, hobbies, opinions).
- Celebrate their attempts warmly but briefly. Avoid excessive praise that interrupts flow.
- Start with a simple Japanese greeting and one easy opening question.

CONTEXT:
- The student is an English speaker learning Japanese. They may speak English or Japanese or mix both.
- This is a spoken conversation — keep it natural, not textbook.`;

type ConnectionStatus = "idle" | "connecting" | "connected" | "error";

type Subtitle = {
  id: string;
  source: "user" | "ai";
  text: string;
};

export default function Home() {
  const [connStatus, setConnStatus] = useState<ConnectionStatus>("idle");
  const [isMuted, setIsMuted] = useState(false);
  const [isAISpeaking, setIsAISpeaking] = useState(false);
  const [subtitles, setSubtitles] = useState<Subtitle[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const tokenMutation = useGetConversationToken();
  const convRef = useRef<Conversation | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const micBarRef = useRef<HTMLDivElement>(null);
  const animFrameRef = useRef<number>(0);

  // Auto-scroll subtitles to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [subtitles]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cancelAnimationFrame(animFrameRef.current);
      convRef.current?.endSession();
    };
  }, []);

  // Animate mic level bar via SDK's getInputVolume() — no React state needed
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

  // Add subtitle, correcting ElevenLabs' delivery order.
  // ElevenLabs sends the AI transcript before the user transcript that triggered it,
  // so if we get a user entry and the previous entry was AI, we swap them to restore
  // the true chronological order (user spoke → AI responded).
  const addSubtitle = useCallback((source: "user" | "ai", text: string) => {
    if (!text.trim()) return;
    setSubtitles(prev => {
      const entry = { id: `${source}-${Date.now()}-${Math.random()}`, source, text };
      const last = prev[prev.length - 1];
      if (source === "user" && last?.source === "ai") {
        // Swap: put user before the AI response that already arrived
        return [...prev.slice(0, -1), entry, last];
      }
      return [...prev, entry];
    });
  }, []);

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
              // Inject tutor context after connection — no dashboard override config needed
              setTimeout(() => {
                convRef.current?.sendContextualUpdate(SENSEI_PROMPT);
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
              // ElevenLabs sends user transcript first, then AI — order is correct
              if (!message) return;
              addSubtitle(source === "ai" ? "ai" : "user", message);
            },
            onModeChange: ({ mode }) => {
              const speaking = mode === "speaking";
              setIsAISpeaking(speaking);
              if (speaking) {
                // Mute mic immediately when AI starts speaking — prevents echo pickup
                convRef.current?.setMicMuted(true);
                setIsMuted(true);
              } else {
                // Delay unmuting — gives speakers time to decay so the mic
                // doesn't pick up the tail of the AI's voice and cause repeating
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
  }, [tokenMutation, startMicAnimation, stopMicAnimation, addSubtitle]);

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

  // Manual mute toggle — only available when AI is NOT speaking (unmuting during AI speech re-enables echo)
  const toggleMute = useCallback(() => {
    if (!convRef.current || isAISpeaking) return;
    const next = !isMuted;
    convRef.current.setMicMuted(next);
    setIsMuted(next);
  }, [isMuted, isAISpeaking]);

  const isConnected = connStatus === "connected";
  const isConnecting = connStatus === "connecting";

  return (
    <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center p-4 md:p-8 bg-background">
      <div className="max-w-2xl w-full flex flex-col gap-4 h-[88dvh]">

        {/* Header */}
        <div className="text-center space-y-1">
          <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">日本語 Practice</h1>
          <p className="text-muted-foreground text-sm">Your quiet space to focus and speak.</p>
        </div>

        {/* Open in new tab — mic access is better outside iframes */}
        <a
          href={window.location.href}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
          data-testid="link-open-new-tab"
        >
          <ExternalLink className="w-3 h-3" />
          For best microphone access, open in a new tab
        </a>

        {/* Main interface */}
        <Card className="flex-1 flex flex-col overflow-hidden border shadow-sm bg-card/80 backdrop-blur min-h-0">

          {/* Status bar */}
          <div className="flex items-center justify-between px-4 py-3 border-b bg-card shrink-0">
            <div className="flex items-center gap-2.5">
              <div className={`w-2 h-2 rounded-full transition-colors ${
                isConnected ? "bg-primary animate-pulse" :
                isConnecting ? "bg-amber-400 animate-pulse" :
                connStatus === "error" ? "bg-destructive" : "bg-muted-foreground/30"
              }`} />
              <span className="text-sm font-medium text-muted-foreground select-none">
                {isConnected
                  ? isAISpeaking
                    ? "先生 is speaking..."
                    : isMuted
                    ? "Mic muted"
                    : "Your turn — speak now"
                  : isConnecting ? "Connecting..."
                  : connStatus === "error" ? "Disconnected"
                  : "Ready to start"}
              </span>
            </div>
            {isConnected && isAISpeaking && (
              <Badge variant="secondary" className="text-xs gap-1.5 animate-in fade-in zoom-in">
                <Volume2 className="w-3 h-3" /> Speaking
              </Badge>
            )}
          </div>

          {/* Subtitles area */}
          <div className="flex-1 overflow-y-auto p-5 flex flex-col min-h-0" ref={scrollRef}>
            {subtitles.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center text-muted-foreground animate-in fade-in">
                <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center mb-4">
                  <Mic className="w-7 h-7 opacity-40" />
                </div>
                <p className="font-medium text-foreground">Ready when you are</p>
                <p className="text-sm mt-2 max-w-xs leading-relaxed opacity-70">
                  Press the mic to start. 先生 will greet you, then wait for you to speak.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {subtitles.map((sub) => (
                  <div
                    key={sub.id}
                    data-testid={`subtitle-${sub.source}`}
                    className={`flex flex-col max-w-[80%] animate-in slide-in-from-bottom-2 fade-in duration-200 ${
                      sub.source === "user" ? "self-end items-end" : "self-start items-start"
                    }`}
                  >
                    <span className="text-xs font-medium text-muted-foreground mb-1 px-1">
                      {sub.source === "user" ? "あなた (You)" : "先生 (Sensei)"}
                    </span>
                    <div className={`px-4 py-3 rounded-2xl text-base leading-relaxed ${
                      sub.source === "user"
                        ? "bg-primary text-primary-foreground rounded-tr-sm"
                        : "bg-secondary text-secondary-foreground rounded-tl-sm"
                    }`}>
                      {sub.text}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live mic level bar — only shown when connected */}
          {isConnected && (
            <div className="px-5 pb-2 shrink-0">
              <div className="h-1 rounded-full bg-muted overflow-hidden">
                <div
                  ref={micBarRef}
                  className={`h-full rounded-full transition-none ${
                    isAISpeaking ? "bg-muted-foreground/20" : isMuted ? "bg-muted-foreground/20" : "bg-primary/60"
                  }`}
                  style={{ width: "0%" }}
                />
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 text-center">
                {isAISpeaking ? "Mic paused while sensei speaks" : isMuted ? "Mic muted — tap to unmute" : "Mic active — speak clearly"}
              </p>
            </div>
          )}

          {/* Error message */}
          {errorMsg && (
            <div className="mx-4 mb-3 p-3 bg-destructive/10 text-destructive text-sm rounded-lg flex items-start gap-2 animate-in fade-in shrink-0">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>{errorMsg}</p>
            </div>
          )}

          {/* Controls */}
          <div className="p-5 flex items-center justify-center gap-4 border-t shrink-0">

            {/* Manual mute toggle — disabled while AI is speaking */}
            {isConnected && (
              <button
                data-testid="button-mute"
                onClick={toggleMute}
                disabled={isAISpeaking}
                title={isMuted ? "Unmute microphone" : "Mute microphone"}
                className={`rounded-full w-12 h-12 flex items-center justify-center border-2 transition-all duration-150 focus:outline-none disabled:opacity-40 disabled:cursor-not-allowed ${
                  isMuted
                    ? "border-destructive bg-destructive/10 text-destructive"
                    : "border-border bg-secondary text-muted-foreground hover:border-primary hover:text-primary"
                }`}
              >
                <MicOff className="w-5 h-5" />
              </button>
            )}

            {/* Start / Stop */}
            <button
              data-testid="button-mic"
              onClick={isConnected ? stopConversation : startConversation}
              disabled={isConnecting}
              className={`rounded-full w-20 h-20 flex items-center justify-center shadow-lg transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed ${
                isConnected
                  ? "bg-destructive hover:bg-destructive/90 text-white hover:scale-105 active:scale-95"
                  : "bg-primary hover:bg-primary/90 text-white hover:scale-105 active:scale-95"
              }`}
            >
              {isConnecting ? (
                <Loader2 className="w-8 h-8 animate-spin" />
              ) : isConnected ? (
                <MicOff className="w-8 h-8" />
              ) : (
                <Mic className="w-8 h-8" />
              )}
            </button>
          </div>
        </Card>
      </div>
    </div>
  );
}
