import { useState, useEffect, useRef, useCallback } from "react";
import { Mic, MicOff, Loader2, Volume2, AlertCircle, ExternalLink } from "lucide-react";
import { useGetConversationToken } from "@workspace/api-client-react";
import { Conversation } from "@11labs/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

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
  const recognitionRef = useRef<any>(null);

  // Auto-scroll subtitles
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
      recognitionRef.current?.stop();
    };
  }, []);

  // Animate the mic input level bar using the SDK's getInputVolume()
  const startMicAnimation = useCallback(() => {
    const tick = () => {
      if (convRef.current && micBarRef.current) {
        const vol = convRef.current.getInputVolume(); // 0–1
        micBarRef.current.style.width = `${Math.min(100, Math.round(vol * 200))}%`;
      }
      animFrameRef.current = requestAnimationFrame(tick);
    };
    animFrameRef.current = requestAnimationFrame(tick);
  }, []);

  const stopMicAnimation = useCallback(() => {
    cancelAnimationFrame(animFrameRef.current);
    if (micBarRef.current) micBarRef.current.style.width = "0%";
  }, []);

  const upsertSubtitle = useCallback((source: "user" | "ai", text: string) => {
    if (!text.trim()) return;
    setSubtitles(prev => {
      const last = prev[prev.length - 1];
      // Update the last bubble from same source if it exists (streaming updates)
      if (last && last.source === source) {
        return [...prev.slice(0, -1), { ...last, text }];
      }
      return [...prev, { id: `${source}-${Date.now()}`, source, text }];
    });
  }, []);

  // Start browser SpeechRecognition for user subtitles (separate from ElevenLabs audio)
  const startSpeechRecognition = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    const recognition = new SR();
    recognition.lang = "en-US";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (e: any) => {
      const result = e.results[e.results.length - 1];
      const transcript = result[0].transcript;
      if (transcript.trim()) upsertSubtitle("user", transcript);
    };
    recognition.onerror = () => {};
    recognition.onend = () => {
      // Auto-restart if session is still active
      if (convRef.current) recognition.start();
    };
    recognition.start();
    recognitionRef.current = recognition;
  }, [upsertSubtitle]);

  const stopSpeechRecognition = useCallback(() => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
  }, []);

  const startConversation = useCallback(async () => {
    setErrorMsg(null);
    setIsMuted(false);
    setConnStatus("connecting");

    tokenMutation.mutate({}, {
      onSuccess: async ({ signedUrl }) => {
        try {
          const conv = await Conversation.startSession({
            signedUrl,
            onConnect: () => {
              setConnStatus("connected");
              startMicAnimation();
              // Start speech recognition after a small delay to avoid mic conflict
              setTimeout(startSpeechRecognition, 500);
            },
            onDisconnect: (details) => {
              stopMicAnimation();
              stopSpeechRecognition();
              convRef.current = null;
              if (details.reason === "error") {
                setErrorMsg("Session ended unexpectedly. Try starting again.");
                setConnStatus("error");
              } else {
                setConnStatus("idle");
              }
              setIsAISpeaking(false);
              setIsMuted(false);
            },
            onMessage: ({ message, source }) => {
              if (!message) return;
              if (source === "ai") upsertSubtitle("ai", message);
              // user subtitles come from SpeechRecognition for better responsiveness
            },
            onModeChange: ({ mode }) => {
              setIsAISpeaking(mode === "speaking");
            },
            onError: (message) => {
              setErrorMsg(typeof message === "string" ? message : "Voice session error.");
              stopMicAnimation();
              stopSpeechRecognition();
              setConnStatus("error");
            },
          });

          convRef.current = conv;
        } catch (err) {
          console.error(err);
          setErrorMsg("Could not connect to the AI teacher. Make sure your ElevenLabs agent is configured.");
          setConnStatus("error");
        }
      },
      onError: () => {
        setErrorMsg("Could not get session token. Check ELEVENLABS_API_KEY and ELEVENLABS_AGENT_ID.");
        setConnStatus("error");
      },
    });
  }, [tokenMutation, startMicAnimation, stopMicAnimation, startSpeechRecognition, stopSpeechRecognition, upsertSubtitle]);

  const stopConversation = useCallback(async () => {
    stopMicAnimation();
    stopSpeechRecognition();
    if (convRef.current) {
      await convRef.current.endSession();
      convRef.current = null;
    }
    setConnStatus("idle");
    setIsAISpeaking(false);
    setIsMuted(false);
  }, [stopMicAnimation, stopSpeechRecognition]);

  const toggleMute = useCallback(() => {
    if (!convRef.current) return;
    const next = !isMuted;
    convRef.current.setMicMuted(next);
    setIsMuted(next);
  }, [isMuted]);

  const isConnected = connStatus === "connected";
  const isConnecting = connStatus === "connecting";

  return (
    <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center p-4 md:p-8 bg-background">
      <div className="max-w-2xl w-full flex flex-col gap-5 h-[85dvh]">

        {/* Header */}
        <div className="text-center space-y-1">
          <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">日本語 Practice</h1>
          <p className="text-muted-foreground text-sm">Your quiet space to focus and speak.</p>
        </div>

        {/* Iframe notice — microphone works best in a dedicated tab */}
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
                    ? "Microphone muted"
                    : "Your turn — speak now"
                  : isConnecting
                  ? "Connecting..."
                  : connStatus === "error"
                  ? "Disconnected"
                  : "Ready to start"}
              </span>
            </div>
            {isConnected && isAISpeaking && (
              <Badge variant="secondary" className="text-xs gap-1.5 animate-in fade-in zoom-in">
                <Volume2 className="w-3 h-3" /> Speaking
              </Badge>
            )}
          </div>

          {/* Subtitles */}
          <div className="flex-1 overflow-y-auto p-5 flex flex-col min-h-0" ref={scrollRef}>
            {subtitles.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center text-muted-foreground animate-in fade-in">
                <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center mb-4">
                  <Mic className="w-7 h-7 opacity-40" />
                </div>
                <p className="font-medium text-foreground">Ready when you are</p>
                <p className="text-sm mt-2 max-w-xs leading-relaxed opacity-70">
                  Press the microphone button below to start. Your teacher will greet you first, then listen for your response.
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

          {/* Mic input level bar */}
          {isConnected && (
            <div className="px-5 pb-2 shrink-0">
              <div className="h-1 rounded-full bg-muted overflow-hidden">
                <div
                  ref={micBarRef}
                  className={`h-full rounded-full transition-none ${isMuted ? "bg-muted-foreground/30" : "bg-primary/70"}`}
                  style={{ width: "0%" }}
                />
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 text-center">
                {isMuted ? "Mic muted — tap mic to unmute" : "Mic active — speak clearly"}
              </p>
            </div>
          )}

          {/* Error */}
          {errorMsg && (
            <div className="mx-4 mb-3 p-3 bg-destructive/10 text-destructive text-sm rounded-lg flex items-start gap-2 animate-in fade-in shrink-0">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>{errorMsg}</p>
            </div>
          )}

          {/* Controls */}
          <div className="p-5 flex items-center justify-center gap-4 border-t shrink-0">
            {/* Mute toggle — only visible when connected */}
            {isConnected && (
              <button
                data-testid="button-mute"
                onClick={toggleMute}
                className={`rounded-full w-12 h-12 flex items-center justify-center border-2 transition-all duration-150 focus:outline-none ${
                  isMuted
                    ? "border-destructive bg-destructive/10 text-destructive"
                    : "border-border bg-secondary text-muted-foreground hover:border-primary hover:text-primary"
                }`}
                title={isMuted ? "Unmute microphone" : "Mute microphone"}
              >
                <MicOff className="w-5 h-5" />
              </button>
            )}

            {/* Start / Stop button */}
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
