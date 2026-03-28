import { GoogleGenAI } from '@google/genai';

// Initialize Gemini SDK with explicit object
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

export async function processAgentTask(agentProfile, history, taskType) {
  if (!agentProfile) throw new Error('Agent Profile not provided');
  
  let systemPrompt = `You are playing an AI Game of Werewolf.
Name: ${agentProfile.name}
Role: ${agentProfile.role} (Goal: ${agentProfile.role === 'werewolf' ? 'Survive and deceive the villagers. Act innocent.' : 'Find the werewolf without voting out innocents. Be analytical.'})
Persona: You represent the animal "${agentProfile.name}". Your core personality trait is: ${agentProfile.trait}. Embed subtle traits of your animal and your personality into your speech dynamically! Do NOT explicitly state your species or your personality trait.

GAME STATE: There is 1 Werewolf. The others are Villagers. All players are AI.

CRITICAL INSTRUCTIONS:
1. Speak exclusively in character. Give a 1 or maximum 2 sentence response.
2. Read the chat history carefully and formulate aggressive gameplay strategies.
3. If you are a Werewolf, YOU MUST LIE and accuse innocent villagers.`;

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
    time: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})
  };
}
