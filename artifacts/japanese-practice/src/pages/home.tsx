import React, { useState, useEffect, useRef } from "react";
import { Mic, MicOff, Loader2, Volume2, AlertCircle } from "lucide-react";
import { useGetConversationToken } from "@workspace/api-client-react";
import { Conversation } from "@11labs/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";

type Subtitle = {
  id: string;
  source: "user" | "ai";
  text: string;
  timestamp: number;
};

export default function Home() {
  const [status, setStatus] = useState<"disconnected" | "connecting" | "connected" | "error">("disconnected");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [subtitles, setSubtitles] = useState<Subtitle[]>([]);
  const [isAISpeaking, setIsAISpeaking] = useState(false);
  
  const tokenMutation = useGetConversationToken();
  const conversationRef = useRef<any>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [subtitles]);

  useEffect(() => {
    return () => {
      stopConversation();
    };
  }, []);

  const addSubtitle = (source: "user" | "ai", text: string, replaceLastTemp: boolean = false) => {
    setSubtitles(prev => {
      const now = Date.now();
      if (replaceLastTemp && prev.length > 0 && prev[prev.length - 1].source === source && prev[prev.length - 1].id.startsWith('temp-')) {
         const newArr = [...prev];
         newArr[newArr.length - 1] = { ...newArr[newArr.length - 1], text, id: `msg-${now}` };
         return newArr;
      }
      return [...prev, { id: replaceLastTemp ? `temp-${now}` : `msg-${now}`, source, text, timestamp: now }];
    });
  };

  const startConversation = async () => {
    try {
      setErrorMsg(null);
      setStatus("connecting");

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      tokenMutation.mutate({}, {
        onSuccess: async ({ signedUrl }) => {
          try {
            const conv = await Conversation.startSession({
              signedUrl,
              onMessage: ({ message, source }) => {
                if (source === "ai" && message) {
                  addSubtitle("ai", message);
                }
              },
              onModeChange: ({ mode }) => {
                setIsAISpeaking(mode === "speaking");
              },
              onError: (err) => {
                console.error("Conversation error:", err);
                setErrorMsg("Connection lost or error occurred.");
                setStatus("error");
                stopConversation();
              }
            });
            
            conversationRef.current = conv;
            setStatus("connected");
            
            // Setup Speech Recognition for user subtitles
            const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
            if (SpeechRecognition) {
              const recognition = new SpeechRecognition();
              recognition.lang = 'en-US';
              recognition.continuous = true;
              recognition.interimResults = true;
              
              recognition.onresult = (event: any) => {
                const results = event.results;
                const lastResult = results[results.length - 1];
                const text = lastResult[0].transcript;
                if (text.trim()) {
                   addSubtitle("user", text, !lastResult.isFinal);
                }
              };
              
              recognition.onerror = (event: any) => {
                console.error("Speech recognition error:", event.error);
              };
              
              recognition.start();
              recognitionRef.current = recognition;
            }

          } catch (err) {
            console.error("Failed to start session:", err);
            setErrorMsg("Could not connect to the AI teacher.");
            setStatus("error");
          }
        },
        onError: (err) => {
          console.error("Failed to get token:", err);
          setErrorMsg("Could not authenticate session.");
          setStatus("error");
        }
      });
    } catch (err: any) {
      console.error("Microphone access denied:", err);
      if (err.name === 'NotAllowedError') {
        setErrorMsg("Please allow microphone access to practice speaking.");
      } else {
        setErrorMsg("Microphone not found or cannot be accessed.");
      }
      setStatus("error");
    }
  };

  const stopConversation = async () => {
    if (conversationRef.current) {
      await conversationRef.current.endSession();
      conversationRef.current = null;
    }
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    setStatus("disconnected");
    setIsAISpeaking(false);
  };

  return (
    <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center p-4 md:p-8">
      <div className="max-w-2xl w-full flex flex-col gap-6 h-[80dvh]">
        
        {/* Header */}
        <div className="text-center space-y-2">
          <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">日本語 Practice</h1>
          <p className="text-muted-foreground text-sm md:text-base">
            Your quiet space to focus and speak.
          </p>
        </div>

        {/* Main Interface */}
        <Card className="flex-1 flex flex-col overflow-hidden border-2 shadow-sm relative bg-card/80 backdrop-blur">
          {/* Status Bar */}
          <div className="flex items-center justify-between p-4 border-b bg-card">
            <div className="flex items-center gap-3">
              <div className={`w-2.5 h-2.5 rounded-full ${
                status === 'connected' ? 'bg-primary animate-pulse' : 
                status === 'connecting' ? 'bg-amber-400' : 
                status === 'error' ? 'bg-destructive' : 'bg-muted-foreground'
              }`} />
              <span className="text-sm font-medium text-muted-foreground capitalize">
                {status === 'connected' ? (isAISpeaking ? '先生 is speaking...' : 'Listening...') : status}
              </span>
            </div>
            {status === 'connected' && isAISpeaking && (
              <Badge variant="secondary" className="animate-in fade-in zoom-in text-xs gap-1">
                <Volume2 className="w-3 h-3" /> AI Active
              </Badge>
            )}
          </div>

          {/* Subtitles Area */}
          <div className="flex-1 overflow-y-auto p-6 flex flex-col" ref={scrollRef}>
            {subtitles.length === 0 && status !== 'connected' && (
              <div className="flex-1 flex flex-col items-center justify-center text-center text-muted-foreground animate-in fade-in">
                <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center mb-4">
                  <Mic className="w-8 h-8 opacity-50" />
                </div>
                <p className="font-medium text-foreground">Ready when you are</p>
                <p className="text-sm mt-1 max-w-xs">Click the microphone to start. Speak naturally, and your teacher will respond.</p>
              </div>
            )}

            <div className="flex flex-col gap-6">
              {subtitles.map((sub, idx) => (
                <div 
                  key={sub.id + idx} 
                  className={`flex flex-col max-w-[85%] animate-in slide-in-from-bottom-2 fade-in duration-300 ${
                    sub.source === 'user' ? 'self-end items-end' : 'self-start items-start'
                  }`}
                >
                  <span className="text-xs font-medium text-muted-foreground mb-1 px-1">
                    {sub.source === 'user' ? 'あなた (You)' : '先生 (AI)'}
                  </span>
                  <div className={`px-4 py-3 rounded-2xl ${
                    sub.source === 'user' 
                      ? 'bg-primary text-primary-foreground rounded-tr-sm' 
                      : 'bg-secondary text-secondary-foreground rounded-tl-sm'
                  }`}>
                    <p className="text-base md:text-lg leading-relaxed">{sub.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Error Message */}
          {errorMsg && (
            <div className="mx-4 mb-4 p-3 bg-destructive/10 text-destructive text-sm rounded-lg flex items-start gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>{errorMsg}</p>
            </div>
          )}

          {/* Controls */}
          <div className="p-6 flex justify-center bg-gradient-to-t from-card to-transparent border-t">
            <Button
              size="lg"
              className={`rounded-full w-20 h-20 shadow-lg transition-all duration-300 ${
                status === 'connected' 
                  ? 'bg-destructive hover:bg-destructive/90 text-destructive-foreground scale-100 hover:scale-105' 
                  : 'bg-primary hover:bg-primary/90 text-primary-foreground scale-100 hover:scale-105'
              }`}
              onClick={status === 'connected' ? stopConversation : startConversation}
              disabled={status === 'connecting'}
            >
              {status === 'connecting' ? (
                <Loader2 className="w-8 h-8 animate-spin" />
              ) : status === 'connected' ? (
                <MicOff className="w-8 h-8" />
              ) : (
                <Mic className="w-8 h-8" />
              )}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}