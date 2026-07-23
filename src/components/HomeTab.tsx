import React, { useState, useEffect } from 'react';
import { Note, JournalEntry, Task, Habit, HabitLog, Tag, HourLog } from '../types';
import { DatabaseState } from '../utils/storage';
import { 
  Sun, Moon, BookOpen, CheckSquare, BarChart2, Zap, 
  Clock, Plus, Bookmark, Tag as TagIcon, ChevronRight, ChevronLeft, Activity, Check
} from 'lucide-react';
import { LiveTaskTracker, TaskProgressLine, getMinutesFromMidnight } from './TaskTimeProgress';

interface HomeTabProps {
  db: DatabaseState;
  setDb: React.Dispatch<React.SetStateAction<DatabaseState>>;
  addQuickCapture: (content: string) => void;
  setActiveTab: (tab: string) => void;
  setSelectedNoteId: (id: string | null) => void;
  setJournalDate: (date: string) => void;
  onToast: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

export default function HomeTab({
  db,
  setDb,
  addQuickCapture,
  setActiveTab,
  setSelectedNoteId,
  setJournalDate,
  onToast
}: HomeTabProps) {
  const [quickText, setQuickText] = useState('');
  const [isCapturing, setIsCapturing] = useState(false);

  // Hour tracker helper
  const getLocalDateString = (d: Date = new Date()) => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const currentRealHour = new Date().getHours();
  const [selectedHour, setSelectedHour] = useState<number>(currentRealHour);

  const getHourRangeLabel = (h: number) => {
    const formatHour = (hr: number) => {
      const ampm = hr >= 12 ? 'PM' : 'AM';
      const displayHour = hr % 12 === 0 ? 12 : hr % 12;
      return `${displayHour}:00 ${ampm}`;
    };
    return `${formatHour(h)} - ${formatHour((h + 1) % 24)}`;
  };

  const logHourStatus = (status: 'productive' | 'neutral' | 'waste') => {
    const todayLocalDateStr = getLocalDateString();
    const logId = `${todayLocalDateStr}-${selectedHour}`;

    const newLog: HourLog = {
      id: logId,
      date: todayLocalDateStr,
      hour: selectedHour,
      status,
      createdAt: new Date().toISOString()
    };

    setDb(prev => {
      const currentLogs = prev.hourLogs || [];
      const filtered = currentLogs.filter(log => log.id !== logId);
      return {
        ...prev,
        hourLogs: [...filtered, newLog]
      };
    });

    onToast(`Logged hour ${getHourRangeLabel(selectedHour)} as ${status.toUpperCase()}!`, 'success');
  };

  // Time-based Greeting
  const getGreeting = () => {
    const hours = new Date().getHours();
    if (hours < 12) return 'Good morning';
    if (hours < 18) return 'Good afternoon';
    return 'Good evening';
  };

  const todayStr = getLocalDateString();

  // Journal stats
  const todayJournal = db.journals.find(j => j.date === todayStr);
  const totalJournals = db.journals.length;
  
  // Calculate journal streak
  const calculateStreak = () => {
    let streak = 0;
    const sortedDates = [...db.journals]
      .map(j => j.date)
      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
    
    if (sortedDates.length === 0) return 0;
    
    let checkDate = new Date();
    // if today has no journal, see if yesterday had one to maintain yesterday's streak
    const hasToday = sortedDates.includes(todayStr);
    const yesterdayStr = getLocalDateString(new Date(Date.now() - 86400000));
    const hasYesterday = sortedDates.includes(yesterdayStr);

    if (!hasToday && !hasYesterday) return 0;

    let currentCheckStr = hasToday ? todayStr : yesterdayStr;
    let index = sortedDates.indexOf(currentCheckStr);

    while (index !== -1) {
      streak++;
      // check previous day
      const prevDate = new Date(new Date(currentCheckStr).getTime() - 86400000);
      currentCheckStr = getLocalDateString(prevDate);
      index = sortedDates.indexOf(currentCheckStr);
    }
    return streak;
  };

  const streak = calculateStreak();

  // Weekly Task Completion Rate
  const getWeeklyTaskStats = () => {
    const startOfWeek = new Date();
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay()); // Sunday
    startOfWeek.setHours(0,0,0,0);

    const weeklyTasks = db.tasks.filter(t => {
      const taskDate = new Date(t.createdAt);
      return taskDate >= startOfWeek;
    });

    if (weeklyTasks.length === 0) return { completed: 0, total: 0, percent: 100 };
    const completed = weeklyTasks.filter(t => t.isCompleted).length;
    return {
      completed,
      total: weeklyTasks.length,
      percent: Math.round((completed / weeklyTasks.length) * 100)
    };
  };

  const taskStats = getWeeklyTaskStats();

