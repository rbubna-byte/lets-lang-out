import { Router, type IRouter } from "express";
import { GetConversationTokenResponse } from "@workspace/api-zod";
import { logger } from "../lib/logger";

const router: IRouter = Router();

router.post("/conversation/token", async (req, res): Promise<void> => {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  const agentId = process.env.ELEVENLABS_AGENT_ID;

  if (!apiKey || !agentId) {
    req.log.error("Missing ELEVENLABS_API_KEY or ELEVENLABS_AGENT_ID");
    res.status(500).json({ error: "ElevenLabs credentials not configured" });
    return;
  }

  try {
    const response = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/get_signed_url?agent_id=${encodeURIComponent(agentId)}`,
      {
        method: "GET",
        headers: {
          "xi-api-key": apiKey,
        },
      }
    );

    if (!response.ok) {
      const text = await response.text();
      req.log.error({ status: response.status, body: text }, "ElevenLabs API error");
      res.status(500).json({ error: "Failed to get conversation token from ElevenLabs" });
      return;
    }

    const data = (await response.json()) as { signed_url: string };
    res.json(GetConversationTokenResponse.parse({ signedUrl: data.signed_url }));
  } catch (err) {
    logger.error({ err }, "Error fetching ElevenLabs signed URL");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
