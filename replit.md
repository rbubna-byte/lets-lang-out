# LetsLangOut

A multi-language AI conversation practice app — talk with an AI tutor powered by ElevenLabs voice, with live subtitles and silent grammar tips. Supports Japanese, Chinese, Hindi, French, Korean, and Russian.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/japanese-practice run dev` — run the frontend
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React + Vite, TailwindCSS, shadcn/ui
- API: Express 5
- AI Voice: ElevenLabs Conversational AI (`@11labs/client`)
- User speech subtitles: Browser Web Speech API (SpeechRecognition)
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle for API server)

## Where things live

- `lib/api-spec/openapi.yaml` — OpenAPI spec (source of truth for API contracts)
- `artifacts/api-server/src/routes/conversation.ts` — ElevenLabs signed URL endpoint
- `artifacts/japanese-practice/src/pages/home.tsx` — Main conversation UI
- `artifacts/japanese-practice/src/index.css` — Theme (Calm Japanese Study Room palette)

## Architecture decisions

- Backend proxies ElevenLabs API key: frontend requests a signed WebSocket URL from `/api/conversation/token`, never sees the raw API key
- ElevenLabs Conversational AI handles the voice session over WebSocket; `@11labs/client` SDK wraps this
- Browser SpeechRecognition API used for user speech → subtitles (en-US, continuous, interimResults)
- Single-page app — no routing needed, entire experience on one screen
- No database — this is a stateless, real-time voice app

## Product

- Start/stop conversation with a single microphone button
- AI Japanese teacher responds via ElevenLabs voice
- Live subtitles: user speech on the right ("あなた"), AI speech on the left ("先生")
- Visual indicator when AI is speaking vs. listening
- Connection state handling: disconnected, connecting, connected, error
- Microphone permission error shown clearly to user

## User preferences

- Hackathon project — barebones is fine, no auth needed

## Gotchas

- `ELEVENLABS_API_KEY` and `ELEVENLABS_AGENT_ID` must be set as secrets for the voice to work
- Google Fonts `@import url(...)` must be the very first line in `index.css` — before `@import "tailwindcss"`
- The ElevenLabs agent must be configured in the ElevenLabs dashboard (set language to Japanese)

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
