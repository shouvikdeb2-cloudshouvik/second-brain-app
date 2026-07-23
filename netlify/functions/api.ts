import { Handler } from '@netlify/functions';

// Helper to make Groq API calls
const callGroqModel = async (apiKey: string, messages: any[]) => {
  const requestUrl = 'https://api.groq.com/openai/v1/chat/completions';
  console.log(`[Groq Request] Initiating fetch in Netlify Function. Full URL: ${requestUrl}`);
  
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

export const handler: Handler = async (event, context) => {
  const path = event.path;
  const method = event.httpMethod;

  console.log(`[API Gateway] Received request: ${method} ${path}`);

  // 1. Health check routing
  if (path.endsWith('/health') || path.includes('/health')) {
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify({
        status: 'ok',
        time: new Date().toISOString(),
        environment: 'netlify-function'
      })
    };
  }

  // Allow OPTIONS preflight requests for CORS (just in case)
  if (method === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
      },
      body: ''
    };
  }

  // 2. AI route logic (default fallback or explicit /ai path)
  if (method === 'POST') {
    try {
      if (!event.body) {
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({ error: { message: "Request body is empty." } })
        };
      }

      const parsedBody = JSON.parse(event.body);
      const { contents, systemInstruction } = parsedBody;
      
      // Try to get GROQ_API_KEY from process.env
      const apiKey = process.env.GROQ_API_KEY;
      
      if (!apiKey) {
        console.error("GROQ_API_KEY is missing from environment variables in Netlify.");
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({
            error: {
              message: "GROQ_API_KEY is missing. Please set it in Netlify environment variables."
            }
          })
        };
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
        
        console.error(`[Groq Error] Netlify Request failed. Status: ${response.status}. Error body:`, errorData);
        
        let friendlyMessage = "AI service is temporarily unavailable, please try again";
        if (response.status === 401) {
          friendlyMessage = "Unauthorized access. Please ensure your GROQ_API_KEY is correct.";
        } else if (response.status === 429) {
          friendlyMessage = "Quota or rate limit exceeded on your Groq API key. Please try again in a few minutes.";
        } else if (errorData?.error?.message) {
          friendlyMessage = errorData.error.message;
        }

        return {
          statusCode: response.status,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({
            error: {
              message: friendlyMessage
            }
          })
        };
      } else {
        console.log(`[Groq Success] Request succeeded with model: llama-3.3-70b-versatile`);
        data = await response.json();
      }

      // Extract response content
      const replyText = data?.choices?.[0]?.message?.content;
      if (!replyText) {
        console.error("[Groq Error] Received invalid structure or empty content from Groq API:", data);
        return {
          statusCode: 502,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({
            error: {
              message: "Received empty response from the AI backend service."
            }
          })
        };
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

      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*'
        },
        body: JSON.stringify(geminiCompatibleResponse)
      };
    } catch (error: any) {
      console.error("Error in Netlify function proxying request to Groq:", error);
      return {
        statusCode: 500,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({
          error: {
            message: error.message || "Internal server error occurred while connecting to Groq API."
          }
        })
      };
    }
  }

  // Fallback for unmatched path or method
  return {
    statusCode: 404,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    body: JSON.stringify({
      error: {
        message: `Route not found on Netlify function: ${method} ${path}`
      }
    })
  };
};
