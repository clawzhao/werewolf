import { useState, useEffect, useRef } from 'react';
import './App.css';

const ANIMAL_NAMES = ['Fox', 'Badger', 'Owl', 'Stag', 'Rabbit', 'Bear', 'Wolf', 'Hawk', 'Turtle', 'Snake', 'Elk', 'Mouse'];
const TRAITS = ['Highly Paranoid', 'Strictly Logical', 'Easily Angered', 'Timid & Quiet', 'Chaotic Neutral', 'Philosophical', 'Overly Trusting', 'Passive Aggressive', 'Suspicious', 'Always Confused', 'Extremely Observant', 'Stubbornly Loyal'];

function generateRandomAgents() {
  const shuffled = [...ANIMAL_NAMES].sort(() => 0.5 - Math.random());
  const selected = shuffled.slice(0, 5);
  const roles = ['werewolf', 'seer', 'villager', 'villager', 'villager'].sort(() => 0.5 - Math.random());
  const selectedTraits = [...TRAITS].sort(() => 0.5 - Math.random()).slice(0, 5);
  
  return selected.map((name, i) => {
     let icon = '🧑';
     if (roles[i] === 'werewolf') icon = '🐺';
     if (roles[i] === 'seer') icon = '🔮';
     if (name === 'Bear') icon = '🐻';
     if (name === 'Fox' && roles[i] !== 'werewolf') icon = '🦊';
     if (name === 'Rabbit') icon = '🐰';
     if (name === 'Snake') icon = '🐍';
     if (name === 'Mouse') icon = '🐭';
     
     return {
        id: i + 1,
        name: name,
        role: roles[i],
        icon: icon,
        status: 'Alive',
        trait: selectedTraits[i]
     };
  });
}

