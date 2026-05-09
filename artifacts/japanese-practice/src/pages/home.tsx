import { useState, useEffect, useRef, useCallback } from "react";
import { Mic, MicOff, Loader2, Volume2, AlertCircle } from "lucide-react";
import { useGetConversationToken } from "@workspace/api-client-react";
import { Conversation } from "@11labs/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type Subtitle = {
  id: string;
  source: "user" | "ai";
  text: string;
  isFinal: boolean;
};

export default function Home() {
  const [status, setStatus] = useState<"disconnected" | "connecting" | "connected" | "error">("disconnected");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [subtitles, setSubtitles] = useState<Subtitle[]>([]);
  const [isAISpeaking, setIsAISpeaking] = useState(false);

  const tokenMutation = useGetConversationToken();
  const conversationRef = useRef<Awaited<ReturnType<typeof Conversation.startSession>> | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [subtitles]);

  useEffect(() => {
    return () => {
      conversationRef.current?.endSession();
    };
  }, []);

  const upsertSubtitle = useCallback((source: "user" | "ai", text: string, isFinal: boolean) => {
    if (!text.trim()) return;
    setSubtitles(prev => {
      const last = prev[prev.length - 1];
      if (last && last.source === source && !last.isFinal) {
        return [...prev.slice(0, -1), { ...last, text, isFinal }];
      }
      return [...prev, { id: `${source}-${Date.now()}`, source, text, isFinal }];
    });
  }, []);

  const startConversation = async () => {
    setErrorMsg(null);
    setStatus("connecting");

    tokenMutation.mutate({}, {
      onSuccess: async ({ signedUrl }) => {
        try {
          const conv = await Conversation.startSession({
            signedUrl,
            onMessage: ({ message, source }) => {
              if (!message) return;
              if (source === "ai") {
                upsertSubtitle("ai", message, true);
              } else if (source === "user") {
                upsertSubtitle("user", message, true);
              }
            },
            onModeChange: ({ mode }) => {
              setIsAISpeaking(mode === "speaking");
            },
            onError: (err) => {
              console.error("Conversation error:", err);
              setErrorMsg("Connection lost. Please try again.");
              setStatus("error");
              conversationRef.current = null;
            },
          });

          conversationRef.current = conv;
          setStatus("connected");
        } catch (err) {
          console.error("Failed to start session:", err);
          setErrorMsg("Could not connect to the AI teacher. Check your ElevenLabs configuration.");
          setStatus("error");
        }
      },
      onError: (err) => {
        console.error("Failed to get token:", err);
        setErrorMsg("Could not authenticate session. Check that the API key is set.");
        setStatus("error");
      },
    });
  };

  const stopConversation = async () => {
    if (conversationRef.current) {
      await conversationRef.current.endSession();
      conversationRef.current = null;
    }
    setStatus("disconnected");
    setIsAISpeaking(false);
  };

  const isConnected = status === "connected";
  const isConnecting = status === "connecting";

  return (
    <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center p-4 md:p-8">
      <div className="max-w-2xl w-full flex flex-col gap-6 h-[80dvh]">

        {/* Header */}
        <div className="text-center space-y-1">
          <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">日本語 Practice</h1>
          <p className="text-muted-foreground text-sm md:text-base">
            Your quiet space to focus and speak.
          </p>
        </div>

        {/* Main Interface */}
        <Card className="flex-1 flex flex-col overflow-hidden border-2 shadow-sm bg-card/80 backdrop-blur">

          {/* Status Bar */}
          <div className="flex items-center justify-between px-4 py-3 border-b bg-card shrink-0">
            <div className="flex items-center gap-2.5">
              <div className={`w-2 h-2 rounded-full transition-colors ${
                isConnected ? "bg-primary animate-pulse" :
                isConnecting ? "bg-amber-400 animate-pulse" :
                status === "error" ? "bg-destructive" : "bg-muted-foreground/40"
              }`} />
              <span className="text-sm font-medium text-muted-foreground">
                {isConnected
                  ? isAISpeaking ? "先生 is speaking..." : "Your turn — speak now"
                  : isConnecting ? "Connecting..."
                  : status === "error" ? "Connection error"
                  : "Not connected"}
              </span>
            </div>
            {isConnected && isAISpeaking && (
              <Badge variant="secondary" className="text-xs gap-1.5 animate-in fade-in zoom-in">
                <Volume2 className="w-3 h-3" /> Speaking
              </Badge>
            )}
          </div>

          {/* Subtitles */}
          <div className="flex-1 overflow-y-auto p-5 flex flex-col" ref={scrollRef}>
            {subtitles.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center text-muted-foreground animate-in fade-in">
                <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center mb-4">
                  <Mic className="w-7 h-7 opacity-40" />
                </div>
                <p className="font-medium text-foreground">Ready when you are</p>
                <p className="text-sm mt-1.5 max-w-xs leading-relaxed">
                  Press the microphone, then speak naturally. Your teacher will listen and respond.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                {subtitles.map((sub) => (
                  <div
                    key={sub.id}
                    data-testid={`subtitle-${sub.source}-${sub.id}`}
                    className={`flex flex-col max-w-[82%] animate-in slide-in-from-bottom-2 fade-in duration-200 ${
                      sub.source === "user" ? "self-end items-end" : "self-start items-start"
                    }`}
                  >
                    <span className="text-xs font-medium text-muted-foreground mb-1 px-1">
                      {sub.source === "user" ? "あなた (You)" : "先生 (Sensei)"}
                    </span>
                    <div className={`px-4 py-3 rounded-2xl leading-relaxed ${
                      sub.source === "user"
                        ? "bg-primary text-primary-foreground rounded-tr-sm"
                        : "bg-secondary text-secondary-foreground rounded-tl-sm"
                    } ${!sub.isFinal ? "opacity-70 italic" : ""}`}>
                      <p className="text-base">{sub.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Error */}
          {errorMsg && (
            <div className="mx-4 mb-3 p-3 bg-destructive/10 text-destructive text-sm rounded-lg flex items-start gap-2 animate-in fade-in shrink-0">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>{errorMsg}</p>
            </div>
          )}

          {/* Controls */}
          <div className="p-5 flex justify-center border-t shrink-0">
            <button
              data-testid="button-mic"
              onClick={isConnected ? stopConversation : startConversation}
              disabled={isConnecting}
              className={`rounded-full w-20 h-20 flex items-center justify-center shadow-lg transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed ${
                isConnected
                  ? "bg-destructive hover:bg-destructive/90 text-white scale-100 hover:scale-105 active:scale-95"
                  : "bg-primary hover:bg-primary/90 text-white scale-100 hover:scale-105 active:scale-95"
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
