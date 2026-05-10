import { Router, type IRouter } from "express";

const router: IRouter = Router();

router.post("/conversation/grammar-note", async (req, res): Promise<void> => {
  const { userSpeech, aiResponse } = req.body as {
    userSpeech?: string;
    aiResponse?: string;
  };

  const baseUrl = process.env.AI_INTEGRATIONS_OPENAI_BASE_URL;
  const apiKey  = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;

  if (!baseUrl || !apiKey) {
    req.log.error("Missing OpenAI env vars");
    res.json({ note: null });
    return;
  }

  // Always generate a note — even if only the AI side is available
  const studentLine = userSpeech?.trim() || "(silent)";
  const tutorLine   = aiResponse?.trim()  || "(silent)";

  if (studentLine === "(silent)" && tutorLine === "(silent)") {
    res.json({ note: null });
    return;
  }

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        max_tokens: 60,
        messages: [
          {
            role: "system",
            content:
              "You are a language tutor assistant. Given a student's utterance and the tutor's response, produce ONE concise grammar or vocabulary tip (max 12 words) that would help the student improve. Always output a tip — never skip. Output ONLY the tip text, no labels, no trailing punctuation.",
          },
          {
            role: "user",
            content: `Student: ${studentLine}\nTutor: ${tutorLine}`,
          },
        ],
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      req.log.error({ status: response.status, body }, "OpenAI API error");
      res.json({ note: null });
      return;
    }

    const data = await response.json() as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data.choices?.[0]?.message?.content?.trim() ?? "";
    req.log.info({ raw }, "Grammar note generated");
    res.json({ note: raw || null });
  } catch (err) {
    req.log.error({ err }, "Grammar note fetch failed");
    res.json({ note: null });
  }
});

export default router;
