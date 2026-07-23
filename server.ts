import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';

// Load local .env if present
dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;

  // JSON body parser with generous limit for snapshot payloads
  app.use(express.json({ limit: '20mb' }));

  // Helper to make Groq API calls
  const callGroqModel = async (apiKey: string, messages: any[]) => {
    const requestUrl = 'https://api.groq.com/openai/v1/chat/completions';
    console.log(`[Groq Request] Initiating fetch. Full URL: ${requestUrl}`);
    
    return fetch(requestUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: messages
      })
    });
  };

  // API proxy for Groq to protect the API key and ensure server-side calls
  app.post('/api/ai', async (req, res) => {
    console.log('[API Proxy] Route hit: POST /api/ai received request');
    try {
      const { contents, systemInstruction } = req.body;
      
      // Try to get GROQ_API_KEY from process.env
      const apiKey = process.env.GROQ_API_KEY;
      
      if (!apiKey) {
        console.error("GROQ_API_KEY is missing from environment variables.");
        return res.status(400).json({
          error: {
            message: "GROQ_API_KEY is missing. Please set it in the Secrets panel."
          }
        });
      }

      // Convert frontend Gemini payload format to OpenAI/Groq messages array
      const messages: { role: string; content: string }[] = [];
      
      const systemText = systemInstruction?.parts?.[0]?.text || '';
      if (systemText) {
        messages.push({ role: 'system', content: systemText });
      }

      if (Array.isArray(contents)) {
        for (const item of contents) {
          const role = item.role === 'model' ? 'assistant' : 'user';
          const text = item.parts?.[0]?.text || '';
          messages.push({ role, content: text });
        }
      }

      const response = await callGroqModel(apiKey, messages);
      let data: any = null;

      if (!response.ok) {
        let errorData: any = null;
        try {
          errorData = await response.json();
        } catch (e) {
          errorData = "Could not parse error response body as JSON";
        }
        
        console.error(`[Groq Error] Request failed. Status: ${response.status}. Error body:`, errorData);
        
        let friendlyMessage = "AI service is temporarily unavailable, please try again";
        if (response.status === 401) {
          friendlyMessage = "Unauthorized access. Please ensure your GROQ_API_KEY is correct.";
        } else if (response.status === 429) {
          friendlyMessage = "Quota or rate limit exceeded on your Groq API key. Please try again in a few minutes.";
        } else if (errorData?.error?.message) {
          friendlyMessage = errorData.error.message;
        }

        return res.status(response.status).json({
          error: {
            message: friendlyMessage
          }
        });
      } else {
        console.log(`[Groq Success] Request succeeded with model: llama-3.3-70b-versatile`);
        data = await response.json();
      }

      // Extract response content
      const replyText = data?.choices?.[0]?.message?.content;
      if (!replyText) {
        console.error("[Groq Error] Received invalid structure or empty content from Groq API:", data);
        return res.status(502).json({
          error: {
            message: "Received empty response from the AI backend service."
          }
        });
      }

      // Return in the exact Gemini shape the frontend expects
      const geminiCompatibleResponse = {
        candidates: [
          {
            content: {
              parts: [
                {
                  text: replyText
                }
              ]
            }
          }
        ]
      };

      return res.json(geminiCompatibleResponse);
    } catch (error: any) {
      console.error("Error in proxying request to Groq:", error);
      return res.status(500).json({
        error: {
          message: error.message || "Internal server error occurred while connecting to Groq API."
        }
      });
    }
  });

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // Vite integration
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT} in ${process.env.NODE_ENV || 'development'} mode`);
  });
}

startServer();
