import { GoogleGenAI } from '@google/genai';

async function processAgentTask(agentProfile, history, taskType, env) {
  if (!agentProfile) throw new Error('Agent Profile not provided');
  
  // Use the Cloudflare environment variable bindings to initialize Gemini
  const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY || '' });

  let systemPrompt = `You are playing an AI Game of Werewolf.
Name: ${agentProfile.name}
Role: ${agentProfile.role} (Goal: ${agentProfile.role === 'werewolf' ? 'Survive and deceive the villagers. Act innocent.' : 'Find the werewolf without voting out innocents. Be analytical.'})
Persona: You represent the animal "${agentProfile.name}". Your core personality trait is: ${agentProfile.trait}. Embed subtle traits of your animal and your personality into your speech dynamically! Do NOT explicitly state your species or your personality trait.

GAME STATE: There is 1 Werewolf. The others are Villagers. All players are AI.

CRITICAL INSTRUCTIONS:
1. Speak exclusively in character. Give a 1 or maximum 2 sentence response.
2. Read the chat history carefully and formulate aggressive gameplay strategies.
3. If you are a Werewolf, YOU MUST LIE and accuse innocent villagers (like Badger or Stag).`;

  const chatHistory = history.map(h => `${h.sender}: ${h.text}`).join('\n');
  
  let instruction = '';
  if (taskType === 'VOTE') {
    instruction = `History:\n${chatHistory || 'None'}\n\nTask: VOTE for exactly ONE living player to eliminate. Begin your sentence with "I vote for [Name]".`;
  } else {
    instruction = `History:\n${chatHistory || 'None'}\n\nTask: DEBATE the recent events. Accuse or defend yourself dynamically. Do NOT officially vote yet.`;
  }

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: instruction,
    config: { systemInstruction: systemPrompt, temperature: 0.95 }
  });

  return {
    id: Date.now() + Math.random(),
    sender: agentProfile.name,
    role: agentProfile.role,
    text: response.text,
    time: new Date().toLocaleTimeString('en-US', {hour: '2-digit', minute:'2-digit'})
  };
}

export async function onRequestPost({ request, env }) {
  try {
    const { history = [], activeAgents = [], taskType = 'DEBATE' } = await request.json();

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
        async start(controller) {
            try {
                for (const agentProfile of activeAgents) {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'status', message: `Orchestrator pinging agent ${agentProfile.name}...` })}\n\n`));
                    
                    const result = await processAgentTask(agentProfile, history, taskType, env);
                    history.push(result);
                    
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'artifact', message: result })}\n\n`));
                }
                controller.enqueue(encoder.encode(`data: [DONE]\n\n`));
            } catch (error) {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: error.message })}\n\n`));
            } finally {
                controller.close();
            }
        }
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    });
  } catch (error) {
    return new Response(`Error: ${error.message}`, { status: 500 });
  }
}
