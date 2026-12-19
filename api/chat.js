export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const {
      messages = [],
      systemPrompt = "",
      eventType = "chat",
      activeCategory = "",
      photoCount = 0
    } = req.body || {};

    let runtimeContext = "";
    if (eventType === "gallery_return") {
      runtimeContext = ` [System Note: User returned from ${activeCategory || "Match"} gallery after selecting ${photoCount} photo(s).]`;
    } else if (eventType === "photo_approved") {
      runtimeContext = ` [System Note: User's personal photo has been verified for ${activeCategory || "Match"}.]`;
    }

    const formattedMessages = [
      ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
      ...messages.map((m, idx) => {
        if (idx === messages.length - 1 && m.role === "user" && runtimeContext) {
          return {
            role: m.role,
            content: `${m.content || ""}${runtimeContext}`
          };
        }
        return {
          role: m.role,
          content: m.content || ""
        };
      })
    ];

    const groqApiKey = process.env.GROQ_API_KEY;
    if (!groqApiKey) {
      return res.status(500).json({ error: "Missing GROQ_API_KEY in Vercel environment variables" });
    }

    const activeModel = process.env.GROQ_MODEL || "openai/gpt-oss-20b";
    const requestedMaxTokens = Number(req.body?.max_tokens);
    const maxTokens = Number.isFinite(requestedMaxTokens) && requestedMaxTokens > 0
      ? Math.min(Math.max(requestedMaxTokens, 1024), 4096)
      : 2048;

    const groqResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${groqApiKey}`
      },
      body: JSON.stringify({
        model: activeModel,
        messages: formattedMessages,
        temperature: 0.7,
        max_tokens: maxTokens
      })
    });

    const data = await groqResponse.json();
    if (!groqResponse.ok) {
      return res.status(groqResponse.status).json({
        error: data?.error?.message || "Groq API error"
      });
    }

    const aiText = data?.choices?.[0]?.message?.content;
    if (!aiText) {
      return res.status(502).json({
        error: "Groq returned no message content"
      });
    }

    return res.status(200).json(data);
  } catch (err) {
    console.error("Chat proxy error:", err);
    return res.status(500).json({ error: "Failed to process chat request" });
  }
}
