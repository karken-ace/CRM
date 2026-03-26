import React, { createContext, useContext, useState, useEffect } from 'react';
import { apiService } from '../services/api';
import { Agent } from '../types';

interface AgentContextValue {
  agents: Agent[];
  selectedAgent: Agent | null;
  setSelectedAgent: (agent: Agent) => void;
  loading: boolean;
}

const AgentContext = createContext<AgentContextValue>({
  agents: [],
  selectedAgent: null,
  setSelectedAgent: () => {},
  loading: true,
});

export const useAgent = () => useContext(AgentContext);

export const AgentProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchAgents = async () => {
      try {
        const res = await apiService.getAgents();
        const list = Array.isArray(res.data) ? res.data : [];
        setAgents(list);
        if (list.length > 0) setSelectedAgent(list[0]);
      } catch {
        // silently fail
      } finally {
        setLoading(false);
      }
    };
    fetchAgents();
  }, []);

  return (
    <AgentContext.Provider value={{ agents, selectedAgent, setSelectedAgent, loading }}>
      {children}
    </AgentContext.Provider>
  );
};