function App() {
  const [agents, setAgents] = useState(generateRandomAgents());
  const [messages, setMessages] = useState<any[]>([{ id: 1, sender: 'System', role: 'mod', text: 'Day 1 breaks. Discuss who is the Werewolf!', time: '08:00' }]);
  const [dayCount, setDayCount] = useState(1);
  const [cycle, setCycle] = useState<'DEBATE'|'VOTE'|'NIGHT'>('DEBATE');
  const [phase, setPhase] = useState('Day 1 — Real Time Debate');
  const [isLoading, setIsLoading] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState<any>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleNewGame = () => {
    setAgents(generateRandomAgents());
    setMessages([{ id: Date.now(), sender: 'System', role: 'mod', text: 'Day 1 breaks. Who is the Werewolf?', time: '08:00' }]);
    setDayCount(1);
    setCycle('DEBATE');
    setPhase('Day 1 — Real Time Debate');
  }

  const handleDownloadLogs = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(messages, null, 2));
    const a = document.createElement('a');
    a.href = dataStr;
    a.download = "werewolf_logs.json";
    a.click();
  }

  const handleAction = async () => {
    if (isLoading) return;
    setIsLoading(true);

    try {
      const activeAgents = agents.filter(a => a.status === 'Alive');

      // Intercept NIGHT phase to prevent full LLM network requests for a simple random kill
      if (cycle === 'NIGHT') {
          const aliveVillagers = activeAgents.filter(a => a.role !== 'werewolf');
          let nextAgents = [...agents];
          if (aliveVillagers.length > 0) {
              const victim = aliveVillagers[Math.floor(Math.random() * aliveVillagers.length)];
              nextAgents = agents.map(a => a.id === victim.id ? { ...a, status: 'Eliminated' } : a);
              setAgents(nextAgents);
              
              setMessages(prev => [...prev, { id: Date.now(), sender: 'System', role: 'mod', text: `Night passes. The village wakes to find ${victim.name} was killed by the Werewolf!`, time: '08:00' }]);

              const wwAlive = nextAgents.filter(a => a.status === 'Alive' && a.role === 'werewolf').length;
              const villAlive = nextAgents.filter(a => a.status === 'Alive' && a.role !== 'werewolf').length;

              if (wwAlive >= villAlive) {
                 setPhase('Game Over');
                 setMessages(prev => [...prev, { id: Date.now()+1, sender: 'System', role: 'mod', text: `WEREWOLF WINS! The Werewolf has overtaken the village.`, time: '08:05' }]);
                 setIsLoading(false);
                 return;
              }
          }
          
          setDayCount(d => d + 1);
          setCycle('DEBATE');
          setPhase(`Day ${dayCount + 1} — Real Time Debate`);
          setIsLoading(false);
          return;
      }

      // LLM Phases: DEBATE or VOTE
      let incomingMessages: any[] = [];
      const response = await fetch('/api/a2a/task', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ history: messages, activeAgents, taskType: cycle })
      });

      if (!response.ok) {
         setMessages(prev => [...prev, { id: Date.now(), sender: 'SYSTEM ERROR', role: 'mod', text: `API Connection Failed (${response.status} ${response.statusText}). Is the backend running?`, time: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) }]);
         setIsLoading(false);
         return;
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) return;

      let buffer = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';
        
        for (const part of parts) {
          if (part.trim().startsWith('data:')) {
            const dataStr = part.replace('data:', '').trim();
            if (dataStr === '[DONE]') break;
            try {
              const data = JSON.parse(dataStr);
              if (data.type === 'artifact') {
                incomingMessages.push(data.message);
                setMessages(prev => [...prev, data.message]);
              } else if (data.error) {
                setMessages(prev => [...prev, { id: Date.now(), sender: 'AI ERROR', role: 'mod', text: `Generation Failed: ${data.error}`, time: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) }]);
              }
            } catch (e) {}
          }
        }
      }

      // Process Game Loop Step
      if (cycle === 'DEBATE') {
        setCycle('VOTE');
        setPhase(`Day ${dayCount} — Time to Vote!`);
      } else if (cycle === 'VOTE') {
        // Tally votes and eliminate someone
        const votes: Record<string, number> = {};
        incomingMessages.forEach(msg => {
           let target = "";
           const ltext = msg.text.toLowerCase();
           agents.filter(a => a.status === 'Alive').forEach(a => {
             if (ltext.includes(a.name.toLowerCase())) target = a.name;
           });
           if (target) votes[target] = (votes[target] || 0) + 1;
        });
        
        let votedOut = null;
        let maxCount = 0;
        for (const [name, count] of Object.entries(votes)) {
           if (count > maxCount) { maxCount = count; votedOut = name; }
        }

        if (votedOut) {
           const eliminatedAgent = agents.find(a => a.name === votedOut);
           if (eliminatedAgent) {
              let currentAgents = agents.map(a => a.name === votedOut ? { ...a, status: 'Eliminated' } : a);
              setAgents(currentAgents);
              
              setMessages(prev => [...prev, { id: Date.now(), sender: 'System', role: 'mod', text: `${votedOut} received the most votes and was eliminated! They were a ${eliminatedAgent.role}.`, time: '18:00' }]);
              
              let wwAlive = currentAgents.filter(a => a.status === 'Alive' && a.role === 'werewolf').length;
              let villAlive = currentAgents.filter(a => a.status === 'Alive' && a.role !== 'werewolf').length;

              if (wwAlive === 0) {
                 setPhase('Game Over');
                 setMessages(prev => [...prev, { id: Date.now()+1, sender: 'System', role: 'mod', text: `Villagers WIN! The werewolf is dead.`, time: '18:05' }]);
                 return;
              } else if (wwAlive >= villAlive) {
                 setPhase('Game Over');
                 setMessages(prev => [...prev, { id: Date.now()+1, sender: 'System', role: 'mod', text: `WEREWOLF WINS! The Werewolf has overtaken the village.`, time: '18:05' }]);
                 return;
              }

              // Since game didn't end and WW survived, Village goes to Night Phase!
              setCycle('NIGHT');
              setPhase(`Night ${dayCount} — The Village Sleeps`);
           }
        } else {
           setCycle('NIGHT');
           setPhase(`Night ${dayCount} — The Village Sleeps`);
           setMessages(prev => [...prev, { id: Date.now(), sender: 'System', role: 'mod', text: `The village was deadlocked. No one died. Night falls...`, time: '18:00' }]);
        }
      }
    } catch (err: any) {
      console.error(err);
      setMessages(prev => [...prev, { id: Date.now(), sender: 'NETWORK ERROR', role: 'mod', text: err.message || 'Fatal Network Exception encountered.', time: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="app-container">
      <aside className="glass-panel sidebar">
        <div className="brand">AI Mafia</div>
        
        <div className="agents-list">
          <h3 style={{ marginBottom: '16px', color: 'var(--text-muted)', fontSize: '14px', textTransform: 'uppercase' }}>Active Agents</h3>
          {agents.map(agent => (
            <div className="agent-card" key={agent.id} style={{ opacity: agent.status === 'Alive' ? 1 : 0.5, cursor: 'pointer' }} onClick={() => setSelectedAgent(agent)}>
              <div className={`avatar ${agent.role}`}>{agent.icon}</div>
              <div className="agent-info">
                <span className="agent-name">{agent.name} <span style={{fontSize: '0.8em', color: 'var(--text-muted)'}}>({agent.trait})</span></span>
                <span className="agent-status" style={{ color: agent.status === 'Eliminated' ? 'var(--accent-werewolf)' : '' }}>{agent.status}</span>
              </div>
            </div>
          ))}
        </div>
      </aside>

      {selectedAgent && (
        <div className="agent-info-overlay" onClick={() => setSelectedAgent(null)} style={{position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
           <div className="glass-panel" style={{padding: '24px', maxWidth: '400px', width: '90%'}} onClick={e => e.stopPropagation()}>
               <h2 style={{borderBottom: '1px solid var(--border-color)', paddingBottom: '12px', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px'}}>
                 <span style={{fontSize: '1.5em'}}>{selectedAgent.icon}</span> {selectedAgent.name}
               </h2>
               <p style={{marginBottom: '8px'}}><strong>Hidden Role:</strong> <span style={{textTransform: 'capitalize', color: selectedAgent.role === 'werewolf' ? 'var(--accent-werewolf)' : selectedAgent.role === 'seer' ? 'var(--accent-seer)' : 'var(--text-color)'}}>{selectedAgent.role}</span></p>
               <p style={{marginBottom: '8px'}}><strong>Personality Trait:</strong> {selectedAgent.trait}</p>
               <p style={{marginBottom: '16px'}}><strong>Status:</strong> {selectedAgent.status}</p>
               <div style={{opacity: 0.7, fontSize: '0.9em', borderTop: '1px dotted var(--border-color)', paddingTop: '12px'}}>
                  <em>The Orchestrator instructs this agent to secretly adopt this persona without explicitly stating it in chat. Observe their playstyle!</em>
               </div>
               <button className="action-btn" style={{marginTop: '24px', width: '100%'}} onClick={() => setSelectedAgent(null)}>Close</button>
           </div>
        </div>
      )}

      <main className="glass-panel arena">
        <div className="phase-banner">{phase}</div>
        
        {phase === 'Game Over' && (
          <div className="game-over-modal">
            <h2>🏆 Game Concluded 🏆</h2>
            <p>Check the chat logs to see the final system announcements!</p>
          </div>
        )}

        <div className="chat-log" style={{ opacity: phase === 'Game Over' ? 0.3 : 1, transition: 'opacity 0.5s' }}>
          {messages.map(msg => (
            <div key={msg.id} className={`chat-bubble ${msg.role}`}>
              {msg.role !== 'mod' && (
                <div className="chat-header">
                  <span className="chat-name">{msg.sender}</span>
                  <span className="chat-time">{msg.time}</span>
                </div>
              )}
              <div className="chat-text">{msg.text}</div>
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>

        <div className="controls">
          <button 
            className="action-btn" 
            onClick={handleAction}
            disabled={isLoading || phase === 'Game Over'}
            style={{ opacity: isLoading ? 0.5 : 1, cursor: isLoading ? 'not-allowed' : 'pointer'}}
          >
            {isLoading ? 'Agents Calculating...' : cycle === 'DEBATE' ? 'Run Consensus Debate' : cycle === 'VOTE' ? 'Commence Voting' : 'Simulate Night Phase'}
          </button>
          
          <button className="action-btn secondary" onClick={handleDownloadLogs}>View / DL Logs</button>
          
          <button className="action-btn secondary" onClick={handleNewGame} disabled={isLoading}>New Random Game</button>
        </div>
      </main>
    </div>
  );
}

export default App;
