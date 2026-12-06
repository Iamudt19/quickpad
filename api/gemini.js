const ALLOWED_MODELS = new Set(["gemini-3.5-flash", "gemini-3.5-flash-lite"]);

/**
 * Vercel Serverless Function (and shared handler for Node server)
 * Proxies chat requests to Google's Gemini API using process.env.GEMINI_API_KEY.
 */
module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Method not allowed. Use POST." }));
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        error:
          "GEMINI_API_KEY is not configured. Set it in your Vercel or Render environment variables.",
      })
    );
    return;
  }

  try {
    let body = req.body;
    if (typeof body === "string") {
      body = JSON.parse(body);
    }

    const { messages, notepadContent, model } = body || {};

    if (!Array.isArray(messages) || messages.length === 0) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Messages array is required." }));
      return;
    }

    const selectedModel = ALLOWED_MODELS.has(model) ? model : "gemini-3.5-flash";

    const contents = messages
      .filter((m) => m && typeof m.text === "string" && m.text.trim() !== "")
      .map((m) => ({
        role: m.role === "model" ? "model" : "user",
        parts: [{ text: m.text }],
      }));

    if (contents.length === 0) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "At least one non-empty message is required." }));
      return;
    }

    const payload = { contents };

    const trimmedNote =
      typeof notepadContent === "string" ? notepadContent.trim() : "";
    if (trimmedNote) {
      const clippedNote =
        trimmedNote.length > 50000
          ? trimmedNote.slice(0, 50000) + "\n...[truncated]"
          : trimmedNote;

      payload.systemInstruction = {
        parts: [
          {
            text:
              "You are a helpful AI assistant integrated into QuickPad, a minimalist real-time notepad. " +
              "The user has shared their current notepad content below. Use it as context when answering, " +
              "summarizing, editing, or brainstorming.\n\n" +
              "--- CURRENT NOTEPAD CONTENT ---\n" +
              clippedNote +
              "\n--- END NOTEPAD CONTENT ---",
          },
        ],
      };
    } else {
      payload.systemInstruction = {
        parts: [
          {
            text: "You are a helpful, concise AI assistant integrated into QuickPad, a minimalist real-time notepad.",
          },
        ],
      };
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${selectedModel}:generateContent`;

    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
    });

    const data = await upstream.json();

    if (!upstream.ok) {
      const msg =
        data?.error?.message || `Gemini API returned status ${upstream.status}`;
      res.statusCode = upstream.status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: msg }));
      return;
    }

    const replyParts = data?.candidates?.[0]?.content?.parts || [];
    const reply = replyParts
      .map((p) => (typeof p.text === "string" ? p.text : ""))
      .join("")
      .trim();

    if (!reply) {
      res.statusCode = 502;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: "Gemini returned an empty response. Please try again.",
        })
      );
      return;
    }

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ reply, model: selectedModel }));
  } catch (err) {
    console.error("Gemini proxy error:", err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Internal server error." }));
  }
};
