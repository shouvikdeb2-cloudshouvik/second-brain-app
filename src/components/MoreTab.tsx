import React, { useState, useEffect, useRef } from 'react';
import { Habit, HabitLog, ReviewItem, NoteTemplate, UserPreferences, Note, Category } from '../types';
import { DatabaseState, syncDatabase, runKeepAlivePing } from '../utils/storage';
import { 
  Settings, Award, Heart, BookOpen, Share2, Folder, Layout, 
  Trash2, ShieldAlert, Sparkles, RefreshCw, Download, Upload, 
  MapPin, CheckSquare, Plus, Check, ChevronRight, ChevronLeft, Compass, Maximize2, 
  Grid, Calendar, Zap, AlertTriangle, Eye, ArrowLeft, ArrowUpRight,
  Clock, RotateCcw, ExternalLink, Flame, Trophy, TrendingUp, BarChart2,
  Send, Brain, User
} from 'lucide-react';

interface MoreTabProps {
  db: DatabaseState;
  setDb: React.Dispatch<React.SetStateAction<DatabaseState>>;
  preferences: UserPreferences;
  setPreferences: React.Dispatch<React.SetStateAction<UserPreferences>>;
  setActiveTab: (tab: string) => void;
  setSelectedNoteId: (id: string | null) => void;
  onToast: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

export default function MoreTab({
  db,
  setDb,
  preferences,
  setPreferences,
  setActiveTab,
  setSelectedNoteId,
  onToast
}: MoreTabProps) {
  const [activeSubTab, setActiveSubTab] = useState<'habits' | 'review' | 'graph' | 'templates' | 'settings' | 'ai'>('habits');

  // Ask AI state
  const [chatHistory, setChatHistory] = useState<{ role: 'user' | 'model'; text: string; timestamp: string }[]>([]);
  const [aiInput, setAiInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const suggestedPrompts = [
    "How has my mood been this week?",
    "Which of my habits are most consistent?",
    "Summarize my pending high priority tasks.",
    "What trends can you see in my journal entries?"
  ];

  const parseMarkdownText = (text: string) => {
    return text.split('\n').map((line, i) => {
      // Check if list item
      const isListItem = line.trim().startsWith('- ') || line.trim().startsWith('* ');
      let cleanLine = line;
      if (isListItem) {
        cleanLine = line.trim().substring(2);
      }

      // Parse bold text **text**
      const parts = [];
      let currentIndex = 0;
      const boldRegex = /\*\*([^*]+)\*\*/g;
      let match;

      while ((match = boldRegex.exec(cleanLine)) !== null) {
        const matchIndex = match.index;
        if (matchIndex > currentIndex) {
          parts.push(cleanLine.substring(currentIndex, matchIndex));
        }
        parts.push(<strong key={matchIndex} className="font-bold text-[#FFD60A]">{match[1]}</strong>);
        currentIndex = boldRegex.lastIndex;
      }

      if (currentIndex < cleanLine.length) {
        parts.push(cleanLine.substring(currentIndex));
      }

      if (isListItem) {
        return (
          <li key={i} className="list-disc ml-5 text-slate-200 text-xs my-1 pl-1 font-sans leading-relaxed">
            {parts.length > 0 ? parts : cleanLine}
          </li>
        );
      }

      if (line.trim() === '') {
        return <div key={i} className="h-2" />;
      }

      return (
        <p key={i} className="text-slate-200 text-xs my-1 font-sans leading-relaxed">
          {parts.length > 0 ? parts : cleanLine}
        </p>
      );
    });
  };

  const handleSendAiMessage = async (e?: React.FormEvent, customInput?: string) => {
    if (e) e.preventDefault();
    const promptToSend = (customInput || aiInput).trim();
    if (!promptToSend || aiLoading) return;

    const userMsg = {
      role: 'user' as const,
      text: promptToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setChatHistory(prev => [...prev, userMsg]);
    setAiInput('');
    setAiLoading(true);
    setAiError(null);

    try {
      // 1. Optimize database snapshot size to avoid token rate-limits (TPM) and fast payload processing.
      // Filter out deleted/archived notes, sort by most recent, and keep the top 15.
      const activeNotes = [...db.notes]
        .filter(note => !note.isDeleted && !note.isArchived)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 15);

      const sanitizedNotes = activeNotes.map(({ images, voiceNotes, sketchData, mindMap, subNotes, inlineChart, ...rest }) => ({
        ...rest,
        // Keep brief subnotes title and body if present, but compress it
        subNotes: (subNotes || []).map(s => ({ title: s.title, body: s.body })),
        voiceNotes: (voiceNotes || []).map(({ id, transcription, createdAt }) => ({
          id,
          transcription: transcription || '',
          createdAt
        }))
      }));

      // Sort journals by date/createdAt descending and slice to top 15.
      const activeJournals = [...db.journals]
        .sort((a, b) => new Date(b.date || b.createdAt).getTime() - new Date(a.date || a.createdAt).getTime())
        .slice(0, 15);

      const sanitizedJournals = activeJournals.map(({ images, voiceNotes, sketchData, mindMap, subNotes, inlineChart, ...rest }) => ({
        ...rest,
        subNotes: (subNotes || []).map(s => ({ title: s.title, body: s.body })),
        voiceNotes: (voiceNotes || []).map(({ id, transcription, createdAt }) => ({
          id,
          transcription: transcription || '',
          createdAt
        }))
      }));

      const contextSnapshot = {
        categories: db.categories,
        notes: sanitizedNotes,
        journals: sanitizedJournals,
        tasks: db.tasks,
        habits: db.habits,
        habitLogs: db.habitLogs,
        connections: db.connections
      };

      console.log("[Ask AI] Initiating API post to proxy. Optimized context payload size.");

      // 2. Fetch with robust automatic retry logic to handle temporary network/server restarts flawlessly
      const fetchWithRetry = async (url: string, options: any, maxRetries = 2) => {
        let lastError: any = null;
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
          try {
            const res = await fetch(url, options);
            if (res.status === 503 || res.status === 504) {
              console.warn(`[Ask AI] Received status ${res.status} on attempt ${attempt}. Retrying in ${attempt}s...`);
              await new Promise(resolve => setTimeout(resolve, attempt * 1000));
              continue;
            }
            return res;
          } catch (err: any) {
            console.warn(`[Ask AI] Connection attempt ${attempt} failed:`, err);
            lastError = err;
            if (attempt < maxRetries) {
              await new Promise(resolve => setTimeout(resolve, attempt * 1000));
            }
          }
        }
        throw lastError || new Error("Connection timed out. Please check your network connection or try again.");
      };

      const messages: { role: string; content: string }[] = [];
      messages.push({
        role: 'system',
        content: "You are a personal life assistant for this user. You have access to their complete personal data including journals, tasks, habits, habit logs, notes, and connections. Answer their questions based ONLY on this data. Reply in Hinglish (Hindi-English mix). Be direct, insightful, and helpful. If they ask about mood patterns, task progress, habit streaks, or any personal trend — analyze the data and give specific answers with dates and numbers."
      });

      chatHistory.forEach(msg => {
        messages.push({
          role: msg.role === 'model' ? 'assistant' : 'user',
          content: msg.text
        });
      });

      messages.push({
        role: 'user',
        content: `User Question: ${promptToSend}\n\n[USER PERSONAL DATA SNAPSHOT (Optimized Top 15 Entries)]\n${JSON.stringify(contextSnapshot, null, 2)}`
      });

      const apiKey = import.meta.env.VITE_GROQ_API_KEY;
      if (!apiKey) {
        throw new Error("VITE_GROQ_API_KEY is missing from environment variables.");
      }

      const response = await fetchWithRetry('https://api.groq.com/openai/v1/chat/completions', {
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

      if (!response.ok) {
        let errorMsg = `API returned status ${response.status}`;
        try {
          const errData = await response.json();
          if (errData?.error?.message) {
            errorMsg = errData.error.message;
          }
        } catch (_) {}
        throw new Error(errorMsg);
      }

      const data = await response.json();
      const replyText = data?.choices?.[0]?.message?.content;

      if (!replyText) {
        throw new Error('Received empty response from Gemini API.');
      }

      setChatHistory(prev => [...prev, {
        role: 'model' as const,
        text: replyText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }]);
    } catch (err: any) {
      console.error(err);
      setAiError(err.message || 'Network error occurred while fetching AI response.');
      onToast('AI session experienced a neural breakdown.', 'warning');
    } finally {
      setAiLoading(false);
    }
  };

  // Habit Tracker State
  const [habitName, setHabitName] = useState('');
  const [habitEmoji, setHabitEmoji] = useState('🧘');
  const [habitFreq, setHabitFreq] = useState<'daily' | 'weekly'>('daily');
  const [habitTarget, setHabitTarget] = useState('');
  const [habitsView, setHabitsView] = useState<'tracker' | 'report'>('tracker');

  // Spaced Repetition state
  const [reviewIndex, setReviewIndex] = useState(0);
  const [showReviewAnswer, setShowReviewAnswer] = useState(false);
  const [reviewSubTab, setReviewSubTab] = useState<'cards' | 'report'>('report'); // Default to 'report' so they see it instantly when they open Spaced Review
  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [reportDateOffset, setReportDateOffset] = useState<number>(0); // 0 = current day/week/month, -1 = previous, etc.

  // Graph state: Zoom and Pan
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 150, y: 150 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });

  // Settings sync state
  const [syncLoading, setSyncLoading] = useState(false);
  const [sUrl, setSUrl] = useState(preferences.supabaseUrl || '');
  const [sKey, setSKey] = useState(preferences.supabaseKey || '');
  const [pName, setPName] = useState(preferences.profileName || '');
  const [showSupaGuide, setShowSupaGuide] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  // File import ref
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Ask AI scroll to bottom ref and effect
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeSubTab === 'ai') {
      // Small timeout to ensure newly rendered nodes are fully painted
      const timer = setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 80);
      return () => clearTimeout(timer);
    }
  }, [chatHistory, aiLoading, activeSubTab]);

  // Seed standard pre-made starter habits
  const seedHabit = (name: string, emoji: string, freq: 'daily' | 'weekly', target: string) => {
    const newHabit: Habit = {
      id: 'h-' + Date.now() + '-' + Math.round(Math.random() * 1000),
      name,
      emoji,
      frequency: freq,
      target,
      createdAt: new Date().toISOString()
    };
    setDb(prev => ({
      ...prev,
      habits: [...prev.habits, newHabit]
    }));
    onToast(`"${name}" integrated into your neural routine!`, 'success');
  };

  // HABITS: Add Habit
  const handleAddHabit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!habitName.trim()) return;

    const newHabit: Habit = {
      id: 'h-' + Date.now(),
      name: habitName.trim(),
      emoji: habitEmoji,
      frequency: habitFreq,
      target: habitTarget.trim() || 'Once a day',
      createdAt: new Date().toISOString()
    };

    setDb(prev => ({
      ...prev,
      habits: [...prev.habits, newHabit]
    }));

    setHabitName('');
    setHabitTarget('');
    onToast('Identity habit integrated!', 'success');
  };

  // Helper to generate the last 7 days for visual tracker history
  const get7DayHistory = () => {
    const result = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      result.push(d);
    }
    return result;
  };

  const toggleHabitLog = (habitId: string, customDateStr?: string) => {
    const targetDateStr = customDateStr || new Date().toISOString().split('T')[0];
    setDb(prev => {
      const existingIdx = prev.habitLogs.findIndex(l => l.habitId === habitId && l.date === targetDateStr);
      let logs = [...prev.habitLogs];

      if (existingIdx !== -1) {
        // Toggle off
        logs.splice(existingIdx, 1);
      } else {
        // Log new
        logs.push({
          id: 'hl-' + Date.now() + '-' + Math.round(Math.random() * 10000),
          habitId,
          date: targetDateStr,
          completed: true,
          createdAt: new Date().toISOString()
        });
      }

      return { ...prev, habitLogs: logs };
    });
    onToast('Habit history updated!', 'success');
  };

  const deleteHabit = (id: string) => {
    setDb(prev => ({
      ...prev,
      habits: prev.habits.filter(h => h.id !== id),
      habitLogs: prev.habitLogs.filter(l => l.habitId !== id)
    }));
    onToast('Habit removed.', 'warning');
  };

  // Review helper
  const todayStr = new Date().toISOString().split('T')[0];
  const dueReviews = db.reviewItems.filter(r => r.nextReviewDate <= todayStr);

  const handleReviewAction = (action: 'got_it' | 'forgot') => {
    if (dueReviews.length === 0) return;
    const currentItem = dueReviews[reviewIndex];

    setDb(prev => {
      let items = [...prev.reviewItems];
      const idx = items.findIndex(r => r.id === currentItem.id);

      if (idx !== -1) {
        if (action === 'got_it') {
          // Progress interval days: 1 -> 3 -> 7 -> 14 -> 30 -> 90 -> mastered
          const curInterval = currentItem.intervalDays;
          let nextInterval = 3;
          if (curInterval === 1) nextInterval = 3;
          else if (curInterval === 3) nextInterval = 7;
          else if (curInterval === 7) nextInterval = 14;
          else if (curInterval === 14) nextInterval = 30;
          else if (curInterval === 30) nextInterval = 90;
          else nextInterval = 999; // Mastered

          const nextDate = new Date();
          nextDate.setDate(nextDate.getDate() + nextInterval);

          items[idx] = {
            ...currentItem,
            intervalDays: nextInterval,
            nextReviewDate: nextInterval === 999 ? '9999-12-31' : nextDate.toISOString().split('T')[0]
          };
        } else {
          // Forgot: reset to tomorrow
          const nextDate = new Date();
          nextDate.setDate(nextDate.getDate() + 1);

          items[idx] = {
            ...currentItem,
            intervalDays: 1,
            nextReviewDate: nextDate.toISOString().split('T')[0]
          };
        }
      }

      return { ...prev, reviewItems: items };
    });

    onToast(action === 'got_it' ? 'Cognitive interval extended!' : 'Review queued for tomorrow.', 'info');
    setShowReviewAnswer(false);
    
    // Shift index or reset
    if (reviewIndex >= dueReviews.length - 1) {
      setReviewIndex(0);
    }
  };

  // GRAPH: Calculate Node Coordinates & Connections
  // Let's lay out nodes in a clean concentric circle structure for beautiful, bug-free rendering
  const activeNotes = db.notes.filter(n => !n.isDeleted);
  const connections = db.connections;

  const getGraphData = () => {
    if (activeNotes.length === 0) {
      return { nodes: [], lines: [] };
    }
    const nodes = activeNotes.map((note, i) => {
      const angle = (i / activeNotes.length) * 2 * Math.PI;
      // alternate distance for a cool layered concentric bento circle look!
      const radius = i % 2 === 0 ? 110 : 180;
      return {
        id: note.id,
        title: note.title,
        x: Math.round(250 + radius * Math.cos(angle)),
        y: Math.round(250 + radius * Math.sin(angle)),
        categoryId: note.categoryId,
        connectionsCount: connections.filter(c => c.sourceNoteId === note.id || c.targetNoteId === note.id).length
      };
    });

    const lines = connections.map(conn => {
      const sourceNode = nodes.find(n => n.id === conn.sourceNoteId);
      const targetNode = nodes.find(n => n.id === conn.targetNoteId);
      return {
        id: conn.id,
        source: sourceNode,
        target: targetNode
      };
    }).filter(l => l.source && l.target);

    return { nodes, lines };
  };

  const graph = getGraphData();

  // Panning & touch handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    setIsPanning(true);
    setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isPanning) return;
    setPan({
      x: e.clientX - panStart.x,
      y: e.clientY - panStart.y
    });
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      setIsPanning(true);
      const touch = e.touches[0];
      setPanStart({ x: touch.clientX - pan.x, y: touch.clientY - pan.y });
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isPanning || e.touches.length !== 1) return;
    const touch = e.touches[0];
    setPan({
      x: touch.clientX - panStart.x,
      y: touch.clientY - panStart.y
    });
  };

  const handleMouseUpOrEnd = () => {
    setIsPanning(false);
  };

  const handleResetGraph = () => {
    setZoom(1);
    setPan({ x: 150, y: 150 });
    onToast('Mind matrix centered.', 'info');
  };

  // EXPORT: Trigger JSON download
  const stripHtml = (html: string) => {
    if (!html) return '';
    return html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<\/h[1-6]>/gi, '\n\n')
      .replace(/<li>/gi, '* ')
      .replace(/<\/li>/gi, '\n')
      .replace(/<[^>]+>/g, '') // remove remaining HTML tags
      .trim();
  };

  const compileAiReadableMarkdown = (data: any) => {
    const lines: string[] = [];

    lines.push(`# SECOND BRAIN KNOWLEDGE MAP & COGNITIVE SUMMARY`);
    lines.push(`Generated: ${new Date().toLocaleString()}`);
    lines.push(`Export Version: 1.1.0 (AI Optimized)`);
    lines.push(`\n---`);
    lines.push(`\n## 📝 COGNITIVE SYSTEM SUMMARY`);
    lines.push(`This dossier contains a full mental map of the user's second brain. It details categories, notes, daily logs (journals), active task matrices, habits, and inter-note connections. Analyze this systematically to answer user questions, synthesize concepts, identify cognitive patterns, or generate comprehensive reviews.`);
    
    // --- 1. CATEGORIES ---
    lines.push(`\n## 📁 TAXONOMY & CATEGORIES`);
    if (data.categories && data.categories.length > 0) {
      data.categories.forEach((cat: any) => {
        lines.push(`- **${cat.emoji || '📁'} ${cat.name}** (ID: \`${cat.id}\`)`);
        if (cat.description) lines.push(`  *Description:* ${cat.description}`);
        if (cat.parentId) lines.push(`  *Parent Category ID:* \`${cat.parentId}\``);
      });
    } else {
      lines.push(`No custom categories defined.`);
    }

    // --- 2. NOTES & KNOWLEDGE BASE ---
    lines.push(`\n## 📓 KNOWLEDGE MATRIX (NOTES)`);
    const activeNotes = (data.notes || []).filter((n: any) => !n.isDeleted && !n.isArchived);
    if (activeNotes.length > 0) {
      // Group notes by category
      const notesByCat: { [key: string]: any[] } = {};
      activeNotes.forEach((note: any) => {
        const catId = note.categoryId || 'uncategorized';
        if (!notesByCat[catId]) notesByCat[catId] = [];
        notesByCat[catId].push(note);
      });

      Object.entries(notesByCat).forEach(([catId, catNotes]) => {
        const catObj = (data.categories || []).find((c: any) => c.id === catId);
        const catName = catObj ? `${catObj.emoji || '📁'} ${catObj.name}` : 'Uncategorized';
        lines.push(`\n### Category: ${catName}`);
        
        catNotes.forEach((note: any) => {
          lines.push(`\n#### Note: ${note.title}`);
          lines.push(`- **ID:** \`${note.id}\``);
          if (note.tags && note.tags.length > 0) lines.push(`- **Tags:** ${note.tags.map((t: string) => `#${t}`).join(', ')}`);
          lines.push(`- **Created:** ${note.createdAt}`);
          lines.push(`- **Last Modified:** ${note.updatedAt}`);
          
          if (note.body) {
            lines.push(`- **Content:**`);
            const cleanBody = stripHtml(note.body);
            lines.push(cleanBody.split('\n').map(l => `  > ${l}`).join('\n'));
          }

          // Subnotes
          if (note.subNotes && note.subNotes.length > 0) {
            lines.push(`- **Sub-notes / Details:**`);
            const renderSubNotesRecursive = (subList: any[], indent: string) => {
              subList.forEach((sn: any) => {
                lines.push(`${indent}- **${sn.title}**: ${stripHtml(sn.body)}`);
                if (sn.subNotes && sn.subNotes.length > 0) {
                  renderSubNotesRecursive(sn.subNotes, indent + '  ');
                }
              });
            };
            renderSubNotesRecursive(note.subNotes, '  ');
          }

          // Mindmap
          if (note.mindMap && note.mindMap.nodes && note.mindMap.nodes.length > 0) {
            lines.push(`- **Associated Mind Map Nodes:**`);
            note.mindMap.nodes.forEach((node: any) => {
              lines.push(`  * [Node] ${node.label} ${node.parentId ? `(Child of: ${node.parentId})` : ''}`);
            });
          }

          // Inline Chart
          if (note.inlineChart) {
            const chart = note.inlineChart;
            lines.push(`- **Embedded Chart ("${chart.title}", Type: ${chart.type}):**`);
            if (chart.data && chart.data.length > 0) {
              chart.data.forEach((dp: any) => {
                lines.push(`  * ${dp.label}: ${dp.value}`);
              });
            }
          }
        });
      });
    } else {
      lines.push(`No active notes found.`);
    }

    // --- 3. DAILY JOURNALS & LOGS ---
    lines.push(`\n## 📓 DAILY LOGS & JOURNALS`);
    if (data.journals && data.journals.length > 0) {
      // Sort chronologically (descending)
      const sortedJournals = [...data.journals].sort((a: any, b: any) => b.date.localeCompare(a.date));
      sortedJournals.forEach((j: any) => {
        const moodEmojis: { [key: string]: string } = {
          sad: '😢 Sad',
          neutral: '😐 Neutral',
          good: '🙂 Good',
          happy: '😀 Happy',
          amazing: '⚡ Amazing'
        };
        lines.push(`\n### Journal Entry: ${j.date} — ${j.title || 'Untitled Entry'}`);
        lines.push(`- **Mood:** ${moodEmojis[j.mood] || j.mood || 'Not logged'}`);
        lines.push(`- **Created:** ${j.createdAt}`);
        
        if (j.body) {
          lines.push(`- **Reflections & Thoughts:**`);
          lines.push(stripHtml(j.body).split('\n').map(l => `  > ${l}`).join('\n'));
        }

        if (j.keyPoints && j.keyPoints.length > 0) {
          lines.push(`- **Key Points / Bullet Highlights:**`);
          j.keyPoints.forEach((pt: string) => {
            if (pt.trim()) lines.push(`  * ${pt}`);
          });
        }

        if (j.learnings) {
          lines.push(`- **Core Highlights / Learnings:**`);
          lines.push(`  > ${stripHtml(j.learnings)}`);
        }
      });
    } else {
      lines.push(`No journal entries logged yet.`);
    }

    // --- 4. IDENTITY & HABITS ---
    lines.push(`\n## 🌱 HABITS & ROUTINES`);
    if (data.habits && data.habits.length > 0) {
      data.habits.forEach((h: any) => {
        lines.push(`- **${h.emoji || '🌱'} ${h.name}**`);
        lines.push(`  *Frequency:* ${h.frequency} | *Target:* ${h.target}`);
        
        // Log completions
        const logs = (data.habitLogs || []).filter((log: any) => log.habitId === h.id && log.completed);
        lines.push(`  *Completions registered:* ${logs.length} times`);
        if (logs.length > 0) {
          const dates = logs.map((l: any) => l.date).sort();
          lines.push(`  *Completion Dates:* ${dates.join(', ')}`);
        }
      });
    } else {
      lines.push(`No habits established.`);
    }

    // --- 5. TASK MATRIX ---
    lines.push(`\n## 📋 ACTIVE TASK MATRIX`);
    if (data.tasks && data.tasks.length > 0) {
      const activeTasks = data.tasks.filter((t: any) => !t.isCompleted);
      const completedTasks = data.tasks.filter((t: any) => t.isCompleted);

      lines.push(`\n### Pending Tasks (${activeTasks.length}):`);
      if (activeTasks.length > 0) {
        activeTasks.forEach((t: any) => {
          lines.push(`- [ ] **${t.title}** [Priority: ${t.priority.toUpperCase()}] (Category: ${t.subcategory || 'General'})`);
          if (t.description) lines.push(`  *Details:* ${t.description}`);
          if (t.dueInfo) {
            const info = [];
            if (t.dueInfo.timeStart) info.push(`Start: ${t.dueInfo.timeStart}`);
            if (t.dueInfo.timeEnd) info.push(`End: ${t.dueInfo.timeEnd}`);
            if (t.dueInfo.repeatDays && t.dueInfo.repeatDays.length > 0) {
              const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
              info.push(`Repeat on: ${t.dueInfo.repeatDays.map((d: number) => dayNames[d]).join(', ')}`);
            }
            if (info.length > 0) lines.push(`  *Schedule:* ${info.join(' | ')}`);
          }
        });
      } else {
        lines.push(`*All tasks completed!*`);
      }

      lines.push(`\n### Completed Tasks (${completedTasks.length}):`);
      if (completedTasks.length > 0) {
        completedTasks.slice(-10).forEach((t: any) => {
          lines.push(`- [x] **${t.title}** (Completed at: ${t.completedAt || t.updatedAt})`);
        });
      } else {
        lines.push(`*No completed tasks yet.*`);
      }
    } else {
      lines.push(`No tasks created.`);
    }

    // --- 6. CONNECTIONS & RELATIONSHIPS ---
    lines.push(`\n## 🧠 SEMANTIC CONNECTIONS (MIND GRAPH)`);
    if (data.connections && data.connections.length > 0 && data.notes) {
      data.connections.forEach((conn: any) => {
        const source = data.notes.find((n: any) => n.id === conn.sourceNoteId);
        const target = data.notes.find((n: any) => n.id === conn.targetNoteId);
        if (source && target) {
          lines.push(`- **"${source.title}"** connects to **"${target.title}"**`);
        }
      });
    } else {
      lines.push(`No custom inter-note links created.`);
    }

    // --- 7. QUICK CAPTURES ---
    lines.push(`\n## ⚡ QUICK CAPTURES`);
    if (data.quickCaptures && data.quickCaptures.length > 0) {
      data.quickCaptures.forEach((qc: any) => {
        lines.push(`- **[Captured on ${qc.createdAt || 'N/A'}]**: ${qc.content}`);
      });
    } else {
      lines.push(`No quick captures recorded.`);
    }

    // --- 8. HOURLY PRODUCTIVITY LOGS ---
    lines.push(`\n## ⏱️ HOURLY PRODUCTIVITY LOGS`);
    if (data.hourLogs && data.hourLogs.length > 0) {
      data.hourLogs.forEach((hl: any) => {
        const statusEmoji = hl.status === 'productive' ? '🟢 Productive' : hl.status === 'waste' ? '🔴 Waste' : '🟡 Neutral';
        lines.push(`- **${hl.date} Hour ${hl.hour}:00** — ${statusEmoji}`);
      });
    } else {
      lines.push(`No hourly logs recorded.`);
    }

    return lines.join('\n');
  };

  const triggerExport = () => {
    // Sanitizing images and voice binary references while preserving transcriptions
    const sanitizedNotes = db.notes.map(({ images, voiceNotes, ...rest }) => ({
      ...rest,
      images: [],
      voiceNotes: (voiceNotes || []).map(({ id, transcription, createdAt }) => ({
        id,
        transcription: transcription || '',
        createdAt
      }))
    }));

    const sanitizedJournals = db.journals.map(({ images, voiceNotes, ...rest }) => ({
      ...rest,
      images: [],
      voiceNotes: (voiceNotes || []).map(({ id, transcription, createdAt }) => ({
        id,
        transcription: transcription || '',
        createdAt
      }))
    }));

    const exportData = {
      export_date: new Date().toISOString(),
      version: '1.1.0',
      README_FOR_AI: "This file is a high-fidelity system backup from the user's Second Brain application. It has been specifically configured to be read, analyzed, and processed by any Large Language Model or AI Assistant. It contains a standard JSON-compatible schema of all data under root-level properties, plus a comprehensive, pre-compiled semantic summary in Markdown under the 'AI_READABLE_SUMMARY_MD' property. You can analyze this summary directly to gain an immediate A-Z understanding of the user's categories, notes, daily logs, tasks, and habits.",
      AI_READABLE_SUMMARY_MD: compileAiReadableMarkdown({
        categories: db.categories,
        notes: sanitizedNotes,
        journals: sanitizedJournals,
        tasks: db.tasks,
        habits: db.habits,
        habitLogs: db.habitLogs,
        tags: db.tags,
        connections: db.connections,
        templates: db.templates,
        reviewItems: db.reviewItems,
        quickCaptures: db.quickCaptures,
        hourLogs: db.hourLogs
      }),
      categories: db.categories,
      notes: sanitizedNotes,
      journals: sanitizedJournals,
      tasks: db.tasks,
      habits: db.habits,
      habitLogs: db.habitLogs,
      tags: db.tags,
      connections: db.connections,
      templates: db.templates,
      reviewItems: db.reviewItems,
      quickCaptures: db.quickCaptures || [],
      hourLogs: db.hourLogs || []
    };

    try {
      const jsonString = JSON.stringify(exportData, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', url);
      downloadAnchor.setAttribute('download', `second_brain_backup_${new Date().toISOString().split('T')[0]}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      URL.revokeObjectURL(url);
      onToast('Database JSON backup downloaded successfully.', 'success');
    } catch (err) {
      console.error(err);
      onToast('Failed to generate export file.', 'warning');
    }
  };

  // IMPORT: Trigger JSON File upload
  const triggerImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const text = evt.target?.result as string;
        const imported = JSON.parse(text);

        // Intelligently extract database properties, supporting both direct wrapped and nested structures
        let data = imported;
        if (imported.db && typeof imported.db === 'object') {
          data = imported.db;
        } else if (imported.database && typeof imported.database === 'object') {
          data = imported.database;
        }

        // Validate basic integrity
        const categories = Array.isArray(data.categories) ? data.categories : [];
        const notes = Array.isArray(data.notes) ? data.notes : [];
        const journals = Array.isArray(data.journals) ? data.journals : [];
        const tasks = Array.isArray(data.tasks) ? data.tasks : [];

        if (categories.length === 0 && notes.length === 0 && journals.length === 0 && tasks.length === 0) {
          throw new Error('Incompatible or empty database format.');
        }

        setDb({
          categories,
          notes,
          journals,
          tasks,
          habits: Array.isArray(data.habits) ? data.habits : [],
          habitLogs: Array.isArray(data.habitLogs) ? data.habitLogs : [],
          tags: Array.isArray(data.tags) ? data.tags : [],
          connections: Array.isArray(data.connections) ? data.connections : [],
          templates: Array.isArray(data.templates) ? data.templates : [],
          reviewItems: Array.isArray(data.reviewItems) ? data.reviewItems : [],
          quickCaptures: Array.isArray(data.quickCaptures) ? data.quickCaptures : [],
          hourLogs: Array.isArray(data.hourLogs) ? data.hourLogs : []
        });

        onToast('Full database schema restored perfectly!', 'success');
      } catch (err) {
        console.error(err);
        onToast('Error parsing file: Make sure it is a valid, uncorrupted Second Brain JSON.', 'warning');
      }
    };
    reader.readAsText(file);
  };

  // Sync / Keep alive
  const handleSavePreferences = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: UserPreferences = {
      ...preferences,
      supabaseUrl: sUrl.trim(),
      supabaseKey: sKey.trim(),
      profileName: pName.trim()
    };
    setPreferences(updated);
    onToast('Preferences and Credentials preserved!', 'success');
  };

  const handleForceSync = async () => {
    setSyncLoading(true);
    const result = await syncDatabase(preferences, db);
    setSyncLoading(false);

    if (result.success) {
      if (result.mergedDb) {
        setDb(result.mergedDb);
      }
      onToast(result.message, 'success');
    } else {
      onToast(result.message, 'warning');
    }
  };

  const clearLocalDatabase = () => {
    const confirm = window.confirm('Are you absolutely sure you want to clear your local database? All unsaved thoughts will be wiped permanently unless synced.');
    if (confirm) {
      localStorage.removeItem('second_brain_db');
      onToast('Local cache wiped. Reloading app.', 'warning');
      setTimeout(() => window.location.reload(), 1500);
    }
  };

  // --- HABIT REPORT & ANALYTICS CALCULATIONS ---
  // 1. Weekly timeline helpers
  const last7DaysList = get7DayHistory();
  const last7DaysStrList = last7DaysList.map(d => d.toISOString().split('T')[0]);

  // Last 30 days list helper
  const getLast30DaysList = () => {
    const result = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      result.push(d);
    }
    return result;
  };
  const last30DaysList = getLast30DaysList();

  // Prior week list helper (for trend computation)
  const getPrior7DaysList = () => {
    const result = [];
    for (let i = 13; i >= 7; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      result.push(d);
    }
    return result;
  };
  const prior7DaysList = getPrior7DaysList();

  // Active habit ids
  const activeHabitIds = db.habits.map(h => h.id);

  // 2. Summary stats
  const totalHabitsCount = db.habits.length;
  const totalAllTimeLogsCount = db.habitLogs.filter(l => activeHabitIds.includes(l.habitId)).length;

  // Streak calculations
  const getOverallHabitStreak = () => {
    const activeLogs = db.habitLogs.filter(l => activeHabitIds.includes(l.habitId));
    const uniqueDates = Array.from(new Set(activeLogs.map(l => l.date))).sort();
    if (uniqueDates.length === 0) return 0;
    
    const todayStr = new Date().toISOString().split('T')[0];
    const yesterdayStr = new Date(Date.now() - 86400000).toISOString().split('T')[0];
    
    if (!uniqueDates.includes(todayStr) && !uniqueDates.includes(yesterdayStr)) {
      return 0;
    }
    
    let currentCheckStr = uniqueDates.includes(todayStr) ? todayStr : yesterdayStr;
    let streak = 0;
    while (uniqueDates.includes(currentCheckStr)) {
      streak++;
      const prevDate = new Date(new Date(currentCheckStr).getTime() - 86400000);
      currentCheckStr = prevDate.toISOString().split('T')[0];
    }
    return streak;
  };
  const overallHabitStreak = getOverallHabitStreak();

  // Weekly consistency percentage
  const totalLogsLast7 = db.habitLogs.filter(l => 
    activeHabitIds.includes(l.habitId) && last7DaysStrList.includes(l.date)
  ).length;
  const possibleLogsLast7 = totalHabitsCount * 7;
  const overallConsistencyRate = possibleLogsLast7 > 0 
    ? Math.round((totalLogsLast7 / possibleLogsLast7) * 100) 
    : 0;

  // Best habit helper
  const getBestHabitObj = () => {
    if (totalHabitsCount === 0) return null;
    let bestH: Habit | null = null;
    let bestRate = -1;
    let bestStreak = -1;

    db.habits.forEach(h => {
      const logs = db.habitLogs.filter(l => l.habitId === h.id).map(l => l.date);
      const completedCount = last7DaysList.filter(d => logs.includes(d.toISOString().split('T')[0])).length;
      const rate = Math.round((completedCount / 7) * 100);

      // compute streak
      let hStreak = 0;
      const yesterdayStr = new Date(Date.now() - 86400000).toISOString().split('T')[0];
      const todayStr = new Date().toISOString().split('T')[0];
      const startStr = logs.includes(todayStr) ? todayStr : (logs.includes(yesterdayStr) ? yesterdayStr : null);
      if (startStr) {
        let check = startStr;
        while (logs.includes(check)) {
          hStreak++;
          check = new Date(new Date(check).getTime() - 86400000).toISOString().split('T')[0];
        }
      }

      if (rate > bestRate || (rate === bestRate && hStreak > bestStreak)) {
        bestRate = rate;
        bestStreak = hStreak;
        bestH = h;
      }
    });

    return bestH ? { ...(bestH as Habit), rate: bestRate, streak: bestStreak } : null;
  };
  const bestHabit = getBestHabitObj();

  // 3. Last 7 Days Daily Breakdown (For bar chart rendering)
  const last7DaysBreakdown = last7DaysList.map(d => {
    const dateStr = d.toISOString().split('T')[0];
    const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
    const dayNum = d.getDate();
    const completedCount = db.habitLogs.filter(l => 
      activeHabitIds.includes(l.habitId) && l.date === dateStr
    ).length;
    const rate = totalHabitsCount > 0 
      ? Math.round((completedCount / totalHabitsCount) * 100) 
      : 0;
    return {
      dateStr,
      dayName,
      dayNum,
      completed: completedCount,
      total: totalHabitsCount,
      rate
    };
  });

  // 4. Achievement Unlock calculation
  const achievements = [
    {
      id: 'first-habit-checkin',
      title: 'Neural Spark',
      description: 'Registered your first checked-in habit. Mental wiring initiated.',
      emoji: '⚡',
      isUnlocked: totalAllTimeLogsCount > 0,
      condition: 'Log at least 1 habit completion'
    },
    {
      id: 'seven-day-streak',
      title: '7-Day Warrior',
      description: 'Maintained an overall active habit streak of 7 or more days.',
      emoji: '🔥',
      isUnlocked: overallHabitStreak >= 7,
      condition: 'Maintain a 7-day overall streak'
    },
    {
      id: 'consistency-master',
      title: 'Consistency Sentinel',
      description: 'Achieved a cumulative weekly consistency rate of 80% or greater.',
      emoji: '🛡️',
      isUnlocked: overallConsistencyRate >= 80 && totalHabitsCount > 0,
      condition: 'Achieve 80%+ weekly consistency'
    },
    {
      id: 'identity-sculptor',
      title: 'Identity Architect',
      description: 'Active routine composed of 3 or more concurrent identity habits.',
      emoji: '🏆',
      isUnlocked: totalHabitsCount >= 3,
      condition: 'Forge 3 or more active habits'
    },
    {
      id: 'perfect-synapse',
      title: 'Perfect Day',
      description: 'Completed 100% of active habits on any single day within the last 14 days.',
      emoji: '🧠',
      isUnlocked: (() => {
        if (totalHabitsCount === 0) return false;
        // check each of the last 14 days
        for (let i = 0; i < 14; i++) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          const dateStr = d.toISOString().split('T')[0];
          const completedCount = db.habitLogs.filter(l => 
            activeHabitIds.includes(l.habitId) && l.date === dateStr
          ).length;
          if (completedCount === totalHabitsCount) return true;
        }
        return false;
      })(),
      condition: 'Complete all habits on a single day'
    }
  ];

  const isAi = activeSubTab === 'ai';

  return (
    <div className={`flex flex-col lg:grid lg:grid-cols-12 gap-5 lg:gap-6 ${
      isAi 
        ? 'h-[calc(100vh-140px)] sm:h-[calc(100vh-160px)] overflow-hidden pb-4 sm:pb-6' 
        : 'h-auto lg:h-[calc(100vh-140px)] overflow-visible lg:overflow-hidden pb-20 lg:pb-24'
    } animate-fade-in`} id="more-tab-container">
      
      {/* Mobile Horizontal Sub-Tab Bar (Only visible on mobile/tablet) */}
      <div className="flex lg:hidden overflow-x-auto gap-2 pb-2 no-scrollbar select-none shrink-0" id="more-mobile-tabs">
        {[
          { id: 'habits', label: 'Habits', icon: CheckSquare },
          { id: 'ai', label: 'Ask AI', icon: Sparkles },
          { id: 'review', label: `Review (${dueReviews.length})`, icon: BookOpen },
          { id: 'graph', label: 'Connections', icon: Compass },
          { id: 'templates', label: 'Templates', icon: Layout },
          { id: 'settings', label: 'Settings', icon: Settings },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab(tab.id as any)}
              className={`flex items-center space-x-1.5 px-4 py-2.5 rounded-xl text-xs font-mono font-bold transition-all shrink-0 cursor-pointer border ${
                isActive 
                  ? 'bg-[#242212] text-[#FFD60A] border-[#FFD60A]/40 shadow-[0_0_12px_rgba(255,214,10,0.1)]' 
                  : 'bg-[#1C2128] text-[#8B949E] border-[#30363D] hover:bg-[#1C2128] hover:text-slate-200'
              }`}
            >
              <Icon size={13} className={tab.id === 'ai' ? 'text-[#FFD60A]' : ''} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Left Column: Sub Tabs Sidebar (3/12 width) - Hidden on mobile, flex on desktop */}
      <div className="hidden lg:flex lg:col-span-3 bg-[#161B22] border border-[#30363D] rounded-2xl p-4 flex-col justify-between h-full" id="more-sidebar">
        <div className="space-y-1.5">
          <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block mb-2 px-1">Cognitive Drawers</span>
          
          <button
            onClick={() => setActiveSubTab('habits')}
            className={`w-full text-left px-4 py-2.5 rounded-xl text-xs font-mono font-bold flex items-center space-x-3 transition-colors cursor-pointer ${activeSubTab === 'habits' ? 'bg-[#242212] text-[#FFD60A] border border-[#FFD60A]/20' : 'text-[#8B949E] hover:bg-[#1C2128]'}`}
          >
            <CheckSquare size={14} />
            <span>Habit Tracker</span>
          </button>

          <button
            onClick={() => setActiveSubTab('ai')}
            className={`w-full text-left px-4 py-2.5 rounded-xl text-xs font-mono font-bold flex items-center space-x-3 transition-colors cursor-pointer ${activeSubTab === 'ai' ? 'bg-[#242212] text-[#FFD60A] border border-[#FFD60A]/20' : 'text-[#8B949E] hover:bg-[#1C2128]'}`}
          >
            <Sparkles size={14} className="text-[#FFD60A]" />
            <span>Ask AI Assistant</span>
          </button>

          <button
            onClick={() => setActiveSubTab('review')}
            className={`w-full text-left px-4 py-2.5 rounded-xl text-xs font-mono font-bold flex items-center space-x-3 transition-colors cursor-pointer ${activeSubTab === 'review' ? 'bg-[#242212] text-[#FFD60A] border border-[#FFD60A]/20' : 'text-[#8B949E] hover:bg-[#1C2128]'}`}
          >
            <BookOpen size={14} />
            <span>Spaced Review ({dueReviews.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab('graph')}
            className={`w-full text-left px-4 py-2.5 rounded-xl text-xs font-mono font-bold flex items-center space-x-3 transition-colors cursor-pointer ${activeSubTab === 'graph' ? 'bg-[#242212] text-[#FFD60A] border border-[#FFD60A]/20' : 'text-[#8B949E] hover:bg-[#1C2128]'}`}
          >
            <Compass size={14} />
            <span>Mind Connections</span>
          </button>

          <button
            onClick={() => setActiveSubTab('templates')}
            className={`w-full text-left px-4 py-2.5 rounded-xl text-xs font-mono font-bold flex items-center space-x-3 transition-colors cursor-pointer ${activeSubTab === 'templates' ? 'bg-[#242212] text-[#FFD60A] border border-[#FFD60A]/20' : 'text-[#8B949E] hover:bg-[#1C2128]'}`}
          >
            <Layout size={14} />
            <span>Note Templates</span>
          </button>

          <button
            onClick={() => setActiveSubTab('settings')}
            className={`w-full text-left px-4 py-2.5 rounded-xl text-xs font-mono font-bold flex items-center space-x-3 transition-colors cursor-pointer ${activeSubTab === 'settings' ? 'bg-[#242212] text-[#FFD60A] border border-[#FFD60A]/20' : 'text-[#8B949E] hover:bg-[#1C2128]'}`}
          >
            <Settings size={14} />
            <span>Cloud & Settings</span>
          </button>
        </div>

        {/* Profile Card */}
        <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-3 flex items-center space-x-3">
          <div className="w-9 h-9 rounded-full bg-[#242212] border border-[#FFD60A] flex items-center justify-center text-xs font-bold text-[#FFD60A]">
            {preferences.profileName.substring(0,2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-slate-200 truncate">{preferences.profileName}</h4>
            <span className="text-[9px] font-mono text-[#8B949E]">Brain Verified</span>
          </div>
        </div>
      </div>

      {/* Right Column: Display Panel (9/12 width) - Takes remaining space and scrolls */}
      <div className={`lg:col-span-9 flex-1 bg-transparent sm:bg-[#161B22] border-none sm:border border-[#30363D] rounded-2xl p-0 sm:p-5 ${
        isAi 
          ? 'h-full overflow-hidden' 
          : 'h-auto lg:h-full overflow-visible lg:overflow-y-auto'
      } scrollbar-none sm:scrollbar-thin`} id="more-workspace">
        
        {/* HABITS VIEW */}
        {activeSubTab === 'habits' && (
          <div className="space-y-6">
            <div className="border-b border-[#30363D] pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-100 font-sans">Identity-Based Habits</h2>
                <p className="text-xs text-[#8B949E] mt-0.5">Recurring actions that sculpt neuro-structures.</p>
              </div>

              {/* View Switcher Segmented Control */}
              <div className="flex bg-[#1C2128] p-1 rounded-xl border border-[#30363D]/60 self-start sm:self-auto shrink-0 select-none">
                <button
                  type="button"
                  onClick={() => setHabitsView('tracker')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    habitsView === 'tracker'
                      ? 'bg-[#242212] text-[#FFD60A] border border-[#FFD60A]/20'
                      : 'text-[#8B949E] hover:text-slate-200'
                  }`}
                >
                  <CheckSquare size={13} />
                  <span>Tracker</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHabitsView('report')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    habitsView === 'report'
                      ? 'bg-[#242212] text-[#FFD60A] border border-[#FFD60A]/20'
                      : 'text-[#8B949E] hover:text-slate-200'
                  }`}
                  id="habit-report-btn"
                >
                  <BarChart2 size={13} />
                  <span>Report & Analytics</span>
                </button>
              </div>
            </div>

            {habitsView === 'tracker' ? (
              <>
                {/* Habit Form */}
                <form onSubmit={handleAddHabit} className="bg-[#1C2128] border border-[#30363D] p-4 rounded-xl flex flex-col gap-3.5 md:grid md:grid-cols-4 md:gap-4 md:items-end">
                  <div className="grid grid-cols-2 gap-3 md:col-span-1 md:block">
                    <div>
                      <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Emoji</label>
                      <select
                        value={habitEmoji}
                        onChange={(e) => setHabitEmoji(e.target.value)}
                        className="w-full bg-[#161B22] border border-[#30363D] rounded-lg p-2 text-xs text-slate-200 cursor-pointer h-9"
                      >
                        <option>🧘</option><option>📚</option><option>🏃</option><option>✍️</option><option>🥦</option><option>💧</option><option>🧠</option><option>💻</option><option>💪</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Frequency</label>
                      <select
                        value={habitFreq}
                        onChange={(e) => setHabitFreq(e.target.value as any)}
                        className="w-full bg-[#161B22] border border-[#30363D] rounded-lg p-2 text-xs text-slate-200 cursor-pointer h-9"
                      >
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                      </select>
                    </div>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Habit Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Read 30 min, Morning walk"
                      value={habitName}
                      onChange={(e) => setHabitName(e.target.value)}
                      className="w-full bg-[#161B22] border border-[#30363D] rounded-lg p-2 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A] h-9"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    className="bg-[#FFD60A] text-[#0D1117] font-bold h-9 rounded-lg text-xs font-mono hover:bg-[#FFD60A]/90 cursor-pointer active:scale-95 transition-transform"
                  >
                    + Forge Habit
                  </button>
                </form>

                {/* Habits List */}
                <div className="space-y-4">
                  {db.habits.length === 0 ? (
                    <div className="bg-[#1C2128] border border-[#30363D] rounded-2xl p-6 sm:p-8 text-center space-y-5 animate-fade-in">
                      <div className="w-12 h-12 rounded-2xl bg-[#242212] border border-[#FFD60A]/40 flex items-center justify-center text-2xl mx-auto shadow-md">
                        🌱
                      </div>
                      <div className="space-y-1.5">
                        <h3 className="font-bold text-slate-100 text-sm">Forge Your Identity Habits</h3>
                        <p className="text-xs text-[#8B949E] max-w-sm mx-auto leading-relaxed">
                          "We are what we repeatedly do. Excellence, then, is not an act, but a habit." Choose a neural routine below to boot your cognitive stack:
                        </p>
                      </div>

                      {/* Seed Starter Deck */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-md mx-auto pt-2">
                        {[
                          { name: 'Diaphragmatic Breath', emoji: '🧘', freq: 'daily' as const, target: '10 min daily session' },
                          { name: 'Deep Work Block', emoji: '💻', freq: 'daily' as const, target: '90m flow block' },
                          { name: 'Read Key Chapters', emoji: '📚', freq: 'daily' as const, target: '15 mins reading' },
                          { name: 'Metabolic Activity', emoji: '🏃', freq: 'daily' as const, target: '20 min brisk run' },
                          { name: 'Hydration Protocol', emoji: '💧', freq: 'daily' as const, target: '2.5 Liters Water' },
                          { name: 'Mental Archive Review', emoji: '🧠', freq: 'daily' as const, target: 'Spaced repetition cards' }
                        ].map((item, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => seedHabit(item.name, item.emoji, item.freq, item.target)}
                            className="bg-[#161B22] border border-[#30363D] hover:border-[#FFD60A]/40 rounded-xl p-3 text-left transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer flex items-center gap-3 group"
                          >
                            <span className="text-xl bg-[#1C2128] w-8 h-8 rounded-lg flex items-center justify-center border border-[#30363D]">
                              {item.emoji}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] font-bold text-slate-200 truncate group-hover:text-[#FFD60A]">{item.name}</p>
                              <p className="text-[9px] font-mono text-[#8B949E] uppercase tracking-wider">{item.freq}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    db.habits.map(habit => {
                      const todayStr = new Date().toISOString().split('T')[0];
                      const completedToday = db.habitLogs.some(l => l.habitId === habit.id && l.date === todayStr);
                      
                      // Calculate streaks
                      const logs = db.habitLogs.filter(l => l.habitId === habit.id).map(l => l.date).sort();
                      let currentStreak = 0;
                      const yesterdayStr = new Date(Date.now() - 86400000).toISOString().split('T')[0];
                      const startCheckDate = logs.includes(todayStr) ? todayStr : (logs.includes(yesterdayStr) ? yesterdayStr : null);
                      
                      if (startCheckDate) {
                        let check = startCheckDate;
                        while (logs.includes(check)) {
                          currentStreak++;
                          check = new Date(new Date(check).getTime() - 86400000).toISOString().split('T')[0];
                        }
                      }

                      // Calculate last 7 days consistency rate
                      const last7 = get7DayHistory();
                      const completedInLast7Days = last7.filter(d => 
                        db.habitLogs.some(l => l.habitId === habit.id && l.date === d.toISOString().split('T')[0])
                      ).length;
                      const successRate = Math.round((completedInLast7Days / 7) * 100);

                      return (
                        <div key={habit.id} className="bg-[#1C2128] border border-[#30363D] p-4 rounded-xl flex flex-col justify-between hover:border-[#FFD60A]/10 transition-all gap-4">
                          
                          {/* Top Row: Info and Quick Button */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-center space-x-3">
                              <span className="text-xl w-9 h-9 rounded-xl bg-[#161B22] border border-[#30363D] flex items-center justify-center shrink-0">
                                {habit.emoji}
                              </span>
                              <div className="min-w-0">
                                <h4 className="font-bold text-xs text-slate-200 truncate">{habit.name}</h4>
                                <div className="flex items-center gap-2 mt-0.5">
                                  <span className="text-[10px] font-mono text-[#8B949E]">
                                    Streak: <strong className="text-[#FFD60A]">{currentStreak} days</strong>
                                  </span>
                                  <span className="text-[#30363D] font-mono text-[9px]">•</span>
                                  <span className="text-[10px] font-mono text-[#8B949E]">
                                    Consistency: <strong className="text-[#3FB950]">{successRate}%</strong>
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-end space-x-2 shrink-0">
                              <button
                                onClick={() => toggleHabitLog(habit.id)}
                                className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-[10px] font-mono font-bold border transition-colors cursor-pointer text-center ${
                                  completedToday
                                    ? 'bg-[#1C2D21] border-[#3FB950] text-[#3FB950]'
                                    : 'bg-transparent border-[#30363D] text-[#8B949E] hover:border-[#FFD60A]'
                                }`}
                              >
                                {completedToday ? '✓ Done Today' : 'Mark Check-In'}
                              </button>
                              <button 
                                onClick={() => deleteHabit(habit.id)} 
                                className="text-[#8B949E] hover:text-[#F85149] p-1.5 hover:bg-[#161B22] rounded-lg transition-colors cursor-pointer"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>

                          {/* Bottom Row: Last 7 Days Interactive Row */}
                          <div className="pt-3 border-t border-[#30363D]/40 space-y-3">
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-[8px] font-mono text-[#8B949E] uppercase tracking-wider">
                                <span>Weekly Logs (Tap to toggle)</span>
                                <span className="text-slate-300 font-bold">{completedInLast7Days} / 7 Days ({successRate}%)</span>
                              </div>
                              {/* Progress bar */}
                              <div className="w-full bg-[#161B22] rounded-full h-1 overflow-hidden border border-[#30363D]/30">
                                <div 
                                  className="bg-gradient-to-r from-[#FFD60A] to-[#3FB950] h-full rounded-full transition-all duration-500 ease-out" 
                                  style={{ width: `${(completedInLast7Days / 7) * 100}%` }}
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-7 gap-1.5">
                              {last7.map(date => {
                                const dateStr = date.toISOString().split('T')[0];
                                const isCompleted = db.habitLogs.some(l => l.habitId === habit.id && l.date === dateStr);
                                const isToday = dateStr === todayStr;
                                const dayLetter = date.toLocaleDateString('en-US', { weekday: 'narrow' });
                                const dayNum = date.getDate();

                                return (
                                  <button
                                    key={dateStr}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleHabitLog(habit.id, dateStr);
                                    }}
                                    className={`flex flex-col items-center gap-1 py-1 px-0.5 rounded-lg transition-all cursor-pointer select-none group border active:scale-[0.85] ${
                                      isToday 
                                        ? 'bg-[#FFD60A]/5 border-[#FFD60A]/30' 
                                        : 'bg-[#161B22]/40 border-transparent hover:border-[#30363D]'
                                    }`}
                                  >
                                    <span className={`text-[8px] font-mono ${isToday ? 'text-[#FFD60A] font-bold' : 'text-[#8B949E] group-hover:text-slate-200'}`}>
                                      {dayLetter}
                                    </span>
                                    <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-mono font-bold transition-all border ${
                                      isCompleted 
                                        ? 'bg-[#1C2D21] border-[#3FB950] text-[#3FB950]' 
                                        : 'bg-[#161B22] border-[#30363D] text-[#8B949E] group-hover:border-[#FFD60A]'
                                    }`}>
                                      {isCompleted ? '✓' : dayNum}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              /* HABIT ANALYTICS REPORT VIEW */
              <div className="space-y-6 animate-fade-in" id="habit-analytics-view">
                {/* 1. Summary Cards Row */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Card 1: Consistency */}
                  <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-4 flex flex-col justify-between">
                    <div>
                      <span className="text-[10px] font-mono text-[#8B949E] uppercase block tracking-wider">Weekly Consistency</span>
                      <p className="text-2xl font-bold text-[#3FB950] mt-1.5">{overallConsistencyRate}%</p>
                    </div>
                    <div className="mt-3.5 flex items-center gap-1.5 text-[10px] font-mono text-[#8B949E]">
                      <TrendingUp size={12} className="text-[#3FB950]" />
                      <span>{totalLogsLast7} logs in last 7 days</span>
                    </div>
                  </div>

                  {/* Card 2: Streak */}
                  <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-4 flex flex-col justify-between">
                    <div>
                      <span className="text-[10px] font-mono text-[#8B949E] uppercase block tracking-wider">Neural Streak</span>
                      <p className="text-2xl font-bold text-[#FFD60A] mt-1.5 flex items-center gap-1.5">
                        {overallHabitStreak} <span className="text-base text-[#8B949E]">Days</span>
                      </p>
                    </div>
                    <div className="mt-3.5 flex items-center gap-1.5 text-[10px] font-mono text-[#8B949E]">
                      <Flame size={12} className="text-[#FFD60A]" />
                      <span>Active overall daily chain</span>
                    </div>
                  </div>

                  {/* Card 3: Best Habit */}
                  <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-4 flex flex-col justify-between">
                    <div>
                      <span className="text-[10px] font-mono text-[#8B949E] uppercase block tracking-wider">Top Performer</span>
                      {bestHabit ? (
                        <p className="text-sm font-bold text-slate-100 mt-1.5 truncate">
                          {bestHabit.emoji} {bestHabit.name}
                        </p>
                      ) : (
                        <p className="text-xs text-[#8B949E] mt-1.5">No habits logged yet</p>
                      )}
                    </div>
                    <div className="mt-3.5 text-[10px] font-mono text-[#8B949E]">
                      {bestHabit ? (
                        <span className="text-[#FFD60A] font-bold">{bestHabit.rate}% consistency rate</span>
                      ) : (
                        <span>Create a habit to view stats</span>
                      )}
                    </div>
                  </div>

                  {/* Card 4: All-Time Completions */}
                  <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-4 flex flex-col justify-between">
                    <div>
                      <span className="text-[10px] font-mono text-[#8B949E] uppercase block tracking-wider">Total Check-Ins</span>
                      <p className="text-2xl font-bold text-slate-200 mt-1.5">{totalAllTimeLogsCount}</p>
                    </div>
                    <div className="mt-3.5 flex items-center gap-1.5 text-[10px] font-mono text-[#8B949E]">
                      <Trophy size={12} className="text-[#FFD60A]" />
                      <span>All-time routine sessions</span>
                    </div>
                  </div>
                </div>

                {/* 2. Chart Section & Guide */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                  {/* Daily Completion Rates - Custom Column Bar Chart */}
                  <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-4 lg:col-span-2">
                    <h3 className="text-xs font-bold font-mono text-slate-200 uppercase tracking-wider mb-4">Weekly Synapse Activation Graph</h3>
                    
                    {totalHabitsCount === 0 ? (
                      <div className="h-44 flex flex-col items-center justify-center text-xs font-mono text-[#8B949E]">
                        Forge active habits to populate charts.
                      </div>
                    ) : (
                      <div className="flex flex-col justify-between h-44">
                        <div className="flex items-end justify-around h-32 border-b border-[#30363D] pb-1">
                          {last7DaysBreakdown.map(day => (
                            <div key={day.dateStr} className="flex flex-col items-center group relative w-10">
                              {/* Hover Tooltip */}
                              <div className="absolute bottom-full mb-2 bg-[#161B22] border border-[#30363D] px-2 py-1 rounded text-[9px] font-mono text-slate-100 opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-200 z-50 shadow-xl whitespace-nowrap">
                                {day.completed} / {day.total} Done ({day.rate}%)
                              </div>
                              {/* Bar Container */}
                              <div className="w-5 bg-[#161B22]/60 rounded-t-md h-24 flex items-end overflow-hidden border border-[#30363D]/40">
                                <div 
                                  className="w-full bg-[#FFD60A] hover:bg-[#FFD60A]/90 transition-all duration-500 rounded-t-sm"
                                  style={{ height: `${day.rate}%` }}
                                />
                              </div>
                              <span className="text-[10px] font-mono text-slate-400 mt-2">{day.dayName}</span>
                            </div>
                          ))}
                        </div>
                        <div className="flex justify-between items-center text-[10px] font-mono text-[#8B949E] mt-2 px-1">
                          <span>Last 7 Days (Today: {new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })})</span>
                          <span>Max 100% Activation Cap</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Neural Guide Info */}
                  <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-4 flex flex-col justify-between">
                    <div className="space-y-2">
                      <span className="text-[10px] font-mono text-[#FFD60A] uppercase tracking-wider font-bold block">Neural Sculptor Guide</span>
                      <p className="text-xs text-[#8B949E] leading-relaxed">
                        Identity habits are the structural blueprints of your brain. By repeatedly checking off actions, you strengthen synapses, making focus effortless.
                      </p>
                      <p className="text-xs text-[#8B949E] leading-relaxed">
                        Aim for an overall consistency rate of <strong className="text-[#3FB950]">80%+</strong> to lock in routines permanently.
                      </p>
                    </div>
                    <div className="pt-3 border-t border-[#30363D]/40 text-[10px] font-mono text-[#8B949E] flex items-center justify-between">
                      <span>Sync Routine:</span>
                      <span className="text-[#3FB950] font-bold">100% Local Durable</span>
                    </div>
                  </div>
                </div>

                {/* 3. Deep-dive Habits Report */}
                <div className="space-y-4">
                  <div className="border-b border-[#30363D]/60 pb-1">
                    <h3 className="text-xs font-bold font-mono text-slate-200 uppercase tracking-wider">Synapse Deep-Dive (Habit Breakdown)</h3>
                  </div>

                  {db.habits.length === 0 ? (
                    <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-8 text-center text-xs font-mono text-[#8B949E]">
                      No habits registered to analyze. Swap to Tracker to add your first neural routine!
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {db.habits.map(habit => {
                        const logs = db.habitLogs.filter(l => l.habitId === habit.id).map(l => l.date);
                        
                        // Total logs
                        const totalLogs = logs.length;

                        // Streak
                        let currentStreak = 0;
                        const yesterdayStr = new Date(Date.now() - 86400000).toISOString().split('T')[0];
                        const todayStr = new Date().toISOString().split('T')[0];
                        const startStr = logs.includes(todayStr) ? todayStr : (logs.includes(yesterdayStr) ? yesterdayStr : null);
                        if (startStr) {
                          let check = startStr;
                          while (logs.includes(check)) {
                            currentStreak++;
                            check = new Date(new Date(check).getTime() - 86400000).toISOString().split('T')[0];
                          }
                        }

                        // Max Streak calculation
                        const getMaxStreak = () => {
                          const sortedUniqueDates = Array.from(new Set(logs)).sort();
                          if (sortedUniqueDates.length === 0) return 0;
                          
                          let maxS = 0;
                          let currentS = 0;
                          let prevTime = 0;

                          sortedUniqueDates.forEach(dStr => {
                            const dTime = new Date(dStr).getTime();
                            if (prevTime === 0) {
                              currentS = 1;
                            } else {
                              const diffDays = Math.round((dTime - prevTime) / 86400000);
                              if (diffDays === 1) {
                                currentS++;
                              } else if (diffDays > 1) {
                                maxS = Math.max(maxS, currentS);
                                currentS = 1;
                              }
                            }
                            prevTime = dTime;
                          });
                          return Math.max(maxS, currentS);
                        };
                        const maxStreak = getMaxStreak();

                        // Weekly rates
                        const completed7 = last7DaysList.filter(d => logs.includes(d.toISOString().split('T')[0])).length;
                        const rate7 = Math.round((completed7 / 7) * 100);

                        const completedPrior7 = prior7DaysList.filter(d => logs.includes(d.toISOString().split('T')[0])).length;
                        const ratePrior7 = Math.round((completedPrior7 / 7) * 100);

                        // Trend
                        const trend = rate7 > ratePrior7 ? 'up' : (rate7 < ratePrior7 ? 'down' : 'neutral');

                        // 30 Days Rate
                        const completed30 = last30DaysList.filter(d => logs.includes(d.toISOString().split('T')[0])).length;
                        const rate30 = Math.round((completed30 / 30) * 100);

                        // Generate last 14 days list for heatmap
                        const getLast14DaysList = () => {
                          const list = [];
                          for (let i = 13; i >= 0; i--) {
                            const d = new Date();
                            d.setDate(d.getDate() - i);
                            list.push(d);
                          }
                          return list;
                        };
                        const last14Days = getLast14DaysList();

                        return (
                          <div key={habit.id} className="bg-[#1C2128] border border-[#30363D] rounded-xl p-4 space-y-3.5 hover:border-[#FFD60A]/10 transition-all">
                            {/* Title & info */}
                            <div className="flex items-center justify-between border-b border-[#30363D]/40 pb-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-8 h-8 rounded-lg bg-[#161B22] border border-[#30363D] flex items-center justify-center shrink-0">
                                  {habit.emoji}
                                </span>
                                <div className="min-w-0">
                                  <h4 className="font-bold text-xs text-slate-200 truncate">{habit.name}</h4>
                                  <span className="text-[9px] font-mono text-[#8B949E] uppercase tracking-wider">{habit.frequency}</span>
                                </div>
                              </div>
                              
                              {/* Trend Badge */}
                              <div className="shrink-0">
                                {trend === 'up' && (
                                  <span className="bg-[#3FB950]/10 border border-[#3FB950]/20 text-[#3FB950] font-mono text-[8px] font-bold px-2 py-0.5 rounded-full">
                                    ▲ GROWTH
                                  </span>
                                )}
                                {trend === 'down' && (
                                  <span className="bg-[#F85149]/10 border border-[#F85149]/20 text-[#F85149] font-mono text-[8px] font-bold px-2 py-0.5 rounded-full">
                                    ▼ DECLINE
                                  </span>
                                )}
                                {trend === 'neutral' && (
                                  <span className="bg-[#30363D] border border-transparent text-[#8B949E] font-mono text-[8px] font-bold px-2 py-0.5 rounded-full">
                                    STABLE
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Metrics Grid */}
                            <div className="grid grid-cols-3 gap-2 text-center">
                              <div className="bg-[#161B22]/40 rounded-lg p-2 border border-[#30363D]/40">
                                <span className="text-[8px] font-mono text-[#8B949E] uppercase block">Weekly rate</span>
                                <span className="text-xs font-bold font-mono text-slate-100 block mt-0.5">{rate7}%</span>
                              </div>
                              <div className="bg-[#161B22]/40 rounded-lg p-2 border border-[#30363D]/40">
                                <span className="text-[8px] font-mono text-[#8B949E] uppercase block">Monthly rate</span>
                                <span className="text-xs font-bold font-mono text-slate-100 block mt-0.5">{rate30}%</span>
                              </div>
                              <div className="bg-[#161B22]/40 rounded-lg p-2 border border-[#30363D]/40">
                                <span className="text-[8px] font-mono text-[#8B949E] uppercase block">Max Streak</span>
                                <span className="text-xs font-bold font-mono text-[#FFD60A] block mt-0.5">{maxStreak}d</span>
                              </div>
                            </div>

                            {/* 14-Day Micro Heatmap */}
                            <div className="space-y-1.5 pt-1">
                              <div className="flex justify-between items-center text-[8px] font-mono text-[#8B949E] uppercase">
                                <span>14-Day Synapse Trail</span>
                                <span>Total: {totalLogs} completions</span>
                              </div>
                              <div className="flex gap-1 justify-between">
                                {last14Days.map(date => {
                                  const dateStr = date.toISOString().split('T')[0];
                                  const isCompleted = logs.includes(dateStr);
                                  const dayName = date.toLocaleDateString('en-US', { weekday: 'narrow' });

                                  return (
                                    <div 
                                      key={dateStr} 
                                      className="flex-1 flex flex-col items-center gap-1 group relative cursor-pointer"
                                    >
                                      {/* Micro tooltip */}
                                      <div className="absolute bottom-full mb-1 bg-[#161B22] border border-[#30363D] px-1.5 py-0.5 rounded text-[8px] font-mono text-slate-200 opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity whitespace-nowrap z-50 shadow-md">
                                        {date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: {isCompleted ? '✓ Done' : '○ Missed'}
                                      </div>
                                      <div className={`w-3.5 h-3.5 rounded-full flex items-center justify-center transition-all ${
                                        isCompleted 
                                          ? 'bg-[#1C2D21] border border-[#3FB950] text-[#3FB950]' 
                                          : 'bg-[#161B22] border border-[#30363D]/60'
                                      }`}>
                                        <span className="text-[6px] font-extrabold uppercase font-mono scale-[0.8]">
                                          {isCompleted ? '✓' : dayName}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 4. Achievements Block */}
                <div className="space-y-4 pt-2">
                  <div className="border-b border-[#30363D]/60 pb-1">
                    <h3 className="text-xs font-bold font-mono text-slate-200 uppercase tracking-wider">Cognitive Synapse Badges</h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                    {achievements.map(badge => (
                      <div 
                        key={badge.id}
                        className={`border rounded-xl p-3 flex flex-col justify-between transition-all duration-300 relative overflow-hidden ${
                          badge.isUnlocked
                            ? 'bg-[#242212]/30 border-[#FFD60A]/40 shadow-[0_0_8px_rgba(255,214,10,0.03)]'
                            : 'bg-[#1C2128]/50 border-[#30363D]/40 opacity-55'
                        }`}
                      >
                        {badge.isUnlocked && (
                          <div className="absolute top-0 right-0 w-8 h-8 bg-gradient-to-tr from-transparent to-[#FFD60A]/10 rounded-bl-3xl pointer-events-none" />
                        )}

                        <div>
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xl">{badge.emoji}</span>
                            {badge.isUnlocked ? (
                              <span className="text-[7px] font-mono font-bold text-[#FFD60A] tracking-widest uppercase bg-[#FFD60A]/10 px-1.5 py-0.5 rounded-md">UNLOCKED</span>
                            ) : (
                              <span className="text-[7px] font-mono font-bold text-[#8B949E] tracking-widest uppercase bg-[#30363D]/40 px-1.5 py-0.5 rounded-md">LOCKED</span>
                            )}
                          </div>
                          <h4 className="font-bold text-[11px] text-slate-200 mt-2 line-clamp-1">{badge.title}</h4>
                          <p className="text-[9px] text-[#8B949E] mt-1 leading-relaxed line-clamp-3">{badge.description}</p>
                        </div>
                        
                        <div className="mt-3 pt-2 border-t border-[#30363D]/30">
                          <span className="text-[8px] font-mono text-[#8B949E] block uppercase tracking-wider">Condition:</span>
                          <span className="text-[9px] font-mono text-slate-300 block font-bold truncate mt-0.5">{badge.condition}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

              </div>
            )}
          </div>
        )}

        {/* REVIEW VIEW */}
        {activeSubTab === 'review' && (() => {
          // Date helpers
          const getLocalDateStringFromDate = (d: Date) => {
            const yyyy = d.getFullYear();
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const dd = String(d.getDate()).padStart(2, '0');
            return `${yyyy}-${mm}-${dd}`;
          };

          const getReportDate = () => {
            const d = new Date();
            d.setDate(d.getDate() + reportDateOffset);
            return getLocalDateStringFromDate(d);
          };

          const reportDateStr = getReportDate();
          const dailyLogs = (db.hourLogs || []).filter(log => log.date === reportDateStr);

          // Week calculations
          const getWeekRange = () => {
            const today = new Date();
            const startOfWeek = new Date(today.setDate(today.getDate() - today.getDay() + (reportDateOffset * 7)));
            startOfWeek.setHours(0,0,0,0);
            
            const endOfWeek = new Date(startOfWeek);
            endOfWeek.setDate(endOfWeek.getDate() + 6);
            endOfWeek.setHours(23,59,59,999);
            
            return { startOfWeek, endOfWeek };
          };

          const { startOfWeek, endOfWeek } = getWeekRange();
          const weekDates: string[] = [];
          for (let i = 0; i < 7; i++) {
            const d = new Date(startOfWeek);
            d.setDate(d.getDate() + i);
            weekDates.push(getLocalDateStringFromDate(d));
          }
          const weeklyLogs = (db.hourLogs || []).filter(log => weekDates.includes(log.date));

          // Month calculations
          const getMonthRange = () => {
            const today = new Date();
            const year = today.getFullYear();
            const month = today.getMonth() + reportDateOffset;
            const startOfMonth = new Date(year, month, 1);
            const endOfMonth = new Date(year, month + 1, 0);
            return { startOfMonth, endOfMonth };
          };

          const { startOfMonth, endOfMonth } = getMonthRange();
          const monthlyLogs = (db.hourLogs || []).filter(log => {
            const logDateObj = new Date(log.date + 'T12:00:00');
            return logDateObj >= startOfMonth && logDateObj <= endOfMonth;
          });

          return (
            <div className="space-y-6 animate-fade-in" id="review-subtab-container">
              
              {/* Sub-navigation for Review tab */}
              <div className="flex border-b border-[#30363D] pb-3 justify-between items-start sm:items-center gap-4 flex-col sm:flex-row">
                <div>
                  <h2 className="text-base font-bold text-slate-100 font-sans">
                    {reviewSubTab === 'cards' ? 'Active Spaced Repetition Review' : 'Hourly Focus Clock Reports'}
                  </h2>
                  <p className="text-xs text-[#8B949E] mt-0.5">
                    {reviewSubTab === 'cards' 
                      ? 'Flashcard repetition intervals designed to solidify memory retention.' 
                      : 'Systematic daily, weekly, and monthly evaluation of your logged focus blocks.'}
                  </p>
                </div>
                <div className="flex bg-[#1C2128] border border-[#30363D] p-1 rounded-xl shrink-0">
                  <button
                    onClick={() => {
                      setReviewSubTab('report');
                      setReportDateOffset(0);
                    }}
                    className={`px-3 py-1.5 text-[10px] font-mono font-bold rounded-lg transition-all cursor-pointer ${
                      reviewSubTab === 'report' ? 'bg-[#242212] text-[#FFD60A] border border-[#FFD60A]/20' : 'text-[#8B949E] hover:text-slate-200'
                    }`}
                  >
                    Hourly Reports
                  </button>
                  <button
                    onClick={() => setReviewSubTab('cards')}
                    className={`px-3 py-1.5 text-[10px] font-mono font-bold rounded-lg transition-all cursor-pointer ${
                      reviewSubTab === 'cards' ? 'bg-[#242212] text-[#FFD60A] border border-[#FFD60A]/20' : 'text-[#8B949E] hover:text-slate-200'
                    }`}
                  >
                    Cards ({dueReviews.length})
                  </button>
                </div>
              </div>

              {/* Hourly Report Navigator */}
              {reviewSubTab === 'report' && (
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-[#1C2128]/50 border border-[#30363D]/60 p-4 rounded-2xl">
                  
                  {/* Daily, Weekly, Monthly Toggles */}
                  <div className="flex bg-[#0D1117] p-1 border border-[#30363D] rounded-xl">
                    {(['daily', 'weekly', 'monthly'] as const).map(p => (
                      <button
                        key={p}
                        onClick={() => {
                          setReportPeriod(p);
                          setReportDateOffset(0);
                        }}
                        className={`px-3 py-1.5 text-[10px] font-mono font-bold rounded-lg uppercase tracking-wider transition-all cursor-pointer ${
                          reportPeriod === p ? 'bg-[#FFD60A] text-[#0D1117]' : 'text-[#8B949E] hover:text-slate-200'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>

                  {/* Date Navigator */}
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => setReportDateOffset(prev => prev - 1)}
                      className="p-1.5 bg-[#0D1117] border border-[#30363D] rounded-lg text-[#8B949E] hover:text-slate-100 hover:border-[#FFD60A] transition-colors cursor-pointer"
                      title="Previous Period"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    
                    <span className="text-xs font-mono font-bold text-slate-200 bg-[#0D1117] px-3 py-1.5 rounded-lg border border-[#30363D] min-w-[150px] text-center">
                      {(() => {
                        if (reportPeriod === 'daily') {
                          return new Date(reportDateStr + 'T12:00:00').toLocaleDateString(undefined, {
                            weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
                          });
                        } else if (reportPeriod === 'weekly') {
                          const startStr = startOfWeek.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                          const endStr = endOfWeek.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
                          return `${startStr} - ${endStr}`;
                        } else {
                          return startOfMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
                        }
                      })()}
                    </span>

                    <button
                      onClick={() => setReportDateOffset(prev => prev + 1)}
                      className="p-1.5 bg-[#0D1117] border border-[#30363D] rounded-lg text-[#8B949E] hover:text-slate-100 hover:border-[#FFD60A] transition-colors cursor-pointer"
                      title="Next Period"
                    >
                      <ChevronRight size={14} />
                    </button>

                    {reportDateOffset !== 0 && (
                      <button
                        onClick={() => setReportDateOffset(0)}
                        className="px-2 py-1.5 text-[9px] font-mono font-bold bg-[#FFD60A]/10 text-[#FFD60A] border border-[#FFD60A]/20 rounded-lg hover:bg-[#FFD60A]/20 transition-all cursor-pointer active:scale-95"
                      >
                        Reset
                      </button>
                    )}
                  </div>

                </div>
              )}

              {/* REPORT: DAILY PANEL */}
              {reviewSubTab === 'report' && reportPeriod === 'daily' && (
                <div className="space-y-6 animate-fade-in">
                  {dailyLogs.length === 0 ? (
                    <div className="bg-[#1C2128]/40 border border-[#30363D]/50 rounded-2xl p-8 text-center space-y-3">
                      <Clock size={32} className="text-[#8B949E]/70 mx-auto animate-pulse" />
                      <h3 className="font-bold text-slate-300 text-sm">No Focus Logs for this Day</h3>
                      <p className="text-xs text-[#8B949E] max-w-sm mx-auto leading-relaxed">
                        You haven't logged any hours on this date. Head over to the **Home** dashboard to log your productivity hour-by-hour!
                      </p>
                    </div>
                  ) : (
                    (() => {
                      const prodCount = dailyLogs.filter(l => l.status === 'productive').length;
                      const neutCount = dailyLogs.filter(l => l.status === 'neutral').length;
                      const wasteCount = dailyLogs.filter(l => l.status === 'waste').length;
                      const total = dailyLogs.length;

                      const prodPercent = Math.round((prodCount / total) * 100);
                      const neutPercent = Math.round((neutCount / total) * 100);
                      const wastePercent = Math.round((wasteCount / total) * 100);

                      const sortedDailyLogs = [...dailyLogs].sort((a, b) => a.hour - b.hour);

                      return (
                        <div className="space-y-6">
                          
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-4 flex flex-col justify-between">
                              <span className="text-[10px] font-mono uppercase text-[#8B949E] font-bold">Evaluated Blocks</span>
                              <span className="text-xl font-bold font-mono text-slate-200 mt-2">{total} / 24 <span className="text-xs text-[#8B949E] font-normal">hrs</span></span>
                            </div>
                            
                            <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-4 flex flex-col justify-between">
                              <span className="text-[10px] font-mono uppercase text-emerald-400 font-bold">Productivity Rating</span>
                              <span className="text-xl font-bold font-mono text-emerald-400 mt-2">{prodPercent}%</span>
                            </div>

                            <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-4 flex flex-col justify-between">
                              <span className="text-[10px] font-mono uppercase text-rose-400 font-bold">Time Waste Ratio</span>
                              <span className="text-xl font-bold font-mono text-rose-400 mt-2">{wastePercent}%</span>
                            </div>
                          </div>

                          <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-3">
                            <h4 className="text-xs font-mono font-bold text-slate-300">Daily Balance Sheet</h4>
                            <div className="w-full h-3 rounded-full overflow-hidden flex bg-[#1C2128]">
                              <div className="bg-emerald-500 h-full transition-all" style={{ width: `${prodPercent}%` }} />
                              <div className="bg-amber-500 h-full transition-all" style={{ width: `${neutPercent}%` }} />
                              <div className="bg-rose-500 h-full transition-all" style={{ width: `${wastePercent}%` }} />
                            </div>
                            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[10px] font-mono text-[#8B949E]">
                              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-emerald-500 rounded-xs" /> Productive ({prodCount}h • {prodPercent}%)</span>
                              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-amber-500 rounded-xs" /> Neutral ({neutCount}h • {neutPercent}%)</span>
                              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-rose-500 rounded-xs" /> Time Waste ({wasteCount}h • {wastePercent}%)</span>
                            </div>
                          </div>

                          <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4">
                            <h4 className="text-xs font-mono font-bold text-slate-300 border-b border-[#30363D] pb-2">Timeline Matrix</h4>
                            <div className="space-y-2.5 max-h-[350px] overflow-y-auto pr-1 scrollbar-thin">
                              {sortedDailyLogs.map((log) => {
                                const formatHour = (hr: number) => {
                                  const ampm = hr >= 12 ? 'PM' : 'AM';
                                  const displayHour = hr % 12 === 0 ? 12 : hr % 12;
                                  return `${displayHour}:00 ${ampm}`;
                                };
                                const rangeStr = `${formatHour(log.hour)} - ${formatHour((log.hour + 1) % 24)}`;

                                return (
                                  <div key={log.id} className="flex items-center justify-between p-3 bg-[#1C2128] border border-[#30363D]/70 rounded-xl gap-2">
                                    <div className="flex items-center space-x-3 min-w-0">
                                      <Clock size={14} className="text-[#8B949E] shrink-0" />
                                      <span className="text-xs font-mono font-bold text-slate-200 truncate">{rangeStr}</span>
                                    </div>
                                    
                                    <div className="shrink-0">
                                      {log.status === 'productive' ? (
                                        <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wide whitespace-nowrap inline-flex items-center gap-1">
                                          <span className="text-[12px] leading-none shrink-0">🟢</span>
                                          <span>Productive</span>
                                        </span>
                                      ) : log.status === 'neutral' ? (
                                        <span className="bg-amber-500/10 text-amber-400 border border-amber-500/20 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wide whitespace-nowrap inline-flex items-center gap-1">
                                          <span className="text-[12px] leading-none shrink-0">🟡</span>
                                          <span>Neutral</span>
                                        </span>
                                      ) : (
                                        <span className="bg-rose-500/10 text-rose-400 border border-rose-500/20 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wide whitespace-nowrap inline-flex items-center gap-1">
                                          <span className="text-[12px] leading-none shrink-0">🔴</span>
                                          <span>Waste</span>
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                        </div>
                      );
                    })()
                  )}
                </div>
              )}

              {/* REPORT: WEEKLY PANEL */}
              {reviewSubTab === 'report' && reportPeriod === 'weekly' && (
                <div className="space-y-6 animate-fade-in">
                  {weeklyLogs.length === 0 ? (
                    <div className="bg-[#1C2128]/40 border border-[#30363D]/50 rounded-2xl p-8 text-center space-y-3">
                      <Clock size={32} className="text-[#8B949E]/70 mx-auto animate-pulse" />
                      <h3 className="font-bold text-slate-300 text-sm">No Focus Logs for this Week</h3>
                      <p className="text-xs text-[#8B949E] max-w-sm mx-auto leading-relaxed">
                        You haven't logged any hours during this week. Open the **Home** dashboard daily to record your hourly focus slots!
                      </p>
                    </div>
                  ) : (
                    (() => {
                      const prodCount = weeklyLogs.filter(l => l.status === 'productive').length;
                      const neutCount = weeklyLogs.filter(l => l.status === 'neutral').length;
                      const wasteCount = weeklyLogs.filter(l => l.status === 'waste').length;
                      const total = weeklyLogs.length;

                      const prodPercent = Math.round((prodCount / total) * 100);
                      const neutPercent = Math.round((neutCount / total) * 100);
                      const wastePercent = Math.round((wasteCount / total) * 100);

                      const daysOfWeekName = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
                      const dailyData = weekDates.map((dateStr, idx) => {
                        const dateLogs = weeklyLogs.filter(l => l.date === dateStr);
                        const dayProd = dateLogs.filter(l => l.status === 'productive').length;
                        const dayNeut = dateLogs.filter(l => l.status === 'neutral').length;
                        const dayWaste = dateLogs.filter(l => l.status === 'waste').length;
                        return {
                          dateStr,
                          dayName: daysOfWeekName[idx],
                          logsCount: dateLogs.length,
                          productive: dayProd,
                          neutral: dayNeut,
                          waste: dayWaste,
                          prodPercent: dateLogs.length > 0 ? Math.round((dayProd / dateLogs.length) * 100) : 0
                        };
                      });

                      return (
                        <div className="space-y-6">
                          
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-4 flex flex-col justify-between">
                              <span className="text-[10px] font-mono uppercase text-[#8B949E] font-bold">Total Hours Logged</span>
                              <span className="text-xl font-bold font-mono text-slate-200 mt-2">{total} <span className="text-xs text-[#8B949E] font-normal">hrs total</span></span>
                            </div>
                            
                            <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-4 flex flex-col justify-between">
                              <span className="text-[10px] font-mono uppercase text-emerald-400 font-bold">Weekly Focus Index</span>
                              <span className="text-xl font-bold font-mono text-emerald-400 mt-2">{prodPercent}%</span>
                            </div>

                            <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-4 flex flex-col justify-between">
                              <span className="text-[10px] font-mono uppercase text-rose-400 font-bold">Time Leakage Ratio</span>
                              <span className="text-xl font-bold font-mono text-rose-400 mt-2">{wastePercent}%</span>
                            </div>
                          </div>

                          <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4">
                            <h4 className="text-xs font-mono font-bold text-slate-300 border-b border-[#30363D] pb-2">Weekly Daily-Breakdown Grid</h4>
                            <div className="space-y-3">
                              {dailyData.map((day) => {
                                return (
                                  <div key={day.dateStr} className="p-3 bg-[#1C2128] border border-[#30363D]/60 rounded-xl space-y-2">
                                    <div className="flex justify-between items-center">
                                      <div>
                                        <span className="text-xs font-bold text-slate-200">{day.dayName}</span>
                                        <span className="text-[10px] font-mono text-[#8B949E] ml-2">({day.dateStr})</span>
                                      </div>
                                      <div className="text-[10px] font-mono text-slate-300">
                                        {day.logsCount > 0 ? (
                                          <span>{day.logsCount} hrs logged • <strong className="text-emerald-400">{day.prodPercent}% Focus</strong></span>
                                        ) : (
                                          <span className="text-[#8B949E]/70 italic">No evaluations logged</span>
                                        )}
                                      </div>
                                    </div>

                                    {day.logsCount > 0 && (
                                      <div className="space-y-1.5">
                                        <div className="w-full h-1.5 bg-[#0D1117] rounded-full overflow-hidden flex">
                                          <div className="bg-emerald-500 h-full" style={{ width: `${(day.productive / day.logsCount) * 100}%` }} />
                                          <div className="bg-amber-500 h-full" style={{ width: `${(day.neutral / day.logsCount) * 100}%` }} />
                                          <div className="bg-rose-500 h-full" style={{ width: `${(day.waste / day.logsCount) * 100}%` }} />
                                        </div>
                                        <div className="flex items-center justify-between text-[9px] font-mono text-[#8B949E]">
                                          <span className="text-emerald-400">Prod: {day.productive}h</span>
                                          <span className="text-amber-400">Neut: {day.neutral}h</span>
                                          <span className="text-rose-400">Waste: {day.waste}h</span>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                        </div>
                      );
                    })()
                  )}
                </div>
              )}

              {/* REPORT: MONTHLY PANEL */}
              {reviewSubTab === 'report' && reportPeriod === 'monthly' && (
                <div className="space-y-6 animate-fade-in">
                  {monthlyLogs.length === 0 ? (
                    <div className="bg-[#1C2128]/40 border border-[#30363D]/50 rounded-2xl p-8 text-center space-y-3">
                      <Clock size={32} className="text-[#8B949E]/70 mx-auto animate-pulse" />
                      <h3 className="font-bold text-slate-300 text-sm">No Focus Logs for this Month</h3>
                      <p className="text-xs text-[#8B949E] max-w-sm mx-auto leading-relaxed">
                        You haven't logged any hours during this month. Fill in your Focus Clock daily to populate monthly intelligence!
                      </p>
                    </div>
                  ) : (
                    (() => {
                      const prodCount = monthlyLogs.filter(l => l.status === 'productive').length;
                      const neutCount = monthlyLogs.filter(l => l.status === 'neutral').length;
                      const wasteCount = monthlyLogs.filter(l => l.status === 'waste').length;
                      const total = monthlyLogs.length;

                      const prodPercent = Math.round((prodCount / total) * 100);
                      const neutPercent = Math.round((neutCount / total) * 100);
                      const wastePercent = Math.round((wasteCount / total) * 100);

                      const daysInMonth: Date[] = [];
                      const firstDay = new Date(startOfMonth);
                      while (firstDay <= endOfMonth) {
                        daysInMonth.push(new Date(firstDay));
                        firstDay.setDate(firstDay.getDate() + 1);
                      }

                      return (
                        <div className="space-y-6">
                          
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-4 flex flex-col justify-between">
                              <span className="text-[10px] font-mono uppercase text-[#8B949E] font-bold">Monthly Volume</span>
                              <span className="text-xl font-bold font-mono text-slate-200 mt-2">{total} <span className="text-xs text-[#8B949E] font-normal">hrs total</span></span>
                            </div>
                            
                            <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-4 flex flex-col justify-between">
                              <span className="text-[10px] font-mono uppercase text-emerald-400 font-bold">Monthly Index</span>
                              <span className="text-xl font-bold font-mono text-emerald-400 mt-2">{prodPercent}%</span>
                            </div>

                            <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-4 flex flex-col justify-between">
                              <span className="text-[10px] font-mono uppercase text-rose-400 font-bold">Monthly Waste Ratio</span>
                              <span className="text-xl font-bold font-mono text-rose-400 mt-2">{wastePercent}%</span>
                            </div>
                          </div>

                          <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4">
                            <div className="flex justify-between items-center border-b border-[#30363D] pb-2">
                              <h4 className="text-xs font-mono font-bold text-slate-300">Focus Calendar Grid</h4>
                              <span className="text-[9px] font-mono text-[#8B949E]">Tap a day to view its timeline</span>
                            </div>

                            <div className="grid grid-cols-7 gap-2 text-center" id="monthly-heatmap-grid">
                              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => (
                                <span key={d} className="text-[9px] font-mono text-[#8B949E] font-bold uppercase">{d}</span>
                              ))}

                              {Array.from({ length: startOfMonth.getDay() }).map((_, idx) => (
                                <div key={`offset-${idx}`} className="aspect-square bg-transparent" />
                              ))}

                              {daysInMonth.map(dayDate => {
                                const dateStr = getLocalDateStringFromDate(dayDate);
                                const dayLogs = monthlyLogs.filter(l => l.date === dateStr);
                                
                                let dominantStatus: 'productive' | 'neutral' | 'waste' | 'none' = 'none';
                                if (dayLogs.length > 0) {
                                  const pVal = dayLogs.filter(l => l.status === 'productive').length;
                                  const nVal = dayLogs.filter(l => l.status === 'neutral').length;
                                  const wVal = dayLogs.filter(l => l.status === 'waste').length;
                                  if (pVal >= nVal && pVal >= wVal) dominantStatus = 'productive';
                                  else if (wVal > pVal && wVal >= nVal) dominantStatus = 'waste';
                                  else dominantStatus = 'neutral';
                                }

                                return (
                                  <button
                                    key={dateStr}
                                    onClick={() => {
                                      const diffMs = new Date(dateStr + 'T12:00:00').getTime() - new Date(getLocalDateStringFromDate(new Date()) + 'T12:00:00').getTime();
                                      const offset = Math.round(diffMs / (1000 * 60 * 60 * 24));
                                      setReportPeriod('daily');
                                      setReportDateOffset(offset);
                                      onToast(`Navigated to Daily Report for ${dateStr}!`, 'info');
                                    }}
                                    className={`aspect-square rounded-lg flex flex-col items-center justify-center text-[10px] font-bold font-mono transition-all border hover:scale-105 cursor-pointer ${
                                      dominantStatus === 'productive'
                                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/25'
                                        : dominantStatus === 'neutral'
                                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-400 hover:bg-amber-500/25'
                                        : dominantStatus === 'waste'
                                        ? 'bg-rose-500/15 border-rose-500/30 text-rose-400 hover:bg-rose-500/25'
                                        : 'bg-[#1C2128]/40 border-[#30363D]/50 text-slate-500 hover:border-[#FFD60A]/40 hover:text-slate-200'
                                    }`}
                                    title={`${dateStr}: ${dayLogs.length} hours logged`}
                                  >
                                    <span>{dayDate.getDate()}</span>
                                  </button>
                                );
                              })}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[9px] font-mono text-[#8B949E] pt-2 border-t border-[#30363D]/30">
                              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-emerald-500/20 border border-emerald-500/40" /> Productive</span>
                              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-amber-500/20 border border-amber-500/40" /> Neutral</span>
                              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-rose-500/20 border border-rose-500/40" /> Time Waste</span>
                              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-[#1C2128]/50 border border-[#30363D]" /> No Logs</span>
                            </div>
                          </div>

                        </div>
                      );
                    })()
                  )}
                </div>
              )}

              {/* ORIGINAL SPACED REPETITION FLASHCARDS */}
              {reviewSubTab === 'cards' && (
                <div className="space-y-6 animate-fade-in">
                  
                  {/* Memory Matrix Stats Panel */}
                  <div className="grid grid-cols-3 gap-2.5 sm:gap-4 pb-1">
                    <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-3 text-center">
                      <span className="text-[9px] font-mono text-[#8B949E] uppercase block mb-1">Due Today</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-[#FFD60A]">{dueReviews.length}</span>
                    </div>
                    <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-3 text-center">
                      <span className="text-[9px] font-mono text-[#8B949E] uppercase block mb-1">In Queue</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-slate-200">{db.reviewItems.length}</span>
                    </div>
                    <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-3 text-center">
                      <span className="text-[9px] font-mono text-[#8B949E] uppercase block mb-1">Mastered</span>
                      <span className="text-sm sm:text-base font-bold font-mono text-[#3FB950]">
                        {db.reviewItems.filter(r => r.intervalDays >= 90).length}
                      </span>
                    </div>
                  </div>

                  {dueReviews.length === 0 ? (
                    <div className="bg-[#1C2128] border border-[#30363D] rounded-2xl p-8 text-center space-y-3.5">
                      <Sparkles className="text-[#3FB950] mx-auto animate-bounce" size={32} />
                      <h3 className="font-bold text-slate-200 text-sm">Review Queue Clean!</h3>
                      <p className="text-xs text-[#8B949E] max-w-sm mx-auto leading-relaxed">
                        All learnings and reviews have been consolidated. Write daily logs or tag notes with <strong>#review</strong> to queue items.
                      </p>
                    </div>
                  ) : (
                    (() => {
                      const safeIdx = reviewIndex >= dueReviews.length ? 0 : reviewIndex;
                      const currentItem = dueReviews[safeIdx];
                      const linkedNote = currentItem.sourceType === 'note' ? db.notes.find(n => n.id === currentItem.sourceId) : null;
                      const linkedJournal = currentItem.sourceType === 'journal_learning' ? db.journals.find(j => j.id === currentItem.sourceId) : null;

                      const sourceTitle = currentItem.sourceType === 'note'
                        ? (linkedNote?.title || 'Note')
                        : (linkedJournal?.date ? `Journal Entry (${linkedJournal.date})` : 'Journal Learning');

                      const getAnswerContent = () => {
                        if (currentItem.sourceType === 'note' && linkedNote) {
                          const cleanText = linkedNote.body.replace(/<[^>]*>/g, '').trim();
                          return cleanText || 'Empty body context. Tap context portal above to edit.';
                        }
                        if (currentItem.sourceType === 'journal_learning' && linkedJournal) {
                          return linkedJournal.learnings || linkedJournal.body || 'Empty learning context.';
                        }
                        return currentItem.contentPreview;
                      };

                      const handleGoToSource = (e: React.MouseEvent) => {
                        e.stopPropagation();
                        if (currentItem.sourceType === 'note') {
                          setSelectedNoteId(currentItem.sourceId);
                          setActiveTab('notes');
                        } else {
                          setActiveTab('journal');
                        }
                        onToast('Navigated to review source node!', 'info');
                      };

                      return (
                        <div className="space-y-4 animate-fade-in">
                          <div className="flex justify-between items-center text-xs font-mono text-[#8B949E]">
                            <span>Item {safeIdx + 1} of {dueReviews.length} due today</span>
                            <span>Interval: {currentItem.intervalDays}d</span>
                          </div>

                          {/* Main Interactive Flashcard container */}
                          <div 
                            onClick={() => setShowReviewAnswer(!showReviewAnswer)}
                            className={`bg-[#1C2128] border border-[#30363D] hover:border-[#FFD60A]/40 rounded-2xl p-5 min-h-[220px] flex flex-col justify-between cursor-pointer transition-all duration-300 transform active:scale-[0.99] hover:scale-[1.01] ${
                              showReviewAnswer 
                                ? 'shadow-[0_0_15px_rgba(255,214,10,0.06)] border-[#FFD60A]/30 bg-[#1F242D]' 
                                : 'shadow-md'
                            }`}
                          >
                            <div className="flex justify-between items-center gap-2 border-b border-[#30363D]/40 pb-2.5">
                              <span className={`text-[9px] font-mono px-2 py-0.5 rounded-full font-bold uppercase ${
                                currentItem.sourceType === 'note' ? 'bg-[#FFD60A]/10 text-[#FFD60A]' : 'bg-[#3FB950]/10 text-[#3FB950]'
                              }`}>
                                {currentItem.sourceType === 'note' ? 'Note' : 'Journal'}
                              </span>
                              <button
                                onClick={handleGoToSource}
                                className="text-[#8B949E] hover:text-[#FFD60A] hover:bg-[#161B22] px-2 py-1 rounded-lg transition-all text-[10px] font-mono flex items-center gap-1 cursor-pointer select-none"
                                title="Jump to source"
                              >
                                <span>Context Portal</span>
                                <ExternalLink size={10} />
                              </button>
                            </div>

                            <div className="my-4 flex-1 flex flex-col justify-center">
                              {!showReviewAnswer ? (
                                <div className="space-y-2 text-center py-2">
                                  <span className="text-[10px] font-mono text-[#8B949E] block tracking-wider">RECOLLECTION TARGET</span>
                                  <h3 className="text-sm font-bold text-slate-100">{sourceTitle}</h3>
                                  <p className="text-xs text-slate-300 italic leading-relaxed max-w-md mx-auto mt-1.5">
                                    "{currentItem.contentPreview}"
                                  </p>
                                </div>
                              ) : (
                                <div className="space-y-2 py-1">
                                  <span className="text-[10px] font-mono text-[#3FB950] block font-bold text-center tracking-wider">REVEALED ANSWER & CONTEXT</span>
                                  <div className="bg-[#161B22] border border-[#30363D] rounded-xl p-3 max-h-[140px] overflow-y-auto text-xs text-slate-300 font-mono leading-relaxed scrollbar-thin">
                                    {getAnswerContent()}
                                  </div>
                                </div>
                              )}
                            </div>

                            <div className="text-center border-t border-[#30363D]/30 pt-2 text-[9px] font-mono text-[#FFD60A] uppercase tracking-wider select-none">
                              {showReviewAnswer ? 'Tap anywhere on card to flip back' : 'Tap card to reveal answer context'}
                            </div>
                          </div>

                          {/* Rating buttons */}
                          <div className="grid grid-cols-2 gap-3.5 pt-2 animate-fade-in">
                            <button
                              onClick={() => handleReviewAction('forgot')}
                              className="py-2.5 bg-[#F85149]/15 border border-[#F85149]/30 hover:bg-[#F85149]/30 text-[#F85149] font-mono text-xs rounded-xl font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                            >
                              Forgot (Reset)
                            </button>
                            <button
                              onClick={() => handleReviewAction('got_it')}
                              className="py-2.5 bg-[#3FB950]/15 border border-[#3FB950]/30 hover:bg-[#3FB950]/30 text-[#3FB950] font-mono text-xs rounded-xl font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-95 shadow-[0_0_8px_rgba(63,185,80,0.05)]"
                            >
                              Got It (Extend)
                            </button>
                          </div>
                        </div>
                      );
                    })()
                  )}

                </div>
              )}

            </div>
          );
        })()}

        {/* CONNECTION GRAPH VIEW */}
        {activeSubTab === 'graph' && (
          <div className="space-y-6">
            <div className="border-b border-[#30363D] pb-3 flex justify-between items-center gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-100 font-sans">Cognitive Mind Connections</h2>
                <p className="text-xs text-[#8B949E] mt-0.5">Interactive visual matrix mapping connected memory nodes.</p>
              </div>
              <div className="flex space-x-1 shrink-0">
                <button 
                  onClick={() => setZoom(prev => Math.max(0.5, prev - 0.1))}
                  className="px-2 py-1 bg-[#1C2128] border border-[#30363D] text-[10px] rounded hover:border-[#FFD60A] font-mono text-slate-200 cursor-pointer transition-colors"
                >
                  -
                </button>
                <button 
                  onClick={() => setZoom(prev => Math.min(2, prev + 0.1))}
                  className="px-2 py-1 bg-[#1C2128] border border-[#30363D] text-[10px] rounded hover:border-[#FFD60A] font-mono text-slate-200 cursor-pointer transition-colors"
                >
                  +
                </button>
                <button 
                  onClick={handleResetGraph}
                  className="px-2 py-1 bg-[#1C2128] border border-[#30363D] text-[10px] rounded hover:border-[#FFD60A] font-mono text-slate-200 cursor-pointer transition-colors flex items-center gap-1"
                >
                  <RotateCcw size={10} />
                  <span>Center</span>
                </button>
              </div>
            </div>

            {/* Interactive SVG Canvas with Mouse + Touch handlers */}
            <div 
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUpOrEnd}
              onMouseLeave={handleMouseUpOrEnd}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleMouseUpOrEnd}
              className="bg-black/40 border border-[#30363D] rounded-2xl h-[360px] relative overflow-hidden select-none cursor-grab active:cursor-grabbing touch-none"
            >
              {graph.nodes.length === 0 ? (
                <div className="absolute inset-0 flex items-center justify-center text-xs font-mono text-[#8B949E]">
                  No active memory nodes. Write some thoughts first!
                </div>
              ) : (
                <svg className="w-full h-full">
                  <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                    {/* Render connection lines */}
                    {graph.lines.map(line => (
                      <line
                        key={line.id}
                        x1={line.source.x}
                        y1={line.source.y}
                        x2={line.target.x}
                        y2={line.target.y}
                        stroke="#FFD60A"
                        strokeWidth="1.5"
                        strokeOpacity="0.4"
                      />
                    ))}

                    {/* Render nodes */}
                    {graph.nodes.map(node => {
                      const category = db.categories.find(c => c.id === node.categoryId);
                      const categoryEmoji = category?.emoji || '📝';
                      const radius = 13 + node.connectionsCount * 2;

                      return (
                        <g 
                          key={node.id} 
                          transform={`translate(${node.x}, ${node.y})`}
                          className="cursor-pointer"
                          onClick={() => {
                            setSelectedNoteId(node.id);
                            setActiveTab('notes');
                          }}
                        >
                          <circle
                            r={radius}
                            fill="#161B22"
                            stroke="#FFD60A"
                            strokeWidth="2"
                            className="transition-all hover:stroke-white"
                          />
                          <text
                            textAnchor="middle"
                            y={4}
                            fontSize="11"
                            className="select-none pointer-events-none"
                          >
                            {categoryEmoji}
                          </text>
                          <text
                            y={radius + 12}
                            textAnchor="middle"
                            fill="#C9D1D9"
                            fontSize="8"
                            fontWeight="600"
                            className="font-mono select-none pointer-events-none"
                          >
                            {node.title.length > 15 ? node.title.substring(0, 12) + '...' : node.title}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                </svg>
              )}

              <div className="absolute bottom-3 left-3 right-3 bg-[#161B22]/90 border border-[#30363D] rounded-xl p-2.5 text-[8px] font-mono text-[#8B949E] pointer-events-none leading-relaxed">
                <span>🖱 Drag graph to pan (works on mobile touch!), zoom with top buttons. Tap any node to open.</span>
              </div>
            </div>
          </div>
        )}

        {/* NOTE TEMPLATES VIEW */}
        {activeSubTab === 'templates' && (
          <div className="space-y-6">
            <div className="border-b border-[#30363D] pb-3">
              <h2 className="text-base font-bold text-slate-100 font-sans">Cognitive Layout Templates</h2>
              <p className="text-xs text-[#8B949E] mt-0.5">Pre-structured layouts to quickly incept ideas.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {db.templates.map(tpl => (
                <div key={tpl.id} className="bg-[#1C2128] border border-[#30363D] p-4 rounded-xl flex flex-col justify-between hover:border-[#FFD60A]/10 transition-all">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-bold text-xs text-slate-200">{tpl.name}</h4>
                      <span className="text-[8px] font-mono bg-[#FFD60A]/10 text-[#FFD60A] px-1.5 py-0.5 rounded font-bold uppercase">
                        Layout
                      </span>
                    </div>
                    <p className="text-[11px] text-[#8B949E] leading-relaxed">{tpl.description}</p>
                    
                    {/* Structure Monospace Preview box */}
                    <div className="bg-[#161B22]/80 border border-[#30363D]/60 rounded-lg p-2 max-h-[70px] overflow-y-auto text-[9px] font-mono text-[#8B949E] relative scrollbar-none">
                      <pre className="whitespace-pre-wrap leading-tight">{tpl.structure.body}</pre>
                    </div>
                  </div>
                  
                  <button
                    onClick={() => {
                      const newId = 'note-' + Date.now();
                      const templateNote: Note = {
                        id: newId,
                        categoryId: 'uncategorized',
                        title: tpl.structure.title,
                        body: tpl.structure.body,
                        tags: tpl.structure.tags,
                        isPinned: false,
                        isArchived: false,
                        isDeleted: false,
                        subNotes: tpl.structure.subNotes || [],
                        createdAt: new Date().toISOString(),
                        updatedAt: new Date().toISOString()
                      };
                      setDb(prev => ({
                        ...prev,
                        notes: [templateNote, ...prev.notes]
                      }));
                      setSelectedNoteId(newId);
                      setActiveTab('notes');
                      onToast(`Imported layout structure: ${tpl.name}!`, 'success');
                    }}
                    className="w-full mt-3 bg-[#FFD60A]/10 text-[#FFD60A] border border-[#FFD60A]/20 py-2 rounded-lg text-[10px] font-mono hover:bg-[#FFD60A]/20 text-center cursor-pointer transition-all active:scale-[0.98]"
                  >
                    Deploy Layout
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* CLOUD & SETTINGS VIEW */}
        {activeSubTab === 'settings' && (
          <div className="space-y-6">
            <div className="border-b border-[#30363D] pb-3">
              <h2 className="text-base font-bold text-slate-100 font-sans">System preferences & Sync</h2>
              <p className="text-xs text-[#8B949E] mt-0.5">Establish cloud sync tunnels and backup configurations.</p>
            </div>

            {/* Typography and Readability config */}
            <div className="bg-[#1C2128] border border-[#30363D] p-4 sm:p-5 rounded-xl space-y-5" id="typography-settings-card">
              <div className="border-b border-[#30363D] pb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-200 font-mono flex items-center gap-2">
                  <span>👓</span> Typography & Readability (Eye-Safe)
                </span>
                <span className="text-[9px] font-mono font-bold bg-[#FFD60A] text-[#0D1117] px-1.5 py-0.5 rounded uppercase tracking-wider">
                  Real-time scaling
                </span>
              </div>

              <div className="space-y-4">
                {/* Global App Text Size */}
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label className="block text-[10px] font-mono text-[#8B949E] uppercase tracking-wider">
                      Global App Text Scale
                    </label>
                    <span className="text-[10px] font-mono text-[#FFD60A] font-bold">
                      {(preferences.fontSizeGlobal || 'normal').toUpperCase()}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {(['small', 'normal', 'large', 'extra-large'] as const).map((size) => {
                      const active = (preferences.fontSizeGlobal || 'normal') === size;
                      return (
                        <button
                          key={size}
                          type="button"
                          onClick={() => {
                            setPreferences(prev => ({ ...prev, fontSizeGlobal: size }));
                            onToast(`Set global font size to ${size.toUpperCase()}`, 'success');
                          }}
                          className={`py-1.5 px-2 rounded-lg border text-xs font-mono transition-all text-center cursor-pointer ${
                            active
                              ? 'bg-[#FFD60A]/10 border-[#FFD60A] text-[#FFD60A] font-bold shadow-lg shadow-[#FFD60A]/5'
                              : 'bg-[#161B22] border-[#30363D] text-[#8B949E] hover:border-[#FFD60A]/50 hover:text-slate-200'
                          }`}
                        >
                          {size === 'small' && 'Small'}
                          {size === 'normal' && 'Normal'}
                          {size === 'large' && 'Large'}
                          {size === 'extra-large' && 'X-Large'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Notes Tab Text Size */}
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label className="block text-[10px] font-mono text-[#8B949E] uppercase tracking-wider">
                      Notes Tab Text Scale
                    </label>
                    <span className="text-[10px] font-mono text-[#FFD60A] font-bold">
                      {(preferences.fontSizeNotes || 'normal').toUpperCase()}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {(['small', 'normal', 'large', 'extra-large'] as const).map((size) => {
                      const active = (preferences.fontSizeNotes || 'normal') === size;
                      return (
                        <button
                          key={size}
                          type="button"
                          onClick={() => {
                            setPreferences(prev => ({ ...prev, fontSizeNotes: size }));
                            onToast(`Set notes font size to ${size.toUpperCase()}`, 'success');
                          }}
                          className={`py-1.5 px-2 rounded-lg border text-xs font-mono transition-all text-center cursor-pointer ${
                            active
                              ? 'bg-[#FFD60A]/10 border-[#FFD60A] text-[#FFD60A] font-bold shadow-lg shadow-[#FFD60A]/5'
                              : 'bg-[#161B22] border-[#30363D] text-[#8B949E] hover:border-[#FFD60A]/50 hover:text-slate-200'
                          }`}
                        >
                          {size === 'small' && 'Small'}
                          {size === 'normal' && 'Normal'}
                          {size === 'large' && 'Large'}
                          {size === 'extra-large' && 'X-Large'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Journal Tab Text Size */}
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label className="block text-[10px] font-mono text-[#8B949E] uppercase tracking-wider">
                      Journal Tab Text Scale
                    </label>
                    <span className="text-[10px] font-mono text-[#FFD60A] font-bold">
                      {(preferences.fontSizeJournal || 'normal').toUpperCase()}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {(['small', 'normal', 'large', 'extra-large'] as const).map((size) => {
                      const active = (preferences.fontSizeJournal || 'normal') === size;
                      return (
                        <button
                          key={size}
                          type="button"
                          onClick={() => {
                            setPreferences(prev => ({ ...prev, fontSizeJournal: size }));
                            onToast(`Set journal font size to ${size.toUpperCase()}`, 'success');
                          }}
                          className={`py-1.5 px-2 rounded-lg border text-xs font-mono transition-all text-center cursor-pointer ${
                            active
                              ? 'bg-[#FFD60A]/10 border-[#FFD60A] text-[#FFD60A] font-bold shadow-lg shadow-[#FFD60A]/5'
                              : 'bg-[#161B22] border-[#30363D] text-[#8B949E] hover:border-[#FFD60A]/50 hover:text-slate-200'
                          }`}
                        >
                          {size === 'small' && 'Small'}
                          {size === 'normal' && 'Normal'}
                          {size === 'large' && 'Large'}
                          {size === 'extra-large' && 'X-Large'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Sync configuration */}
            <form onSubmit={handleSavePreferences} className="bg-[#1C2128] border border-[#30363D] p-4 sm:p-5 rounded-xl space-y-4">
              <span className="text-xs font-bold text-slate-200 block border-b border-[#30363D] pb-2 font-mono">
                Cloud Backup Config
              </span>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Explorer Name</label>
                  <input
                    type="text"
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    className="w-full bg-[#161B22] border border-[#30363D] rounded-lg p-2 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">AMOLED Screen Mode</label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = preferences.theme === 'dark' ? 'amoled' : 'dark';
                      setPreferences(prev => ({ ...prev, theme: next }));
                      onToast(`Switched screen mode to ${next.toUpperCase()}!`, 'success');
                    }}
                    className="w-full bg-[#161B22] border border-[#30363D] rounded-lg p-2 text-xs text-slate-200 text-left font-mono hover:border-[#FFD60A] transition-colors cursor-pointer h-9"
                  >
                    {preferences.theme === 'amoled' ? '⚫ Enabled (AMOLED)' : '🔵 Dark Theme'}
                  </button>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Supabase Endpoint URL</label>
                  <input
                    type="text"
                    value={sUrl}
                    onChange={(e) => setSUrl(e.target.value)}
                    placeholder="https://yourproject.supabase.co"
                    className="w-full bg-[#161B22] border border-[#30363D] rounded-lg p-2 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A]"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Anon Public API Key</label>
                  <input
                    type="password"
                    value={sKey}
                    onChange={(e) => setSKey(e.target.value)}
                    placeholder="eyJhbGciOi..."
                    className="w-full bg-[#161B22] border border-[#30363D] rounded-lg p-2 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A]"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#FFD60A] text-[#0D1117] font-bold text-xs rounded-lg font-mono hover:bg-[#FFD60A]/90 cursor-pointer active:scale-95 transition-all text-center"
                >
                  Preserve Credentials
                </button>
                <button
                  type="button"
                  onClick={handleForceSync}
                  disabled={syncLoading}
                  className="px-4 py-2 bg-[#3FB950]/15 hover:bg-[#3FB950]/30 border border-[#3FB950]/30 text-[#3FB950] font-bold text-xs rounded-lg font-mono flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-95 transition-all"
                >
                  <RefreshCw size={13} className={syncLoading ? 'animate-spin' : ''} />
                  <span>{syncLoading ? 'Synchronizing...' : 'Force Cloud Sync'}</span>
                </button>
              </div>
            </form>

            {/* Supabase Developer Integration Guide */}
            <div className="bg-[#1C2128] border border-[#30363D] p-4 sm:p-5 rounded-xl space-y-3">
              <div 
                className="flex items-center justify-between cursor-pointer select-none"
                onClick={() => setShowSupaGuide(!showSupaGuide)}
              >
                <div className="flex items-center space-x-2">
                  <Zap size={16} className="text-[#FFD60A] animate-pulse" />
                  <span className="text-xs font-bold text-slate-200 font-mono">
                    Supabase Database Setup Guide
                  </span>
                </div>
                <button 
                  type="button"
                  className="text-xs font-mono text-[#FFD60A] hover:underline"
                >
                  {showSupaGuide ? 'Collapse [-]' : 'Expand Guidelines [+]'}
                </button>
              </div>
              
              <p className="text-xs text-[#8B949E] leading-relaxed">
                By default, this application operates completely local-first and offline-first, storing 100% of your data securely in your local browser cache. 
                If you ever want to connect your own Supabase database, follow this dynamic setup helper to provision a sync table in your database.
              </p>

              {showSupaGuide && (
                <div className="space-y-4 pt-3 border-t border-[#30363D]/60">
                  <div className="space-y-1.5 text-xs text-[#8B949E]">
                    <h4 className="font-bold text-slate-300 font-mono">Setup Steps:</h4>
                    <ol className="list-decimal pl-4 space-y-1.5">
                      <li>Create a free account or project at <a href="https://supabase.com" target="_blank" rel="noopener noreferrer" className="text-[#FFD60A] hover:underline inline-flex items-center gap-0.5">supabase.com <ExternalLink size={10} /></a>.</li>
                      <li>Go to your project's <strong>SQL Editor</strong> in the left sidebar.</li>
                      <li>Copy the SQL script below and run it inside the Supabase SQL editor to instantiate the cloud schema:</li>
                    </ol>
                  </div>

                  {/* SQL Code block */}
                  <div className="bg-[#161B22] border border-[#30363D] rounded-lg p-3 relative">
                    <div className="flex items-center justify-between border-b border-[#30363D]/50 pb-2 mb-2 text-[9px] font-mono text-slate-400">
                      <span>SUPABASE_SCHEMA.SQL</span>
                      <button
                        onClick={() => {
                          const sql = `-- 1. Create the sync_log table to store your brain backups\ncreate table if not exists sync_log (\n  id bigint generated always as identity primary key,\n  created_at timestamp with time zone default timezone('utc'::text, now()) not null,\n  last_sync_at timestamp with time zone not null,\n  status text not null,\n  db_json text not null\n);\n\n-- 2. Enable row level security (RLS) to safeguard your notes\nalter table sync_log enable row level security;\n\n-- 3. Create active policies for public anon access\ncreate policy "Allow anonymous read access" on sync_log\n  for select using (true);\n\ncreate policy "Allow anonymous insert access" on sync_log\n  for insert with check (true);`;
                          navigator.clipboard.writeText(sql);
                          setCopiedSql(true);
                          setTimeout(() => setCopiedSql(false), 2000);
                          onToast('Supabase schema SQL copied to clipboard!', 'success');
                        }}
                        className="px-2 py-0.5 bg-[#1C2128] hover:bg-[#30363D] rounded border border-[#30363D] text-[#FFD60A] cursor-pointer transition-colors"
                      >
                        {copiedSql ? 'Copied!' : 'Copy SQL'}
                      </button>
                    </div>
                    <pre className="text-[10px] font-mono text-[#8B949E] overflow-x-auto whitespace-pre leading-relaxed">
{`-- 1. Create the sync_log table to store backups
create table if not exists sync_log (
  id bigint generated always as identity primary key,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  last_sync_at timestamp with time zone not null,
  status text not null,
  db_json text not null
);

-- 2. Enable row level security (RLS)
alter table sync_log enable row level security;

-- 3. Create active policies for anonymous access
create policy "Allow anonymous read access" on sync_log
  for select using (true);

create policy "Allow anonymous insert access" on sync_log
  for insert with check (true);`}
                    </pre>
                  </div>

                  <div className="text-[11px] text-[#8B949E] bg-[#FFD60A]/5 border border-[#FFD60A]/20 p-2.5 rounded-lg flex items-start gap-2">
                    <Sparkles className="text-[#FFD60A] shrink-0 mt-0.5" size={13} />
                    <span>
                      <strong>Pro tip:</strong> After running this script in your Supabase project, go to your <strong>Settings &gt; API</strong> in Supabase, copy your <strong>Project URL</strong> and <strong>Anon Public API Key</strong>, and paste them in the inputs above. This establishes a secure offline-first sync tunnel!
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Backups & exports */}
            <div className="bg-[#1C2128] border border-[#30363D] p-4 sm:p-5 rounded-xl space-y-4">
              <span className="text-xs font-bold text-slate-200 block border-b border-[#30363D] pb-2 font-mono">
                Portability & Database Exports
              </span>
              <p className="text-xs text-[#8B949E] leading-relaxed">
                We strictly adhere to complete export structures. Your database JSON can be read or restored by any AI model.
              </p>

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={triggerExport}
                  className="px-4 py-2 bg-[#161B22] border border-[#30363D] hover:border-[#FFD60A] text-slate-200 text-xs rounded-lg font-mono flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Download size={14} />
                  <span>Download Backup JSON</span>
                </button>

                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 bg-[#161B22] border border-[#30363D] hover:border-[#FFD60A] text-slate-200 text-xs rounded-lg font-mono flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Upload size={14} />
                  <span>Upload Restore JSON</span>
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={triggerImport}
                  accept=".json"
                  className="hidden"
                />
              </div>
            </div>

            {/* Danger Zone */}
            <div className="bg-[#1C1616] border border-[#F85149]/30 p-4 sm:p-5 rounded-xl space-y-3">
              <span className="text-xs font-bold text-[#F85149] block font-mono uppercase">
                Danger Zone
              </span>
              <p className="text-xs text-[#8B949E] leading-relaxed">
                Wiping local caches cannot be undone. Please ensure you have backed up your JSON file first.
              </p>
              <button
                onClick={clearLocalDatabase}
                className="px-4 py-2 bg-[#F85149]/15 hover:bg-[#F85149]/30 border border-[#F85149]/30 text-[#F85149] font-bold text-xs rounded-lg font-mono cursor-pointer active:scale-95 transition-all"
              >
                Clear Local Database Cache
              </button>
            </div>
          </div>
        )}

        {activeSubTab === 'ai' && (
          <div className="space-y-3 sm:space-y-4 flex flex-col h-full animate-fade-in" id="ask-ai-panel">
            <div className="border-b border-[#30363D] pb-2.5 sm:pb-3 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-100 font-sans flex items-center gap-2">
                  <Sparkles size={16} className="text-[#FFD60A] shrink-0" />
                  <span className="truncate">Ask AI Assistant</span>
                </h2>
                <p className="text-[10px] sm:text-xs text-[#8B949E] mt-0.5 truncate">Query your digital brain, synthesize ideas, or find connections.</p>
              </div>

              {chatHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setChatHistory([])}
                  className="px-2.5 py-1.5 rounded-lg text-[10px] sm:text-xs font-mono font-bold text-[#F85149] bg-[#F85149]/10 border border-[#F85149]/20 hover:bg-[#F85149]/20 transition-all cursor-pointer shrink-0"
                >
                  Clear History
                </button>
              )}
            </div>

            {/* Chat Messages / Workspace */}
            <div className="flex-1 overflow-y-auto space-y-3 sm:space-y-4 p-0.5 min-h-0 scrollbar-thin pr-1 flex flex-col">
              {chatHistory.length === 0 ? (
                <div className="my-auto py-4 sm:py-8 text-center space-y-4 sm:space-y-6 max-w-xl mx-auto animate-fade-in w-full">
                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-[#242212] border border-[#FFD60A]/30 flex items-center justify-center mx-auto shadow-md">
                    <Brain className="text-[#FFD60A]" size={24} />
                  </div>
                  <div className="space-y-1.5 px-2">
                    <h3 className="font-bold text-slate-100 text-xs sm:text-sm">Welcome to Your Personal AI Brain Space</h3>
                    <p className="text-[11px] sm:text-xs text-[#8B949E] leading-relaxed">
                      This AI assistant has absolute context over your notes, journals, tasks, habits, and mind connections. Ask in Hindi, English, or <strong>Hinglish</strong> to discover deeper insights.
                    </p>
                  </div>

                  {/* Suggested prompts list */}
                  <div className="space-y-2 pt-1 w-full px-2">
                    <span className="text-[9px] font-mono text-[#8B949E] uppercase tracking-wider block">Suggested Queries</span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                      {suggestedPrompts.map((promptText, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSendAiMessage(undefined, promptText)}
                          className="bg-[#1C2128] border border-[#30363D] hover:border-[#FFD60A]/40 rounded-xl p-2.5 sm:p-3 text-[11px] sm:text-xs text-slate-300 hover:text-slate-100 transition-all hover:scale-[1.01] active:scale-[0.99] cursor-pointer flex items-start gap-2 group w-full"
                        >
                          <Sparkles size={11} className="text-[#FFD60A] mt-0.5 shrink-0 group-hover:animate-pulse" />
                          <span className="leading-snug">{promptText}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 sm:space-y-4 flex-1 animate-fade-in">
                  {chatHistory.map((msg, idx) => {
                    const isUser = msg.role === 'user';
                    return (
                      <div
                        key={idx}
                        className={`flex items-start gap-2.5 sm:gap-3 animate-fade-in ${isUser ? 'flex-row-reverse' : ''}`}
                      >
                        {/* Avatar */}
                        <div className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl shrink-0 flex items-center justify-center border text-[10px] sm:text-xs font-bold ${
                          isUser 
                            ? 'bg-[#1C2128] border-[#30363D] text-slate-300' 
                            : 'bg-[#242212] border-[#FFD60A]/30 text-[#FFD60A]'
                        }`}>
                          {isUser ? <User size={11} /> : <Brain size={11} />}
                        </div>

                        {/* Speech Bubble */}
                        <div className={`max-w-[88%] sm:max-w-[80%] rounded-xl sm:rounded-2xl p-2.5 sm:p-3.5 space-y-1 sm:space-y-1.5 shadow-sm border ${
                          isUser 
                            ? 'bg-[#1C2128]/80 border-[#30363D] text-slate-200 rounded-tr-none' 
                            : 'bg-[#242212]/20 border-[#FFD60A]/10 text-slate-100 rounded-tl-none'
                        }`}>
                          <div className="flex items-center justify-between gap-4 border-b border-[#30363D]/30 pb-1 mb-1 sm:mb-1.5">
                            <span className="text-[8px] sm:text-[9px] font-mono font-bold uppercase tracking-wider text-[#8B949E]">
                              {isUser ? 'You' : 'AI Assistant'}
                            </span>
                            <span className="text-[8px] sm:text-[9px] font-mono text-[#8B949E]">
                              {msg.timestamp}
                            </span>
                          </div>
                          
                          <div className="space-y-1 break-words">
                            {isUser ? (
                              <p className="text-[11px] sm:text-xs text-slate-200 leading-relaxed font-sans">{msg.text}</p>
                            ) : (
                              parseMarkdownText(msg.text)
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Loader */}
              {aiLoading && (
                <div className="flex items-start gap-2.5 sm:gap-3 animate-pulse">
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl shrink-0 flex items-center justify-center bg-[#242212] border border-[#FFD60A]/30 text-[#FFD60A]">
                    <Sparkles size={11} className="animate-spin" />
                  </div>
                  <div className="max-w-[88%] sm:max-w-[80%] rounded-xl sm:rounded-2xl p-2.5 sm:p-3.5 bg-[#242212]/10 border border-[#FFD60A]/10 text-slate-100 rounded-tl-none space-y-2 w-full max-w-sm">
                    <div className="flex items-center justify-between border-b border-[#30363D]/30 pb-1 mb-1 sm:mb-1.5">
                      <span className="text-[8px] sm:text-[9px] font-mono font-bold uppercase tracking-wider text-[#FFD60A] animate-pulse">Thinking...</span>
                    </div>
                    <div className="space-y-1.5">
                      <div className="h-1.5 bg-[#FFD60A]/10 rounded w-5/6 animate-pulse" />
                      <div className="h-1.5 bg-[#FFD60A]/10 rounded w-4/6 animate-pulse" />
                      <div className="h-1.5 bg-[#FFD60A]/10 rounded w-3/4 animate-pulse" />
                    </div>
                  </div>
                </div>
              )}

              {/* Error Message */}
              {aiError && (
                <div className="bg-[#1C1616] border border-[#F85149]/20 p-2.5 sm:p-3 rounded-xl text-[11px] sm:text-xs text-slate-300 flex items-start gap-2 animate-fade-in shrink-0">
                  <div className="w-5 h-5 rounded bg-[#F85149]/20 text-[#F85149] font-bold text-center flex items-center justify-center shrink-0">!</div>
                  <div className="space-y-0.5">
                    <p className="font-bold text-slate-200">AI Synapse Error</p>
                    <p className="text-[#8B949E] text-[10px] sm:text-[11px] leading-normal">{aiError}</p>
                  </div>
                </div>
              )}

              {/* Scroll anchor */}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Bar */}
            <form onSubmit={handleSendAiMessage} className="flex gap-2 shrink-0 pt-2 border-t border-[#30363D]/60 pb-1" id="ask-ai-form">
              <input
                type="text"
                placeholder="Ask anything about your life..."
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                disabled={aiLoading}
                className="flex-1 bg-[#161B22] border border-[#30363D] rounded-xl px-3 sm:px-4 py-2 sm:py-2.5 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A] placeholder-slate-500 disabled:opacity-60 h-11 sm:h-10"
              />
              <button
                type="submit"
                disabled={aiLoading || !aiInput.trim()}
                className="px-3.5 sm:px-4 bg-[#FFD60A] text-[#0D1117] font-bold rounded-xl text-xs font-mono hover:bg-[#FFD60A]/90 transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5 h-11 sm:h-10 select-none hover:scale-[1.02] active:scale-[0.98]"
              >
                <Send size={11} />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
        )}

      </div>

    </div>
  );
}
