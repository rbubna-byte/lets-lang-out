import { Router, type IRouter } from "express";
import { openai } from "@workspace/integrations-openai-ai-server";

const router: IRouter = Router();

router.post("/conversation/grammar-note", async (req, res): Promise<void> => {
  const { userSpeech, aiResponse } = req.body as {
    userSpeech?: string;
    aiResponse?: string;
  };

  if (!userSpeech && !aiResponse) {
    res.status(400).json({ note: null });
    return;
  }

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-5-nano",
      max_completion_tokens: 60,
      messages: [
        {
          role: "system",
          content:
            "You are a Japanese language tutor assistant. Given a student's utterance and the tutor's response, produce ONE concise grammar note (max 12 words) that highlights the most useful grammar or vocabulary point from the exchange. Output ONLY the note text — no labels, no punctuation at the end, no explanation. If there is nothing worth noting, output the single word: null",
        },
        {
          role: "user",
          content: `Student: ${userSpeech ?? "(silent)"}\nTutor: ${aiResponse ?? "(silent)"}`,
        },
      ],
    });

    const raw = completion.choices[0]?.message?.content?.trim() ?? "";
    const note = raw.toLowerCase() === "null" || raw === "" ? null : raw;
    res.json({ note });
  } catch (err) {
    req.log.error({ err }, "Grammar note generation failed");
    res.json({ note: null });
  }
});

export default router;