  // Top Tags
  const getTopTags = () => {
    const counts: Record<string, number> = {};
    db.notes.forEach(note => {
      note.tags.forEach(t => {
        counts[t] = (counts[t] || 0) + 1;
      });
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name]) => db.tags.find(tag => tag.name === name) || { name, color: '#8B949E' });
  };

  const topTags = getTopTags();

  // Helper to format date relatively or as long date
  const getRelativeDayName = (timeStr: string) => {
    try {
      const activityDateObj = new Date(timeStr);
      if (isNaN(activityDateObj.getTime())) return 'Older Activities';
      
      const today = new Date();
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      
      const actStr = activityDateObj.toDateString();
      if (actStr === today.toDateString()) {
        return 'Today';
      } else if (actStr === yesterday.toDateString()) {
        return 'Yesterday';
      } else {
        return activityDateObj.toLocaleDateString(undefined, { 
          weekday: 'short', 
          month: 'short', 
          day: 'numeric',
          year: 'numeric'
        });
      }
    } catch (e) {
      return 'Older Activities';
    }
  };

  // Recent Activity Feed Grouped by Day (Unlimited with scroll)
  const getRecentActivitiesGrouped = () => {
    const activities: { type: string; title: string; time: string; action: () => void }[] = [];

    // 1. Notes (Not deleted)
    db.notes.filter(n => !n.isDeleted).forEach(note => {
      const time = note.updatedAt || note.createdAt;
      const isNew = note.createdAt === note.updatedAt;
      activities.push({
        type: 'note',
        title: isNew ? `Created note: "${note.title}"` : `Edited note: "${note.title}"`,
        time: time,
        action: () => {
          setSelectedNoteId(note.id);
          setActiveTab('notes');
        }
      });
    });

    // 2. Journals
    db.journals.forEach(j => {
      const time = j.updatedAt || j.createdAt || `${j.date}T12:00:00.000Z`;
      activities.push({
        type: 'journal',
        title: `Recorded journal: "${j.title || 'Daily Entry'}"`,
        time: time,
        action: () => {
          setJournalDate(j.date);
          setActiveTab('journal');
        }
      });
    });

    // 3. Tasks
    db.tasks.forEach(task => {
      if (task.isCompleted) {
        activities.push({
          type: 'task',
          title: `Completed task: "${task.title}"`,
          time: task.completedAt || task.updatedAt || task.createdAt,
          action: () => setActiveTab('tasks')
        });
      } else {
        activities.push({
          type: 'task',
          title: `Created task: "${task.title}"`,
          time: task.createdAt || task.updatedAt,
          action: () => setActiveTab('tasks')
        });
      }
    });

    // 4. Habits completion logs
    db.habits.forEach(habit => {
      const logs = db.habitLogs?.filter(log => log.habitId === habit.id && log.completed) || [];
      logs.forEach(log => {
        activities.push({
          type: 'habit',
          title: `Logged habit: ${habit.emoji || '✨'} ${habit.name}`,
          time: log.createdAt || `${log.date}T12:00:00.000Z`,
          action: () => setActiveTab('more')
        });
      });
    });

    // Sort all descending
    const sorted = activities.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());

    // Group sorted activities by day label
    const groupsMap: Record<string, typeof sorted> = {};
    const orderedLabels: string[] = [];

    sorted.forEach(act => {
      const label = getRelativeDayName(act.time);
      if (!groupsMap[label]) {
        groupsMap[label] = [];
        orderedLabels.push(label);
      }
      groupsMap[label].push(act);
    });

    return orderedLabels.map(label => ({
      dateLabel: label,
      activities: groupsMap[label]
    }));
  };

  const groupedActivities = getRecentActivitiesGrouped();
  const totalActivitiesCount = groupedActivities.reduce((acc, g) => acc + g.activities.length, 0);

  // Daily tracker strip (Mon-Sun)
  const get7DayStrip = () => {
    const strip = [];
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const now = new Date();
    
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dStr = getLocalDateString(d);
      const written = db.journals.some(j => j.date === dStr);
      strip.push({
        name: days[d.getDay()],
        dateStr: dStr,
        written
      });
    }
    return strip;
  };

  const weekStrip = get7DayStrip();

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickText.trim()) return;
    addQuickCapture(quickText.trim());
    setQuickText('');
    setIsCapturing(false);
    onToast('Quick idea added to Uncategorized inbox!', 'success');
  };

  // Real-time ticking clock for syncing time progress
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 10000); // 10 second ticking interval is highly performant and keeps everything perfectly in sync
    return () => clearInterval(timer);
  }, []);

  const [activeHorizon, setActiveHorizon] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');

  // Filter schedules matching today's repeat list or standard daily
  const getDailyTasksForToday = () => {
    const today = new Date();
    const dayOfWeek = today.getDay(); // 0-6
    const todayStr = today.toDateString();
    const todayYmd = getLocalDateString(today);

    return db.tasks
      .filter(t => {
        if (t.type !== 'daily') return false;
        
        // 1. If there is a specific scheduled date, it must match exactly
        if (t.dueInfo.dueDate) {
          return t.dueInfo.dueDate === todayYmd;
        }
        
        // 2. If it is a repeating task, it must match the day of the week
        if (t.dueInfo.repeatDays && t.dueInfo.repeatDays.length > 0) {
          return t.dueInfo.repeatDays.includes(dayOfWeek);
        }
        
        // 3. Fallback: non-repeating task with no scheduled date matches its creation date
        const taskDate = new Date(t.createdAt);
        return taskDate.toDateString() === todayStr;
      })
      .map(t => {
        const isCompletedOnToday = t.completedDates 
          ? t.completedDates.includes(todayYmd)
          : (t.isCompleted && t.completedAt && getLocalDateString(new Date(t.completedAt)) === todayYmd);
        return {
          ...t,
          isCompleted: !!isCompletedOnToday
        };
      });
  };

  const todayTasks = getDailyTasksForToday();
  const completedTodayTasks = todayTasks.filter(t => t.isCompleted).length;

  const isTaskExpired = (t: Task) => {
    if (t.isCompleted) return false;
    const createdAt = new Date(t.createdAt);
    const now = currentTime;

    if (t.type === 'daily') {
      if (t.dueInfo.dueDate) {
        const todayStr = getLocalDateString(now); // YYYY-MM-DD
        return t.dueInfo.dueDate < todayStr;
      }
      if (t.dueInfo.repeatDays && t.dueInfo.repeatDays.length > 0) return false;
      const today = new Date();
      today.setHours(0,0,0,0);
      const taskDate = new Date(t.createdAt);
      taskDate.setHours(0,0,0,0);
      return taskDate < today;
    }

    if (t.type === 'weekly') {
      const diffTime = now.getTime() - createdAt.getTime();
      return diffTime > 7 * 24 * 3600 * 1000;
    }

    if (t.type === 'monthly') {
      const createdYear = createdAt.getFullYear();
      const createdMonth = createdAt.getMonth();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth();
      return currentYear > createdYear || (currentYear === createdYear && currentMonth > createdMonth);
    }

    if (t.type === 'yearly') {
      const createdYear = createdAt.getFullYear();
      const currentYear = now.getFullYear();
      return currentYear > createdYear;
    }

    return false;
  };

  // Active tasks per horizon (not expired)
  const sortDailyTasks = (a: Task, b: Task) => {
    if (a.isCompleted !== b.isCompleted) {
      return a.isCompleted ? 1 : -1;
    }
    const startA = a.dueInfo.timeStart ? getMinutesFromMidnight(a.dueInfo.timeStart) : null;
    const startB = b.dueInfo.timeStart ? getMinutesFromMidnight(b.dueInfo.timeStart) : null;
    
    if (startA !== null && startB !== null) {
      return startA - startB;
    }
    if (startA !== null) return -1;
    if (startB !== null) return 1;
    
    if (a.dueInfo.dueDate && b.dueInfo.dueDate) {
      return new Date(a.dueInfo.dueDate).getTime() - new Date(b.dueInfo.dueDate).getTime();
    }
    if (a.dueInfo.dueDate) return -1;
    if (b.dueInfo.dueDate) return 1;

    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  };

  const sortWeeklyTasks = (a: Task, b: Task) => {
    if (a.isCompleted !== b.isCompleted) {
      return a.isCompleted ? 1 : -1;
    }
    const dayA = a.dueInfo.dueDayOfWeek !== undefined && a.dueInfo.dueDayOfWeek !== null ? a.dueInfo.dueDayOfWeek : null;
    const dayB = b.dueInfo.dueDayOfWeek !== undefined && b.dueInfo.dueDayOfWeek !== null ? b.dueInfo.dueDayOfWeek : null;
    
    if (dayA !== null && dayB !== null) {
      return dayA - dayB;
    }
    if (dayA !== null) return -1;
    if (dayB !== null) return 1;
    
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  };

  const sortMonthlyTasks = (a: Task, b: Task) => {
    if (a.isCompleted !== b.isCompleted) {
      return a.isCompleted ? 1 : -1;
    }
    const dayA = a.dueInfo.dueDayOfMonth !== undefined && a.dueInfo.dueDayOfMonth !== null ? a.dueInfo.dueDayOfMonth : null;
    const dayB = b.dueInfo.dueDayOfMonth !== undefined && b.dueInfo.dueDayOfMonth !== null ? b.dueInfo.dueDayOfMonth : null;
    
    if (dayA !== null && dayB !== null) {
      return dayA - dayB;
    }
    if (dayA !== null) return -1;
    if (dayB !== null) return 1;
    
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  };

  const sortYearlyTasks = (a: Task, b: Task) => {
    if (a.isCompleted !== b.isCompleted) {
      return a.isCompleted ? 1 : -1;
    }
    const monthA = a.dueInfo.dueMonthOfYear !== undefined && a.dueInfo.dueMonthOfYear !== null ? a.dueInfo.dueMonthOfYear : null;
    const monthB = b.dueInfo.dueMonthOfYear !== undefined && b.dueInfo.dueMonthOfYear !== null ? b.dueInfo.dueMonthOfYear : null;
    
    if (monthA !== null && monthB !== null) {
      if (monthA !== monthB) {
        return monthA - monthB;
      }
      const dayA = a.dueInfo.dueDayOfMonth !== undefined && a.dueInfo.dueDayOfMonth !== null ? a.dueInfo.dueDayOfMonth : null;
      const dayB = b.dueInfo.dueDayOfMonth !== undefined && b.dueInfo.dueDayOfMonth !== null ? b.dueInfo.dueDayOfMonth : null;
      if (dayA !== null && dayB !== null) {
        return dayA - dayB;
      }
      if (dayA !== null) return -1;
      if (dayB !== null) return 1;
    }
    if (monthA !== null) return -1;
    if (monthB !== null) return 1;
    
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  };

  const getActiveWeeklyTasks = () => {
    return db.tasks
      .filter(t => t.type === 'weekly' && !isTaskExpired(t))
      .sort(sortWeeklyTasks);
  };

  const getActiveMonthlyTasks = () => {
    return db.tasks
      .filter(t => t.type === 'monthly' && !isTaskExpired(t))
      .sort(sortMonthlyTasks);
  };

  const getActiveYearlyTasks = () => {
    return db.tasks
      .filter(t => t.type === 'yearly' && !isTaskExpired(t))
      .sort(sortYearlyTasks);
  };

  const activeWeeklyTasks = getActiveWeeklyTasks();
  const activeMonthlyTasks = getActiveMonthlyTasks();
  const activeYearlyTasks = getActiveYearlyTasks();

  // Chronologically sort daily tasks by scheduled start time
  const sortedTodayTasks = [...todayTasks].sort(sortDailyTasks);

  const getWeeklyRemaining = (task: Task) => {
    const createdAt = new Date(task.createdAt);
    const deadline = new Date(createdAt.getTime() + 7 * 24 * 3600 * 1000);
    const diff = deadline.getTime() - currentTime.getTime();
    if (diff <= 0) return 'Expired';
    const days = Math.ceil(diff / (24 * 3600 * 1000));
    return days === 1 ? '1 day left' : `${days} days left`;
  };

  const getMonthlyRemaining = () => {
    const now = currentTime;
    const year = now.getFullYear();
    const month = now.getMonth();
    const lastDay = new Date(year, month + 1, 0).getDate();
    const currentDay = now.getDate();
    const diff = lastDay - currentDay;
    if (diff <= 0) return 'Last day today';
    return `${diff} days left this month`;
  };

  const getYearlyRemaining = () => {
    const now = currentTime;
    const year = now.getFullYear();
    const lastDay = new Date(year, 11, 31);
    const diff = lastDay.getTime() - now.getTime();
    const days = Math.ceil(diff / (24 * 3600 * 1000));
    return `${days} days left this year`;
  };

  const toggleTaskComplete = (taskId: string) => {
    const todayYmd = getLocalDateString(new Date());
    setDb(prev => ({
      ...prev,
      tasks: prev.tasks.map(t => {
        if (t.id === taskId) {
          if (t.type === 'daily') {
            const completedDates = t.completedDates || [];
            const isCompletedOnToday = completedDates.includes(todayYmd) || 
              (!t.completedDates && t.isCompleted && t.completedAt && getLocalDateString(new Date(t.completedAt)) === todayYmd);
            
            let newCompletedDates: string[];
            if (isCompletedOnToday) {
              newCompletedDates = completedDates.filter(d => d !== todayYmd);
            } else {
              newCompletedDates = completedDates.includes(todayYmd) ? completedDates : [...completedDates, todayYmd];
            }
            
            return {
              ...t,
              completedDates: newCompletedDates,
              isCompleted: newCompletedDates.length > 0,
              completedAt: !isCompletedOnToday ? new Date().toISOString() : (newCompletedDates.length > 0 ? new Date(newCompletedDates[newCompletedDates.length - 1]).toISOString() : undefined),
              updatedAt: new Date().toISOString()
            };
          } else {
            return {
              ...t,
              isCompleted: !t.isCompleted,
              completedAt: !t.isCompleted ? new Date().toISOString() : undefined,
              updatedAt: new Date().toISOString()
            };
          }
        }
        return t;
      })
    }));
    onToast('Task status updated successfully!', 'success');
  };

  return (
    <div className="space-y-6 pb-24 animate-fade-in" id="home-dashboard-container">
      {/* Top Greeting & Unified Quick Capture Header */}
      <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shadow-sm animate-fade-in" id="dashboard-header-section">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100 font-sans">
            {getGreeting()}, Explorer
          </h1>
          <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-[#8B949E] font-mono">
            <span>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</span>
            <span className="text-[#30363D]/60">•</span>
            <span className="flex items-center gap-1.5 text-[#FFD60A]">
              <Clock size={13} className="animate-pulse shrink-0" />
              <span>UTC {new Date().toISOString().substring(11, 16)}</span>
            </span>
          </div>
        </div>

        {/* Unified Plus/Capture Trigger - Moved from bottom to header */}
        <button
          onClick={() => setIsCapturing(true)}
          className="bg-[#FFD60A] hover:bg-[#FFD60A]/90 text-[#0D1117] font-extrabold text-xs px-4.5 py-2.5 rounded-xl transition-all cursor-pointer font-mono shrink-0 flex items-center gap-2 hover:scale-[1.02] active:scale-95 shadow-md group"
          id="quick-capture-header-btn"
        >
          <Plus size={15} className="transition-transform group-hover:rotate-90 stroke-[3]" />
          <span>Quick Capture</span>
        </button>
      </div>

      {/* Focus Clock (Hour-by-Hour Tracker) */}
      <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 shadow-sm animate-fade-in" id="focus-clock-widget">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          
          {/* Left: Interactive Hour Selector and Status */}
          <div className="space-y-1.5 flex-1">
            <span className="text-[10px] tracking-wider uppercase font-bold text-[#FFD60A] font-mono flex items-center gap-1.5">
              <Clock size={12} className="text-[#FFD60A]" /> Hourly Focus Clock
            </span>
            
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedHour(prev => (prev === 0 ? 23 : prev - 1))}
                className="p-1 rounded-lg bg-[#1C2128] border border-[#30363D] text-[#8B949E] hover:text-slate-100 hover:border-[#FFD60A] transition-colors cursor-pointer"
                title="Previous Hour"
              >
                <ChevronLeft size={16} />
              </button>
              
              <h3 className="font-bold text-slate-100 text-sm md:text-base min-w-[170px] text-center font-mono bg-[#1C2128]/60 border border-[#30363D]/40 px-3 py-1 rounded-xl">
                {getHourRangeLabel(selectedHour)}
              </h3>
              
              <button
                type="button"
                onClick={() => setSelectedHour(prev => (prev === 23 ? 0 : prev + 1))}
                className="p-1 rounded-lg bg-[#1C2128] border border-[#30363D] text-[#8B949E] hover:text-slate-100 hover:border-[#FFD60A] transition-colors cursor-pointer"
                title="Next Hour"
              >
                <ChevronRight size={16} />
              </button>

              {selectedHour !== currentRealHour && (
                <button
                  type="button"
                  onClick={() => setSelectedHour(currentRealHour)}
                  className="px-2 py-1 text-[9px] font-mono font-bold bg-[#FFD60A]/10 text-[#FFD60A] border border-[#FFD60A]/20 rounded-lg hover:bg-[#FFD60A]/20 transition-all cursor-pointer active:scale-95 shrink-0"
                >
                  Now
                </button>
              )}
            </div>

            {/* Selection Status Display */}
            <div className="text-xs text-[#8B949E] mt-1">
              {(() => {
                const log = (db.hourLogs || []).find(l => l.date === getLocalDateString() && l.hour === selectedHour);
                if (log) {
                  return (
                    <span className="inline-flex items-center flex-wrap gap-1">
                      <span>Evaluation:</span>
                      <strong className={`uppercase font-mono tracking-wide whitespace-nowrap inline-flex items-center gap-1 ${
                        log.status === 'productive' ? 'text-emerald-400' : log.status === 'neutral' ? 'text-amber-400' : 'text-rose-400'
                      }`}>
                        <span className="text-[12px] leading-none shrink-0">{log.status === 'productive' ? '🟢' : log.status === 'neutral' ? '🟡' : '🔴'}</span>
                        <span>{log.status === 'productive' ? 'Productive' : log.status === 'neutral' ? 'Neutral' : 'Time Waste'}</span>
                      </strong>
                    </span>
                  );
                }
                return <span className="italic text-[#8B949E]/70">No evaluation logged yet for this hour block.</span>;
              })()}
            </div>
          </div>

          {/* Right: Three Beautiful Buttons */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0" id="hour-evaluation-buttons">
            {[
              { status: 'productive' as const, label: 'Productive', color: 'emerald' },
              { status: 'neutral' as const, label: 'Neutral', color: 'amber' },
              { status: 'waste' as const, label: 'Time Waste', color: 'rose' }
            ].map(item => {
              const log = (db.hourLogs || []).find(l => l.date === getLocalDateString() && l.hour === selectedHour);
              const isSelected = log?.status === item.status;
              
              return (
                <button
                  key={item.status}
                  type="button"
                  onClick={() => logHourStatus(item.status)}
                  className={`px-3 py-2 text-[11px] font-mono font-bold rounded-xl border cursor-pointer transition-all hover:scale-[1.02] active:scale-[0.98] whitespace-nowrap inline-flex items-center justify-center gap-1 ${
                    isSelected 
                      ? item.status === 'productive' 
                        ? 'bg-emerald-500 text-[#0D1117] border-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                        : item.status === 'neutral'
                        ? 'bg-amber-500 text-[#0D1117] border-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                        : 'bg-rose-500 text-[#0D1117] border-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.3)]'
                      : `bg-[#1C2128] border-[#30363D] text-slate-300 hover:border-[#FFD60A]/40`
                  }`}
                >
                  <span className="text-[12px] leading-none shrink-0">{item.status === 'productive' ? '🟢' : item.status === 'neutral' ? '🟡' : '🔴'}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

        </div>

        {/* Dynamic Segmented Progress Strip for Today's Logs */}
        {(() => {
          const todayLogs = (db.hourLogs || []).filter(l => l.date === getLocalDateString());
          if (todayLogs.length > 0) {
            const prodCount = todayLogs.filter(l => l.status === 'productive').length;
            const neutCount = todayLogs.filter(l => l.status === 'neutral').length;
            const wasteCount = todayLogs.filter(l => l.status === 'waste').length;
            const total = todayLogs.length;

            const prodPercent = (prodCount / total) * 100;
            const neutPercent = (neutCount / total) * 100;
            const wastePercent = (wasteCount / total) * 100;

            return (
              <div className="mt-4 pt-3.5 border-t border-[#30363D]/50">
                <div className="flex justify-between items-center text-[10px] font-mono text-[#8B949E] mb-1.5">
                  <span>Today's Focus Mix ({total} hours logged)</span>
                  <span className="flex items-center gap-2">
                    <span className="text-emerald-400">P: {prodCount}</span>
                    <span className="text-amber-400">N: {neutCount}</span>
                    <span className="text-rose-400">W: {wasteCount}</span>
                  </span>
                </div>
                <div className="w-full h-2 rounded-full overflow-hidden flex bg-[#1C2128]">
                  {prodPercent > 0 && <div className="h-full bg-emerald-500 transition-all" style={{ width: `${prodPercent}%` }} title={`Productive: ${Math.round(prodPercent)}%`} />}
                  {neutPercent > 0 && <div className="h-full bg-amber-500 transition-all" style={{ width: `${neutPercent}%` }} title={`Neutral: ${Math.round(neutPercent)}%`} />}
                  {wastePercent > 0 && <div className="h-full bg-rose-500 transition-all" style={{ width: `${wastePercent}%` }} title={`Time Waste: ${Math.round(wastePercent)}%`} />}
                </div>
              </div>
            );
          }
          return null;
        })()}
      </div>

      {/* Journal Widget */}
      <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 relative overflow-hidden" id="home-journal-widget">
        <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4">
          <div className="space-y-2">
            <span className="text-[10px] tracking-wider uppercase font-bold text-[#FFD60A] font-mono">Daily Reflection</span>
            {todayJournal ? (
              <div>
                <h3 className="font-semibold text-slate-200 text-base">Today: {todayJournal.title || 'Untitled reflection'}</h3>
                <p className="text-sm text-[#8B949E] mt-1 line-clamp-1 italic">
                  "{todayJournal.learnings || todayJournal.body.replace(/<[^>]*>/g, '') || 'Written with calm reflection...'}"
                </p>
              </div>
            ) : (
              <div>
                <h3 className="font-semibold text-slate-200 text-lg">Your brain is waiting.</h3>
                <p className="text-sm text-[#8B949E] mt-1">Capture today's insights, learnings, and mental logs.</p>
              </div>
            )}
            <button 
              onClick={() => {
                setJournalDate(todayStr);
                setActiveTab('journal');
              }}
              className="mt-3 inline-flex items-center space-x-2 text-xs text-[#FFD60A] font-mono hover:underline group cursor-pointer"
              id="write-journal-cta"
            >
              <span>{todayJournal ? 'View Journal Entry' : "Write Today's Journal"}</span>
              <ChevronRight size={14} className="group-hover:translate-x-1 transition-transform" />
            </button>
          </div>

          {/* 7-day Tracker Strip */}
          <div className="flex flex-col space-y-2" id="reflection-streak-tracker">
            <span className="text-xs font-mono text-[#8B949E] self-start md:self-end flex items-center gap-1">
              <Zap size={14} className="text-[#FFD60A] fill-[#FFD60A]" /> Streak: <strong className="text-slate-100">{streak} days</strong>
            </span>
            <div className="flex space-x-2">
              {weekStrip.map((day, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setJournalDate(day.dateStr);
                    setActiveTab('journal');
                  }}
                  className={`w-10 h-12 rounded-xl flex flex-col items-center justify-center border transition-all ${
                    day.written
                      ? 'bg-[#2A240A] border-[#FFD60A] text-[#FFD60A]'
                      : 'bg-[#161B22] border-[#30363D] text-[#8B949E] hover:border-[#FFD60A]'
                  }`}
                  title={`${day.name}: ${day.written ? 'Completed' : 'Missed'}`}
                >
                  <span className="text-[10px] font-bold font-mono uppercase">{day.name.substring(0, 2)}</span>
                  <span className="text-xs font-bold mt-1">{day.written ? '✓' : '○'}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Live Day focus tracker dashboard (Today's Schedule Progress) */}
      <LiveTaskTracker 
        tasks={db.tasks} 
        currentTime={currentTime} 
        onToggleComplete={toggleTaskComplete} 
      />

      {/* Pinned Notes Widget (Placed directly below Today Schedule Progress) */}
      <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 animate-fade-in" id="pinned-notes-widget">
        <div className="flex justify-between items-center mb-4">
          <span className="text-xs font-bold font-mono tracking-wide uppercase text-[#FFD60A] flex items-center gap-1.5">
            <Bookmark size={14} className="text-[#FFD60A] fill-[#FFD60A]" /> Pinned Knowledge
          </span>
          <span className="text-xs font-mono text-[#8B949E]">
            {db.notes.filter(n => n.isPinned && !n.isDeleted).length} Pinned
          </span>
        </div>
        
        {db.notes.filter(n => n.isPinned && !n.isDeleted).slice(0, 3).length === 0 ? (
          <div className="text-center py-6 text-sm text-[#8B949E] font-mono">
            Pin important thoughts to keep them handy.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {db.notes.filter(n => n.isPinned && !n.isDeleted).slice(0, 3).map(note => (
              <button
                key={note.id}
                onClick={() => {
                  setSelectedNoteId(note.id);
                  setActiveTab('notes');
                }}
                className="w-full text-left bg-[#1C2128] border border-[#30363D] hover:border-[#FFD60A] rounded-xl p-3.5 transition-all group cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="flex justify-between items-start gap-2">
                    <h4 className="font-semibold text-sm text-slate-200 line-clamp-1 group-hover:text-[#FFD60A] transition-colors">
                      {note.title}
                    </h4>
                    <span className="text-[10px] text-[#8B949E] font-mono shrink-0">
                      {new Date(note.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                  </div>
                  <p className="text-xs text-[#8B949E] mt-1.5 line-clamp-2" dangerouslySetInnerHTML={{ __html: note.body }} />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Grid: Tasks & Stats (Daily task, etc.) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5" id="dashboard-bento-grid">
        {/* Life Horizons Tasks Hub */}
        <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 flex flex-col justify-between min-h-[320px]" id="today-tasks-widget">
          <div>
            <div className="flex flex-col gap-3 pb-3 border-b border-[#30363D]/60 mb-4">
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold font-mono tracking-wide uppercase text-[#FFD60A]">Life Horizons</span>
                <span className="text-[10px] text-[#8B949E] font-mono">
                  {activeHorizon === 'daily' && `${todayTasks.filter(t => t.isCompleted).length}/${todayTasks.length} Done`}
                  {activeHorizon === 'weekly' && `${activeWeeklyTasks.filter(t => t.isCompleted).length}/${activeWeeklyTasks.length} Done`}
                  {activeHorizon === 'monthly' && `${activeMonthlyTasks.filter(t => t.isCompleted).length}/${activeMonthlyTasks.length} Done`}
                  {activeHorizon === 'yearly' && `${activeYearlyTasks.filter(t => t.isCompleted).length}/${activeYearlyTasks.length} Done`}
                </span>
              </div>

              {/* Responsive Mini Tabs for Horizons */}
              <div className="flex bg-[#1C2128] p-1 rounded-xl border border-[#30363D]/60 gap-1">
                {(['daily', 'weekly', 'monthly', 'yearly'] as const).map(horizon => {
                  let count = 0;
                  if (horizon === 'daily') count = todayTasks.filter(t => !t.isCompleted).length;
                  if (horizon === 'weekly') count = activeWeeklyTasks.filter(t => !t.isCompleted).length;
                  if (horizon === 'monthly') count = activeMonthlyTasks.filter(t => !t.isCompleted).length;
                  if (horizon === 'yearly') count = activeYearlyTasks.filter(t => !t.isCompleted).length;

                  return (
                    <button
                      key={horizon}
                      onClick={() => setActiveHorizon(horizon)}
                      type="button"
                      className={`flex-1 py-1 rounded-lg text-[10px] font-mono font-bold uppercase transition-all cursor-pointer flex items-center justify-center gap-1 ${
                        activeHorizon === horizon
                          ? 'bg-[#242212] text-[#FFD60A] border border-[#FFD60A]/20'
                          : 'text-[#8B949E] hover:text-slate-200 hover:bg-[#30363D]/20 border border-transparent'
                      }`}
                    >
                      <span>{horizon}</span>
                      {count > 0 && (
                        <span className="bg-[#FFD60A] text-[#0D1117] text-[8px] font-mono font-extrabold px-1.5 py-0.2 rounded-full leading-none">
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* List Render block based on Active Horizon */}
            {activeHorizon === 'daily' && (
              <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
                {sortedTodayTasks.length === 0 ? (
                  <div className="text-center py-10 text-xs font-mono text-[#8B949E]">
                    No daily tasks scheduled for today.
                  </div>
                ) : (
                  sortedTodayTasks.map(task => (
                    <div 
                      key={task.id} 
                      className={`p-3 border rounded-xl flex flex-col gap-1.5 transition-all ${
                        task.isCompleted ? 'bg-[#1C2128]/30 border-[#30363D]/60 opacity-60' : 'bg-[#1C2128] border-[#30363D] hover:border-[#FFD60A]/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                          <button
                            onClick={() => toggleTaskComplete(task.id)}
                            className={`w-4 h-4 rounded-full border flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                              task.isCompleted 
                                ? 'bg-[#3FB950] border-[#3FB950]' 
                                : 'border-[#30363D] hover:border-[#FFD60A]'
                            }`}
                          >
                            {task.isCompleted && <Check size={10} className="text-[#0D1117] stroke-[3]" />}
                          </button>
                          <span className={`text-xs font-bold text-slate-200 truncate ${task.isCompleted ? 'line-through text-[#8B949E]' : ''}`}>
                            {task.title}
                          </span>
                        </div>
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          task.priority === 'high' ? 'bg-[#F85149]' : task.priority === 'medium' ? 'bg-[#D29922]' : 'bg-[#FFD60A]'
                        }`} />
                      </div>

                      {/* Playhead progress tracker */}
                      {task.dueInfo.timeStart && (
                        <div className="border-t border-[#30363D]/40 pt-1">
                          <TaskProgressLine task={task} currentMinutes={currentTime.getHours() * 60 + currentTime.getMinutes()} />
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {activeHorizon === 'weekly' && (
              <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
                {activeWeeklyTasks.length === 0 ? (
                  <div className="text-center py-10 text-xs font-mono text-[#8B949E]">
                    No active weekly milestones mapped.
                  </div>
                ) : (
                  activeWeeklyTasks.map(task => (
                    <div 
                      key={task.id} 
                      className={`p-3 border rounded-xl flex flex-col gap-1.5 transition-all ${
                        task.isCompleted ? 'bg-[#1C2128]/30 border-[#30363D]/60 opacity-60' : 'bg-[#1C2128] border-[#30363D] hover:border-[#FFD60A]/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                          <button
                            onClick={() => toggleTaskComplete(task.id)}
                            className={`w-4 h-4 rounded-lg border flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                              task.isCompleted 
                                ? 'bg-[#3FB950] border-[#3FB950]' 
                                : 'border-[#30363D] hover:border-[#FFD60A]'
                            }`}
                          >
                            {task.isCompleted && <Check size={10} className="text-[#0D1117] stroke-[3]" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <span className={`text-xs font-bold text-slate-200 block truncate ${task.isCompleted ? 'line-through text-[#8B949E]' : ''}`}>
                              {task.title}
                            </span>
                            <span className="text-[9px] font-mono text-[#8B949E]">
                              📁 {task.subcategory} • {getWeeklyRemaining(task)}
                            </span>
                          </div>
                        </div>
                        <span className={`px-1.5 py-0.5 rounded text-[8px] font-mono border uppercase shrink-0 ${
                          task.priority === 'high' ? 'bg-[#F85149]/10 text-[#F85149] border-[#F85149]/20' : task.priority === 'medium' ? 'bg-[#D29922]/10 text-[#D29922] border-[#D29922]/20' : 'bg-[#FFD60A]/10 text-[#FFD60A] border-[#FFD60A]/20'
                        }`}>
                          {task.priority}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeHorizon === 'monthly' && (
              <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
                {activeMonthlyTasks.length === 0 ? (
                  <div className="text-center py-10 text-xs font-mono text-[#8B949E]">
                    No active monthly horizons mapped.
                  </div>
                ) : (
                  activeMonthlyTasks.map(task => (
                    <div 
                      key={task.id} 
                      className={`p-3 border rounded-xl flex flex-col gap-1.5 transition-all ${
                        task.isCompleted ? 'bg-[#1C2128]/30 border-[#30363D]/60 opacity-60' : 'bg-[#1C2128] border-[#30363D] hover:border-[#FFD60A]/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                          <button
                            onClick={() => toggleTaskComplete(task.id)}
                            className={`w-4 h-4 rounded-lg border flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                              task.isCompleted 
                                ? 'bg-[#3FB950] border-[#3FB950]' 
                                : 'border-[#30363D] hover:border-[#FFD60A]'
                            }`}
                          >
                            {task.isCompleted && <Check size={10} className="text-[#0D1117] stroke-[3]" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <span className={`text-xs font-bold text-slate-200 block truncate ${task.isCompleted ? 'line-through text-[#8B949E]' : ''}`}>
                              {task.title}
                            </span>
                            <span className="text-[9px] font-mono text-[#8B949E]">
                              📁 {task.subcategory} • {getMonthlyRemaining()}
                            </span>
                          </div>
                        </div>
                        <span className={`px-1.5 py-0.5 rounded text-[8px] font-mono border uppercase shrink-0 ${
                          task.priority === 'high' ? 'bg-[#F85149]/10 text-[#F85149] border-[#F85149]/20' : task.priority === 'medium' ? 'bg-[#D29922]/10 text-[#D29922] border-[#D29922]/20' : 'bg-[#FFD60A]/10 text-[#FFD60A] border-[#FFD60A]/20'
                        }`}>
                          {task.priority}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeHorizon === 'yearly' && (
              <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
                {activeYearlyTasks.length === 0 ? (
                  <div className="text-center py-10 text-xs font-mono text-[#8B949E]">
                    No active yearly roadmaps mapped.
                  </div>
                ) : (
                  activeYearlyTasks.map(task => (
                    <div 
                      key={task.id} 
                      className={`p-3 border rounded-xl flex flex-col gap-1.5 transition-all ${
                        task.isCompleted ? 'bg-[#1C2128]/30 border-[#30363D]/60 opacity-60' : 'bg-[#1C2128] border-[#30363D] hover:border-[#FFD60A]/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                          <button
                            onClick={() => toggleTaskComplete(task.id)}
                            className={`w-4 h-4 rounded-lg border flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                              task.isCompleted 
                                ? 'bg-[#3FB950] border-[#3FB950]' 
                                : 'border-[#30363D] hover:border-[#FFD60A]'
                            }`}
                          >
                            {task.isCompleted && <Check size={10} className="text-[#0D1117] stroke-[3]" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <span className={`text-xs font-bold text-slate-200 block truncate ${task.isCompleted ? 'line-through text-[#8B949E]' : ''}`}>
                              {task.title}
                            </span>
                            <span className="text-[9px] font-mono text-[#8B949E]">
                              📁 {task.subcategory} • {getYearlyRemaining()}
                            </span>
                          </div>
                        </div>
                        <span className={`px-1.5 py-0.5 rounded text-[8px] font-mono border uppercase shrink-0 ${
                          task.priority === 'high' ? 'bg-[#F85149]/10 text-[#F85149] border-[#F85149]/20' : task.priority === 'medium' ? 'bg-[#D29922]/10 text-[#D29922] border-[#D29922]/20' : 'bg-[#FFD60A]/10 text-[#FFD60A] border-[#FFD60A]/20'
                        }`}>
                          {task.priority}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
          <button 
            onClick={() => setActiveTab('tasks')}
            className="mt-4 text-xs font-mono text-[#8B949E] hover:text-[#FFD60A] flex items-center space-x-1 hover:underline cursor-pointer"
          >
            <CheckSquare size={14} />
            <span>Manage schedules and view full timeline</span>
          </button>
        </div>

        {/* Brain Stats Widget */}
        <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 flex flex-col justify-between" id="brain-stats-widget">
          <div>
            <div className="flex justify-between items-center mb-4">
              <span className="text-xs font-bold font-mono tracking-wide uppercase text-[#FFD60A]">Brain Metrics</span>
              <BarChart2 size={16} className="text-[#8B949E]" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-3">
                <span className="text-xs text-[#8B949E] font-mono">Total Thoughts</span>
                <p className="text-2xl font-bold text-slate-100 mt-1">{db.notes.length}</p>
              </div>
              <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-3">
                <span className="text-xs text-[#8B949E] font-mono">Journal Streak</span>
                <p className="text-2xl font-bold text-slate-100 mt-1 flex items-center gap-1">
                  {streak} <span className="text-xs text-[#FFD60A] font-mono">🔥</span>
                </p>
              </div>
              <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-3 col-span-2">
                <span className="text-xs text-[#8B949E] font-mono">Weekly Completion</span>
                <div className="flex items-center justify-between mt-1">
                  <p className="text-lg font-bold text-slate-100">{taskStats.percent}%</p>
                  <span className="text-[10px] font-mono text-[#8B949E]">({taskStats.completed}/{taskStats.total} done)</span>
                </div>
                <div className="w-full bg-[#161B22] rounded-full h-1.5 mt-1.5 overflow-hidden">
                  <div 
                    className="bg-[#FFD60A] h-full transition-all duration-500" 
                    style={{ width: `${taskStats.percent}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
          {topTags.length > 0 && (
            <div className="flex items-center space-x-2 mt-4 text-xs">
              <span className="text-[#8B949E] font-mono">Core Focus:</span>
              <div className="flex space-x-1.5">
                {topTags.map(tag => (
                  <span 
                    key={tag.name}
                    className="px-2 py-0.5 rounded-full font-mono text-[10px] border"
                    style={{ borderColor: `${tag.color}40`, backgroundColor: `${tag.color}15`, color: tag.color }}
                  >
                    #{tag.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Cognitive Recent Activities Feed */}
      <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 flex flex-col h-[380px] animate-fade-in" id="recent-activity-widget">
        <div className="flex justify-between items-center mb-4 shrink-0">
          <span className="text-xs font-bold font-mono tracking-wide uppercase text-[#FFD60A] flex items-center gap-1.5">
            <Activity size={14} /> Cognitive Activity
          </span>
          <span className="text-xs font-mono text-[#8B949E]">
            {totalActivitiesCount} Total
          </span>
        </div>
        
        <div className="space-y-4 overflow-y-auto pr-1 flex-1">
          {groupedActivities.length === 0 ? (
            <div className="text-center py-10 text-sm text-[#8B949E] font-mono">
              No recent activity. Start exploring your brain!
            </div>
          ) : (
            groupedActivities.map((group, gIdx) => (
              <div key={gIdx} className="space-y-2">
                <div className="sticky top-0 bg-[#161B22] py-1 z-10 flex justify-between items-center border-b border-[#30363D]/40 mb-1.5">
                  <span className="text-[10px] font-bold font-mono text-[#FFD60A] uppercase tracking-wider">
                    {group.dateLabel}
                  </span>
                  <span className="text-[9px] font-mono text-[#8B949E]">
                    {group.activities.length} {group.activities.length === 1 ? 'activity' : 'activities'}
                  </span>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {group.activities.map((act, idx) => {
                    // Dynamically render matching icon based on activity type
                    let ActIcon = Activity;
                    let iconColor = "text-[#FFD60A]";
                    if (act.type === 'note') {
                      ActIcon = BookOpen;
                      iconColor = "text-[#388BFD]"; // Blue
                    } else if (act.type === 'journal') {
                      ActIcon = Sun;
                      iconColor = "text-[#7EE787]"; // Green
                    } else if (act.type === 'task') {
                      ActIcon = CheckSquare;
                      iconColor = "text-[#D29922]"; // Yellow/Orange
                    } else if (act.type === 'habit') {
                      ActIcon = Zap;
                      iconColor = "text-[#FF7B72]"; // Red/Coral
                    }

                    return (
                      <button
                        key={idx}
                        onClick={act.action}
                        className="w-full text-left bg-[#1C2128] border border-[#30363D] hover:border-[#FFD60A] rounded-xl p-3 flex justify-between items-center transition-all cursor-pointer hover:bg-[#30363D]/20 group"
                      >
                        <div className="flex items-center space-x-3 min-w-0 flex-1">
                          <span className={`p-1.5 rounded-lg bg-[#161B22] border border-[#30363D] shrink-0 group-hover:border-[#FFD60A]/40 transition-colors`}>
                            <ActIcon size={12} className={iconColor} />
                          </span>
                          <span className="text-xs font-mono text-slate-200 truncate pr-2 group-hover:text-slate-100 transition-colors">
                            {act.title}
                          </span>
                        </div>
                        <span className="text-[10px] text-[#8B949E] font-mono whitespace-nowrap ml-2 shrink-0">
                          {new Date(act.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Quick Capture Panel / Floating action Trigger */}
      {isCapturing && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-[1000] animate-fade-in">
          <div className="bg-[#161B22] border border-[#30363D] rounded-2xl w-full max-w-md p-5 shadow-2xl relative">
            <h3 className="font-bold text-slate-100 text-lg mb-2 flex items-center gap-2">
              <Plus size={20} className="text-[#FFD60A]" /> Fast Brain Capture
            </h3>
            <p className="text-xs text-[#8B949E] mb-4">
              Write any thought. It will immediately land in your inbox.
            </p>
            <form onSubmit={handleQuickSubmit} className="space-y-4">
              <textarea
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                placeholder="Type absolute core thoughts, sudden inspiration, ideas..."
                rows={4}
                className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-3 text-sm text-slate-200 focus:outline-none focus:border-[#FFD60A] placeholder-[#8B949E] font-sans resize-none"
                autoFocus
                required
              />
              <div className="flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setIsCapturing(false)}
                  className="px-4 py-2 bg-transparent text-xs font-mono text-[#8B949E] hover:text-slate-200 hover:bg-[#30363D] rounded-lg border border-[#30363D] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#FFD60A] text-xs font-mono text-[#0D1117] font-bold hover:bg-[#FFD60A]/90 rounded-lg transition-colors cursor-pointer"
                >
                  Save Mind Log
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
