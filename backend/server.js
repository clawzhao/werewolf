import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { processAgentTask } from './agents.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// A2A Task Orchestration utilizing Server-Sent Events (SSE) for streaming
app.post('/api/a2a/task', async (req, res) => {
    const { history = [], activeAgents = [], taskType = 'DEBATE' } = req.body;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    try {
        for (const agentProfile of activeAgents) {
            res.write(`data: ${JSON.stringify({ type: 'status', message: `Orchestrator pinging agent ${agentProfile.name}...` })}\n\n`);
            
            const result = await processAgentTask(agentProfile, history, taskType);
            history.push(result);
            
            res.write(`data: ${JSON.stringify({ type: 'artifact', message: result })}\n\n`);
        }
        res.write(`data: [DONE]\n\n`);
    } catch (error) {
        console.error("A2A Execution Error:", error);
        res.write(`data: {"error": "${error.message}"}\n\n`);
    } finally {
        res.end();
    }
});

const PORT = 3001;
app.listen(PORT, () => {
    console.log(`[A2A Orchestrator] Server listening on port ${PORT}`);
});
