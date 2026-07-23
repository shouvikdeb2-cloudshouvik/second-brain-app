import React, { useState, useEffect, useRef } from 'react';
import { Task } from '../types';
import { DatabaseState } from '../utils/storage';
import { 
  CheckSquare, Calendar, RefreshCw, BarChart2, Plus, Trash2, 
  ChevronLeft, ChevronRight, AlertCircle, Clock, Award, Check,
  Edit, AlertTriangle, TrendingUp, Target, Activity, Sparkles
} from 'lucide-react';
import { 
  LiveTaskTracker, 
  TaskProgressLine, 
  getMinutesFromMidnight 
} from './TaskTimeProgress';

interface TasksTabProps {
  db: DatabaseState;
  setDb: React.Dispatch<React.SetStateAction<DatabaseState>>;
  onToast: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

const PRIORITY_COLORS = {
  low: { border: 'border-[#FFD60A]/20', bg: 'bg-[#FFD60A]/5', text: 'text-[#FFD60A]' },
  medium: { border: 'border-[#D29922]/20', bg: 'bg-[#D29922]/5', text: 'text-[#D29922]' },
  high: { border: 'border-[#F85149]/20', bg: 'bg-[#F85149]/5', text: 'text-[#F85149]' }
};

const formatTimeForDisplay = (timeStr: string) => {
  if (!timeStr) return '--:--';
  const parts = timeStr.split(':');
  if (parts.length < 2) return timeStr;
  const h = parseInt(parts[0], 10);
  const mins = parts[1];
  const ampm = h >= 12 ? 'PM' : 'AM';
  const displayH = h % 12 || 12;
  return `${displayH}:${mins} ${ampm}`;
};

export default function TasksTab({
  db,
  setDb,
  onToast
}: TasksTabProps) {
  const [activeCategory, setActiveCategory] = useState<'all' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'reports'>('all');
  
  const getLocalDateString = (d: Date = new Date()) => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };
  
  // Real-time ticking clock for syncing time progress
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 10000); // 10 second ticking interval is highly performant and keeps everything perfectly in sync
    return () => clearInterval(timer);
  }, []);
  
  // Navigation indexes for weekly / monthly nav
  const [currentWeekOffset, setCurrentWeekOffset] = useState(0);
  const [currentMonthOffset, setCurrentMonthOffset] = useState(0);

  // Form states
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskSubcat, setTaskSubcat] = useState('Personal');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [taskTimeStart, setTaskTimeStart] = useState('');
  const [taskTimeEnd, setTaskTimeEnd] = useState('');
  const [taskDueDate, setTaskDueDate] = useState(''); // format: YYYY-MM-DD
  const [taskRepeatDays, setTaskRepeatDays] = useState<number[]>([]); // Mon-Sun [1,2...]
  const [taskHorizon, setTaskHorizon] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');
  const [taskDailyMode, setTaskDailyMode] = useState<'one-time' | 'repeat'>('one-time');

  // Edit Task Modal states
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editSubcat, setEditSubcat] = useState('');
  const [editPriority, setEditPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [editType, setEditType] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');
  const [editTimeStart, setEditTimeStart] = useState('');
  const [editTimeEnd, setEditTimeEnd] = useState('');
  const [editDueDate, setEditDueDate] = useState(''); // format: YYYY-MM-DD
  const [editRepeatDays, setEditRepeatDays] = useState<number[]>([]);
  const [editDailyMode, setEditDailyMode] = useState<'one-time' | 'repeat'>('one-time');

  const startEditTask = (task: Task) => {
    setEditingTask(task);
    setEditTitle(task.title);
    setEditDesc(task.description || '');
    setEditSubcat(task.subcategory);
    setEditPriority(task.priority);
    setEditType(task.type);
    setEditTimeStart(task.dueInfo.timeStart || '');
    setEditTimeEnd(task.dueInfo.timeEnd || '');
    setEditDueDate(task.dueInfo.dueDate || '');
    setEditRepeatDays(task.dueInfo.repeatDays || []);
    setEditDailyMode(task.dueInfo.repeatDays && task.dueInfo.repeatDays.length > 0 ? 'repeat' : 'one-time');
  };

  useEffect(() => {
    if (activeCategory !== 'all' && activeCategory !== 'reports') {
      setTaskHorizon(activeCategory);
    }
  }, [activeCategory]);

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;
    if (!editTitle.trim()) {
      onToast('Task title is required!', 'warning');
      return;
    }

    setDb(prev => ({
      ...prev,
      tasks: prev.tasks.map(t => t.id === editingTask.id ? {
        ...t,
        title: editTitle.trim(),
        description: editDesc.trim(),
        subcategory: editSubcat.trim() || 'Personal',
        priority: editPriority,
        type: editType,
        dueInfo: {
          timeStart: editType === 'daily' && editTimeStart ? editTimeStart : undefined,
          timeEnd: editType === 'daily' && editTimeEnd ? editTimeEnd : undefined,
          dueDate: editType === 'daily' && editDailyMode === 'one-time' && editDueDate ? editDueDate : undefined,
          repeatDays: editType === 'daily' && editDailyMode === 'repeat' && editRepeatDays.length > 0 ? editRepeatDays : undefined,
        },
        updatedAt: new Date().toISOString()
      } : t)
    }));

    setEditingTask(null);
    onToast('Task configuration updated successfully!', 'success');
  };

  // Add new task
  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) {
      onToast('Task title is required!', 'warning');
      return;
    }

    const currentHorizon = activeCategory === 'all' ? taskHorizon : (activeCategory === 'reports' ? 'daily' : activeCategory);

    const newTask: Task = {
      id: 'task-' + Date.now(),
      type: currentHorizon,
      subcategory: taskSubcat.trim() || 'Personal',
      title: taskTitle.trim(),
      description: taskDesc.trim(),
      isCompleted: false,
      priority: taskPriority,
      sortOrder: db.tasks.length,
      dueInfo: {
        timeStart: currentHorizon === 'daily' && taskTimeStart ? taskTimeStart : undefined,
        timeEnd: currentHorizon === 'daily' && taskTimeEnd ? taskTimeEnd : undefined,
        dueDate: currentHorizon === 'daily' && taskDailyMode === 'one-time' && taskDueDate ? taskDueDate : undefined,
        repeatDays: currentHorizon === 'daily' && taskDailyMode === 'repeat' && taskRepeatDays.length > 0 ? taskRepeatDays : undefined,
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    setDb(prev => ({
      ...prev,
      tasks: [newTask, ...prev.tasks]
    }));

    // Reset inputs
    setTaskTitle('');
    setTaskDesc('');
    setTaskTimeStart('');
    setTaskTimeEnd('');
    setTaskDueDate('');
    setTaskRepeatDays([]);
    setTaskDailyMode('one-time');
    onToast('Task structure initialized successfully.', 'success');
  };

  // Toggle complete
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
    onToast('Task status toggled!', 'success');
  };

  const deleteTask = (taskId: string) => {
    setDb(prev => ({
      ...prev,
      tasks: prev.tasks.filter(t => t.id !== taskId)
    }));
    onToast('Task deleted successfully.', 'warning');
  };

  // Filter schedules
  const getDailyTasks = () => {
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

  const isTaskExpired = (t: Task) => {
    if (t.isCompleted) return false;
    const createdAt = new Date(t.createdAt);
    const now = currentTime;

    if (t.type === 'daily') {
      if (t.dueInfo.dueDate) {
        const todayStr = getLocalDateString(now); // YYYY-MM-DD
        return t.dueInfo.dueDate < todayStr;
      }
      if (t.dueInfo.repeatDays && t.dueInfo.repeatDays.length > 0) return false; // repeating daily tasks don't accumulate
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

  // Get overdue/expired tasks (past their deadlines/horizons)
  const getExpiredTasks = () => {
    return db.tasks.filter(t => !t.isCompleted && isTaskExpired(t));
  };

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

  const dailyTasks = getDailyTasks();
  const expiredTasks = getExpiredTasks();

  // Sort daily tasks chronologically by start time so that tasks are ordered from morning to night.
  // Timed tasks are placed at the top, and untimed tasks are kept at the bottom of the schedule.
  const sortedDailyTasks = [...dailyTasks].sort(sortDailyTasks);

  // Weekly Sub-categories
  const weeklySubcategories = Array.from(new Set(db.tasks.filter(t => t.type === 'weekly').map(t => t.subcategory)));
  if (!weeklySubcategories.includes('Personal')) weeklySubcategories.push('Personal');
  if (!weeklySubcategories.includes('Business Development')) weeklySubcategories.push('Business Development');

  // Month navigation helpers
  const getMonthName = (offset: number) => {
    const d = new Date();
    d.setMonth(d.getMonth() + offset);
    return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  };

  // Calculate Weighted Productivity Score
  const calculateProductivityScore = () => {
    const total = db.tasks.length;
    if (total === 0) return 100;
    const completed = db.tasks.filter(t => t.isCompleted);
    
    // Weighted by priority: high=3, medium=2, low=1
    let totalWeight = 0;
    let completedWeight = 0;

    db.tasks.forEach(t => {
      const w = t.priority === 'high' ? 3 : t.priority === 'medium' ? 2 : 1;
      totalWeight += w;
      if (t.isCompleted) completedWeight += w;
    });

    return Math.round((completedWeight / totalWeight) * 100);
  };

  const productivityScore = calculateProductivityScore();

  return (
    <div className="space-y-6 pb-24 animate-fade-in" id="tasks-tab-container">
      
      {/* Tab Select Header */}
      <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-4 flex flex-wrap gap-2 justify-between items-center">
        <div className="flex flex-wrap gap-1">
          {(['all', 'daily', 'weekly', 'monthly', 'yearly', 'reports'] as const).map(cat => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`px-4 py-1.5 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition-all cursor-pointer ${
                activeCategory === cat
                  ? 'bg-[#242212] text-[#FFD60A] border border-[#FFD60A]/40'
                  : 'text-[#8B949E] hover:text-slate-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {activeCategory !== 'reports' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* Left Column: Form & Adder (5/12 width) */}
          <div className="lg:col-span-5 bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4">
            <h3 className="font-bold text-slate-200 text-sm flex items-center gap-2 border-b border-[#30363D] pb-3">
              <Plus size={16} className="text-[#FFD60A]" /> Schedule New Task
            </h3>
            <form onSubmit={handleAddTask} className="space-y-3.5">
              <div>
                <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Title</label>
                <input
                  type="text"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Review weekly plans..."
                  className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A]"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Sub-Category</label>
                <input
                  type="text"
                  value={taskSubcat}
                  onChange={(e) => setTaskSubcat(e.target.value)}
                  placeholder="e.g. Personal, Work, Finance"
                  className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Priority</label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as any)}
                    className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2 text-xs text-slate-200 focus:outline-none"
                  >
                    <option value="low">🟢 Low</option>
                    <option value="medium">🟡 Medium</option>
                    <option value="high">🔴 High</option>
                  </select>
                </div>
              </div>

              {/* Horizon selection if activeCategory is 'all' */}
              {activeCategory === 'all' && (
                <div>
                  <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Timeline Horizon</label>
                  <select
                    value={taskHorizon}
                    onChange={(e) => setTaskHorizon(e.target.value as any)}
                    className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A]"
                  >
                    <option value="daily">📆 Daily Task</option>
                    <option value="weekly">📆 Weekly Task</option>
                    <option value="monthly">📆 Monthly Task</option>
                    <option value="yearly">📆 Yearly Task</option>
                  </select>
                </div>
              )}

              {/* Daily Specific Time blocks */}
              {taskHorizon === 'daily' && (
                <div className="space-y-1.5" id="task-form-time-block-section">
                  <label className="block text-[10px] font-mono text-[#8B949E] uppercase">Time Block</label>
                  <div className="grid grid-cols-2 gap-1.5 items-center">
                    <div 
                      className="relative flex items-center justify-between bg-[#1C2128] border border-[#30363D] hover:border-[#FFD60A] focus-within:border-[#FFD60A] rounded-xl transition-all px-2.5 py-1 min-h-[38px] cursor-pointer group active:scale-[0.98] overflow-hidden"
                    >
                      <input
                        type="time"
                        value={taskTimeStart}
                        onChange={(e) => setTaskTimeStart(e.target.value)}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                        style={{ colorScheme: 'dark' }}
                      />
                      
                      <div className="flex-1 min-w-0 z-0">
                        <span className="text-[7px] font-mono text-[#8B949E] group-hover:text-[#FFD60A] block uppercase tracking-wider leading-none mb-0.5 transition-colors">Start Time</span>
                        <span className="text-xs font-mono text-slate-200 block">
                          {taskTimeStart ? formatTimeForDisplay(taskTimeStart) : '--:--'}
                        </span>
                      </div>
                      <Clock size={12} className="text-[#8B949E] group-hover:text-[#FFD60A] shrink-0 ml-1.5 transition-colors z-0" />
                    </div>

                    <div 
                      className="relative flex items-center justify-between bg-[#1C2128] border border-[#30363D] hover:border-[#FFD60A] focus-within:border-[#FFD60A] rounded-xl transition-all px-2.5 py-1 min-h-[38px] cursor-pointer group active:scale-[0.98] overflow-hidden"
                    >
                      <input
                        type="time"
                        value={taskTimeEnd}
                        onChange={(e) => setTaskTimeEnd(e.target.value)}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                        style={{ colorScheme: 'dark' }}
                      />
                      
                      <div className="flex-1 min-w-0 z-0">
                        <span className="text-[7px] font-mono text-[#8B949E] group-hover:text-[#FFD60A] block uppercase tracking-wider leading-none mb-0.5 transition-colors">End Time</span>
                        <span className="text-xs font-mono text-slate-200 block">
                          {taskTimeEnd ? formatTimeForDisplay(taskTimeEnd) : '--:--'}
                        </span>
                      </div>
                      <Clock size={12} className="text-[#8B949E] group-hover:text-[#FFD60A] shrink-0 ml-1.5 transition-colors z-0" />
                    </div>
                  </div>

                  {/* Quick Preset Buttons */}
                  <div className="flex flex-wrap gap-1 pt-1" id="time-preset-pills">
                    {[
                      { label: '🌅 Morning', start: '09:00', end: '10:00' },
                      { label: '☀️ Noon', start: '12:00', end: '13:00' },
                      { label: '🌆 Evening', start: '18:00', end: '19:00' },
                      { label: '🌃 Night', start: '21:00', end: '22:00' }
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setTaskTimeStart(preset.start);
                          setTaskTimeEnd(preset.end);
                        }}
                        className={`text-[8px] font-mono px-2 py-0.5 rounded border transition-all cursor-pointer ${
                          taskTimeStart === preset.start && taskTimeEnd === preset.end
                            ? 'bg-[#FFD60A]/10 border-[#FFD60A] text-[#FFD60A] font-bold shadow-[0_0_8px_rgba(255,214,10,0.15)]'
                            : 'bg-[#1C2128]/50 border-[#30363D] text-[#8B949E] hover:border-[#8B949E]/70 hover:text-slate-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Daily repeat toggles */}
              {taskHorizon === 'daily' && (
                <div className="space-y-3.5 bg-[#1C2128]/40 border border-[#30363D]/60 p-3 rounded-xl">
                  <div>
                    <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1.5">Schedule Type</label>
                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#1C2128] border border-[#30363D] rounded-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setTaskDailyMode('one-time');
                          setTaskRepeatDays([]); // clear repeats when switching to one-time
                        }}
                        className={`py-1.5 text-center text-xs font-mono font-bold rounded-lg transition-all cursor-pointer ${
                          taskDailyMode === 'one-time'
                            ? 'bg-[#FFD60A] text-[#0D1117] shadow-sm'
                            : 'text-[#8B949E] hover:text-slate-100'
                        }`}
                      >
                        📅 One-time
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTaskDailyMode('repeat');
                          setTaskDueDate(''); // clear date when switching to repeat
                        }}
                        className={`py-1.5 text-center text-xs font-mono font-bold rounded-lg transition-all cursor-pointer ${
                          taskDailyMode === 'repeat'
                            ? 'bg-[#FFD60A] text-[#0D1117] shadow-sm'
                            : 'text-[#8B949E] hover:text-slate-100'
                        }`}
                      >
                        🔄 Repeat
                      </button>
                    </div>
                  </div>

                  {taskDailyMode === 'one-time' ? (
                    <div className="animate-fade-in">
                      <div className="flex justify-between items-center mb-1">
                        <label className="block text-[10px] font-mono text-[#8B949E] uppercase">Target Date</label>
                      </div>
                      <input
                        type="date"
                        value={taskDueDate}
                        onChange={(e) => {
                          setTaskDueDate(e.target.value);
                        }}
                        className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-[#FFD60A]"
                        style={{ colorScheme: 'dark' }}
                      />
                      {!taskDueDate && (
                        <span className="text-[9px] font-mono text-[#8B949E]/70 mt-1 block">
                          💡 Leaving empty defaults to today's date.
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="animate-fade-in space-y-1.5">
                      <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1.5">Repeat Frequency</label>
                      <div className="flex justify-between bg-[#1C2128] border border-[#30363D] rounded-xl p-1.5">
                        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, idx) => {
                          const dayVal = idx === 6 ? 0 : idx + 1;
                          const active = taskRepeatDays.includes(dayVal);
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                setTaskRepeatDays(prev => 
                                  prev.includes(dayVal) ? prev.filter(d => d !== dayVal) : [...prev, dayVal]
                                );
                              }}
                              className={`w-7 h-7 rounded-lg text-[10px] font-bold font-mono transition-colors cursor-pointer ${
                                active ? 'bg-[#FFD60A] text-[#0D1117]' : 'text-[#8B949E] hover:bg-[#30363D]'
                              }`}
                            >
                              {day}
                            </button>
                          );
                        })}
                      </div>
                      {taskRepeatDays.length === 0 && (
                        <span className="text-[9px] font-mono text-[#8B949E]/70 mt-1 block">
                          💡 Select at least one day for weekly repetition.
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Description</label>
                <textarea
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  placeholder="Contextual details..."
                  rows={2}
                  className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A] resize-none"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-[#FFD60A] text-[#0D1117] font-bold py-2 rounded-xl text-xs font-mono hover:bg-[#FFD60A]/90 transition-colors cursor-pointer"
              >
                Incept Task
              </button>
            </form>
          </div>

          {/* Right Column: Schedulers / Timelines (7/12 width) */}
          <div className="lg:col-span-7 space-y-5">
            
            {/* All Horizons Consolidated View */}
            {activeCategory === 'all' && (
              <div className="space-y-6 animate-fade-in" id="all-horizons-container">
                {/* Live Day focus tracker dashboard if there are daily timed tasks */}
                <LiveTaskTracker 
                  tasks={db.tasks} 
                  currentTime={currentTime} 
                  onToggleComplete={toggleTaskComplete} 
                />

                {/* Daily Horizons block */}
                <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4" id="all-daily-block">
                  <div className="flex justify-between items-center border-b border-[#30363D]/60 pb-2">
                    <span className="text-xs font-bold text-[#FFD60A] font-mono uppercase">📆 Daily Horizons (Today)</span>
                    <span className="text-[10px] font-mono text-[#8B949E]">
                      {sortedDailyTasks.filter(t => t.isCompleted).length}/{sortedDailyTasks.length} Completed
                    </span>
                  </div>

                  {sortedDailyTasks.length === 0 ? (
                    <p className="text-center py-6 text-xs font-mono text-[#8B949E]">
                      No daily tasks scheduled for today.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {sortedDailyTasks.map(task => {
                        const style = PRIORITY_COLORS[task.priority];
                        const expired = isTaskExpired(task);
                        return (
                          <div 
                            key={task.id} 
                            className={`p-3 border rounded-xl flex flex-col transition-all gap-2 ${
                              task.isCompleted ? 'bg-[#1C2128]/40 border-[#30363D]' : expired ? 'bg-[#F85149]/5 border-[#F85149]/30' : `${style.bg} ${style.border}`
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center space-x-3 flex-1 min-w-0">
                                <button
                                  onClick={() => toggleTaskComplete(task.id)}
                                  className={`w-4 h-4 rounded-full border flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                                    task.isCompleted 
                                      ? 'bg-[#3FB950] border-[#3FB950]' 
                                      : 'border-[#30363D] hover:border-[#FFD60A]'
                                  }`}
                                >
                                  {task.isCompleted && <Check size={10} className="text-[#0D1117] stroke-[3]" />}
                                </button>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <h4 className={`text-xs font-bold text-slate-200 truncate ${task.isCompleted ? 'line-through text-[#8B949E]' : ''}`}>
                                      {task.title}
                                    </h4>
                                    {expired && (
                                      <span className="px-1 py-0.5 rounded text-[8px] font-mono bg-[#F85149]/10 text-[#F85149] border border-[#F85149]/20 flex items-center gap-0.5">
                                        <AlertTriangle size={8} /> Expired
                                      </span>
                                    )}
                                  </div>
                                  {task.description && (
                                    <p className="text-[10px] text-[#8B949E] mt-0.5 truncate">{task.description}</p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center space-x-1.5 ml-3 shrink-0">
                                <button onClick={() => startEditTask(task)} className="text-[#8B949E] hover:text-[#FFD60A] p-1 hover:bg-[#30363D]/20 rounded-lg transition-colors cursor-pointer" title="Edit Task">
                                  <Edit size={13} />
                                </button>
                                <button onClick={() => deleteTask(task.id)} className="text-[#8B949E] hover:text-[#F85149] p-1 hover:bg-[#30363D]/20 rounded-lg transition-colors cursor-pointer" title="Delete Task">
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>

                            {/* Render visual playbar timeline if task has a scheduled time slot */}
                            {task.dueInfo.timeStart && (
                              <div className="pt-1 border-t border-[#30363D]/40">
                                <TaskProgressLine task={task} currentMinutes={currentTime.getHours() * 60 + currentTime.getMinutes()} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Weekly Horizons block */}
                <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4" id="all-weekly-block">
                  <div className="flex justify-between items-center border-b border-[#30363D]/60 pb-2">
                    <span className="text-xs font-bold text-[#FFD60A] font-mono uppercase">📅 Weekly Milestones</span>
                    <span className="text-[10px] font-mono text-[#8B949E]">
                      {db.tasks.filter(t => t.type === 'weekly' && t.isCompleted).length}/{db.tasks.filter(t => t.type === 'weekly').length} Completed
                    </span>
                  </div>

                  {db.tasks.filter(t => t.type === 'weekly').length === 0 ? (
                    <p className="text-center py-6 text-xs font-mono text-[#8B949E]">
                      No weekly tasks configured.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {weeklySubcategories.map(sub => {
                        const subTasks = db.tasks
                          .filter(t => t.type === 'weekly' && t.subcategory === sub)
                          .sort(sortWeeklyTasks);
                        if (subTasks.length === 0) return null;
                        const completed = subTasks.filter(t => t.isCompleted).length;
                        const total = subTasks.length;
                        const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

                        return (
                          <div key={sub} className="space-y-2 border-b border-[#30363D]/20 pb-3 last:border-0 last:pb-0">
                            <div className="flex justify-between items-center">
                              <span className="text-[10px] font-bold text-[#FFD60A] font-mono">📁 {sub}</span>
                              <span className="text-[9px] font-mono text-[#8B949E]">Progress: {percent}%</span>
                            </div>

                            <div className="space-y-2">
                              {subTasks.map(task => {
                                const expired = isTaskExpired(task);
                                return (
                                  <div key={task.id} className={`flex justify-between items-center bg-[#1C2128] p-3 rounded-xl border ${expired ? 'border-[#F85149]/30' : 'border-[#30363D]'}`}>
                                    <div className="flex items-center space-x-3 min-w-0 flex-1">
                                      <button
                                        onClick={() => toggleTaskComplete(task.id)}
                                        className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer shrink-0 ${task.isCompleted ? 'bg-[#3FB950] border-[#3FB950]' : 'border-[#30363D]'}`}
                                      >
                                        {task.isCompleted && <Check size={10} className="text-[#0D1117] stroke-[3]" />}
                                      </button>
                                      <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className={`text-xs text-slate-200 font-semibold truncate ${task.isCompleted ? 'line-through text-[#8B949E]' : ''}`}>{task.title}</span>
                                          {expired && (
                                            <span className="px-1.5 py-0.5 rounded text-[8px] font-mono bg-[#F85149]/10 text-[#F85149] border border-[#F85149]/20 flex items-center gap-0.5">
                                              <AlertTriangle size={8} /> Expired
                                            </span>
                                          )}
                                          <span className={`text-[8px] font-mono px-1.5 py-0.5 rounded border uppercase ${
                                            task.priority === 'high' ? 'bg-[#F85149]/10 text-[#F85149] border-[#F85149]/20' : task.priority === 'medium' ? 'bg-[#D29922]/10 text-[#D29922] border-[#D29922]/20' : 'bg-[#FFD60A]/10 text-[#FFD60A] border-[#FFD60A]/20'
                                          }`}>
                                            {task.priority}
                                          </span>
                                        </div>
                                        {task.description && (
                                          <p className="text-[10px] text-[#8B949E] mt-0.5 truncate">{task.description}</p>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center space-x-1.5 shrink-0 ml-3">
                                      <button onClick={() => startEditTask(task)} className="text-[#8B949E] hover:text-[#FFD60A] p-1 hover:bg-[#30363D]/20 rounded transition-colors cursor-pointer" title="Edit Task">
                                        <Edit size={12} />
                                      </button>
                                      <button onClick={() => deleteTask(task.id)} className="text-[#8B949E] hover:text-[#F85149] p-1 hover:bg-[#30363D]/20 rounded transition-colors cursor-pointer" title="Delete Task">
                                        <Trash2 size={12} />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Monthly & Yearly Horizons block */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Monthly card */}
                  <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4" id="all-monthly-block">
                    <div className="flex justify-between items-center border-b border-[#30363D]/60 pb-2">
                      <span className="text-xs font-bold text-[#FFD60A] font-mono uppercase">🗓️ Monthly Milestones</span>
                      <span className="text-[10px] font-mono text-[#8B949E]">
                        {db.tasks.filter(t => t.type === 'monthly' && t.isCompleted).length}/{db.tasks.filter(t => t.type === 'monthly').length} Done
                      </span>
                    </div>

                    {db.tasks.filter(t => t.type === 'monthly').length === 0 ? (
                      <p className="text-center py-6 text-xs font-mono text-[#8B949E]">
                        No monthly tasks configured.
                      </p>
                    ) : (
                      <div className="space-y-2.5 max-h-[350px] overflow-y-auto pr-1">
                        {db.tasks
                          .filter(t => t.type === 'monthly')
                          .sort(sortMonthlyTasks)
                          .map(task => {
                            const expired = isTaskExpired(task);
                          return (
                            <div key={task.id} className={`p-3 bg-[#1C2128] border rounded-xl flex flex-col gap-1 ${expired ? 'border-[#F85149]/30' : 'border-[#30363D]'}`}>
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                                  <button
                                    onClick={() => toggleTaskComplete(task.id)}
                                    className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer shrink-0 ${task.isCompleted ? 'bg-[#3FB950] border-[#3FB950]' : 'border-[#30363D]'}`}
                                  >
                                    {task.isCompleted && <Check size={10} className="text-[#0D1117]" />}
                                  </button>
                                  <span className={`text-xs font-semibold text-slate-200 truncate block ${task.isCompleted ? 'line-through text-[#8B949E]' : ''}`}>
                                    {task.title}
                                  </span>
                                </div>
                                <span className={`text-[8px] font-mono px-1.5 py-0.5 rounded border uppercase shrink-0 ${
                                  task.priority === 'high' ? 'bg-[#F85149]/10 text-[#F85149] border-[#F85149]/20' : task.priority === 'medium' ? 'bg-[#D29922]/10 text-[#D29922] border-[#D29922]/20' : 'bg-[#FFD60A]/10 text-[#FFD60A] border-[#FFD60A]/20'
                                }`}>
                                  {task.priority}
                                </span>
                              </div>
                              {task.description && (
                                <p className="text-[10px] text-[#8B949E] truncate">{task.description}</p>
                              )}
                              <div className="flex justify-between items-center text-[8px] font-mono text-[#8B949E] mt-1 border-t border-[#30363D]/40 pt-1">
                                <span>📁 {task.subcategory}</span>
                                <div className="flex space-x-1.5">
                                  <button onClick={() => startEditTask(task)} className="hover:text-[#FFD60A] transition-colors cursor-pointer">Edit</button>
                                  <button onClick={() => deleteTask(task.id)} className="hover:text-[#F85149] transition-colors cursor-pointer">Delete</button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Yearly card */}
                  <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4" id="all-yearly-block">
                    <div className="flex justify-between items-center border-b border-[#30363D]/60 pb-2">
                      <span className="text-xs font-bold text-[#FFD60A] font-mono uppercase">🏆 Yearly Roadmap</span>
                      <span className="text-[10px] font-mono text-[#8B949E]">
                        {db.tasks.filter(t => t.type === 'yearly' && t.isCompleted).length}/{db.tasks.filter(t => t.type === 'yearly').length} Done
                      </span>
                    </div>

                    {db.tasks.filter(t => t.type === 'yearly').length === 0 ? (
                      <p className="text-center py-6 text-xs font-mono text-[#8B949E]">
                        No yearly tasks configured.
                      </p>
                    ) : (
                      <div className="space-y-2.5 max-h-[350px] overflow-y-auto pr-1">
                        {db.tasks
                          .filter(t => t.type === 'yearly')
                          .sort(sortYearlyTasks)
                          .map(task => {
                            const expired = isTaskExpired(task);
                          return (
                            <div key={task.id} className={`p-3 bg-[#1C2128] border rounded-xl flex flex-col gap-1 ${expired ? 'border-[#F85149]/30' : 'border-[#30363D]'}`}>
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                                  <button
                                    onClick={() => toggleTaskComplete(task.id)}
                                    className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer shrink-0 ${task.isCompleted ? 'bg-[#3FB950] border-[#3FB950]' : 'border-[#30363D]'}`}
                                  >
                                    {task.isCompleted && <Check size={10} className="text-[#0D1117]" />}
                                  </button>
                                  <span className={`text-xs font-semibold text-slate-200 truncate block ${task.isCompleted ? 'line-through text-[#8B949E]' : ''}`}>
                                    {task.title}
                                  </span>
                                </div>
                                <span className={`text-[8px] font-mono px-1.5 py-0.5 rounded border uppercase shrink-0 ${
                                  task.priority === 'high' ? 'bg-[#F85149]/10 text-[#F85149] border-[#F85149]/20' : task.priority === 'medium' ? 'bg-[#D29922]/10 text-[#D29922] border-[#D29922]/20' : 'bg-[#FFD60A]/10 text-[#FFD60A] border-[#FFD60A]/20'
                                }`}>
                                  {task.priority}
                                </span>
                              </div>
                              {task.description && (
                                <p className="text-[10px] text-[#8B949E] truncate">{task.description}</p>
                              )}
                              <div className="flex justify-between items-center text-[8px] font-mono text-[#8B949E] mt-1 border-t border-[#30363D]/40 pt-1">
                                <span>📁 {task.subcategory}</span>
                                <div className="flex space-x-1.5">
                                  <button onClick={() => startEditTask(task)} className="hover:text-[#FFD60A] transition-colors cursor-pointer">Edit</button>
                                  <button onClick={() => deleteTask(task.id)} className="hover:text-[#F85149] transition-colors cursor-pointer">Delete</button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

              </div>
            )}

            {/* Daily View Timeline scheduler */}
            {activeCategory === 'daily' && (
              <div className="space-y-4">
                {/* Live Day focus tracker dashboard */}
                <LiveTaskTracker 
                  tasks={db.tasks} 
                  currentTime={currentTime} 
                  onToggleComplete={toggleTaskComplete} 
                />

                {/* Today's Tasks */}
                <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4">
                  <span className="text-xs font-mono text-[#8B949E] uppercase block">Today's Schedule</span>
                  {sortedDailyTasks.length === 0 ? (
                    <p className="text-center py-12 text-xs font-mono text-[#8B949E]">
                      Zero daily tasks mapped. Start seeding using form on left.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {sortedDailyTasks.map(task => {
                        const style = PRIORITY_COLORS[task.priority];
                        const expired = isTaskExpired(task);
                        return (
                          <div 
                            key={task.id} 
                            className={`p-3.5 border rounded-xl flex flex-col transition-all gap-2 ${
                              task.isCompleted ? 'bg-[#1C2128]/40 border-[#30363D]' : expired ? 'bg-[#F85149]/5 border-[#F85149]/30' : `${style.bg} ${style.border}`
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center space-x-3.5 flex-1 min-w-0">
                                <button
                                  onClick={() => toggleTaskComplete(task.id)}
                                  className={`w-5 h-5 rounded-full border flex items-center justify-center transition-all cursor-pointer ${
                                    task.isCompleted 
                                      ? 'bg-[#3FB950] border-[#3FB950]' 
                                      : 'border-[#30363D] hover:border-[#FFD60A]'
                                  }`}
                                >
                                  {task.isCompleted && <Check size={12} className="text-[#0D1117] stroke-[3]" />}
                                </button>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <h4 className={`text-xs font-bold text-slate-200 truncate ${task.isCompleted ? 'line-through text-[#8B949E]' : ''}`}>
                                      {task.title}
                                    </h4>
                                    {expired && (
                                      <span className="px-1 py-0.5 rounded text-[8px] font-mono bg-[#F85149]/10 text-[#F85149] border border-[#F85149]/20 flex items-center gap-0.5">
                                        <AlertTriangle size={8} /> Expired
                                      </span>
                                    )}
                                  </div>
                                  {task.description && (
                                    <p className="text-[10px] text-[#8B949E] mt-0.5 truncate">{task.description}</p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center space-x-2 ml-3">
                                <button onClick={() => startEditTask(task)} className="text-[#8B949E] hover:text-[#FFD60A] p-1 hover:bg-[#30363D]/20 rounded-lg transition-colors cursor-pointer" title="Edit Task">
                                  <Edit size={13} />
                                </button>
                                <button onClick={() => deleteTask(task.id)} className="text-[#8B949E] hover:text-[#F85149] p-1 hover:bg-[#30363D]/20 rounded-lg transition-colors cursor-pointer" title="Delete Task">
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>

                            {/* Render visual playbar timeline if task has a scheduled time slot */}
                            {task.dueInfo.timeStart && (
                              <div className="pt-1.5 border-t border-[#30363D]/40">
                                <TaskProgressLine task={task} currentMinutes={currentTime.getHours() * 60 + currentTime.getMinutes()} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Weekly view categories grids */}
            {activeCategory === 'weekly' && (
              <div className="space-y-5">
                {weeklySubcategories.map(sub => {
                  const subTasks = db.tasks
                    .filter(t => t.type === 'weekly' && t.subcategory === sub)
                    .sort(sortWeeklyTasks);
                  const completed = subTasks.filter(t => t.isCompleted).length;
                  const total = subTasks.length;
                  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

                  return (
                    <div key={sub} className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4">
                      <div className="flex justify-between items-center border-b border-[#30363D]/60 pb-2">
                        <div>
                          <span className="text-xs font-bold text-[#FFD60A] font-mono">📁 {sub}</span>
                          <span className="text-[10px] font-mono text-[#8B949E] block mt-0.5">Progress: {percent}%</span>
                        </div>
                        <div className="w-24 bg-[#1C2128] h-1.5 rounded-full overflow-hidden">
                          <div className="bg-[#3FB950] h-full transition-all" style={{ width: `${percent}%` }} />
                        </div>
                      </div>

                       <div className="space-y-2">
                        {subTasks.map(task => {
                          const expired = isTaskExpired(task);
                          return (
                            <div key={task.id} className={`flex justify-between items-center bg-[#1C2128] p-3 rounded-xl border ${expired ? 'border-[#F85149]/30' : 'border-[#30363D]'}`}>
                              <div className="flex items-center space-x-3 min-w-0 flex-1">
                                <button
                                  onClick={() => toggleTaskComplete(task.id)}
                                  className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer shrink-0 ${task.isCompleted ? 'bg-[#3FB950] border-[#3FB950]' : 'border-[#30363D]'}`}
                                >
                                  {task.isCompleted && <Check size={10} className="text-[#0D1117] stroke-[3]" />}
                                </button>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className={`text-xs text-slate-200 font-semibold truncate ${task.isCompleted ? 'line-through text-[#8B949E]' : ''}`}>{task.title}</span>
                                    {expired && (
                                      <span className="px-1.5 py-0.5 rounded text-[8px] font-mono bg-[#F85149]/10 text-[#F85149] border border-[#F85149]/20 flex items-center gap-0.5">
                                        <AlertTriangle size={8} /> Expired
                                      </span>
                                    )}
                                    <span className={`text-[8px] font-mono px-1.5 py-0.5 rounded border uppercase ${
                                      task.priority === 'high' ? 'bg-[#F85149]/10 text-[#F85149] border-[#F85149]/20' : task.priority === 'medium' ? 'bg-[#D29922]/10 text-[#D29922] border-[#D29922]/20' : 'bg-[#FFD60A]/10 text-[#FFD60A] border-[#FFD60A]/20'
                                    }`}>
                                      {task.priority}
                                    </span>
                                  </div>
                                  {task.description && (
                                    <p className="text-[10px] text-[#8B949E] mt-0.5 truncate">{task.description}</p>
                                  )}
                                  <p className="text-[9px] font-mono text-[#8B949E] mt-0.5">
                                    Created: {new Date(task.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center space-x-1.5 shrink-0 ml-3">
                                <button onClick={() => startEditTask(task)} className="text-[#8B949E] hover:text-[#FFD60A] p-1 hover:bg-[#30363D]/20 rounded transition-colors cursor-pointer" title="Edit Task">
                                  <Edit size={12} />
                                </button>
                                <button onClick={() => deleteTask(task.id)} className="text-[#8B949E] hover:text-[#F85149] p-1 hover:bg-[#30363D]/20 rounded transition-colors cursor-pointer" title="Delete Task">
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                        {subTasks.length === 0 && (
                          <span className="text-[10px] font-mono text-[#8B949E] block text-center py-2">No weekly tasks configured.</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Monthly and Yearly timelines */}
            {(activeCategory === 'monthly' || activeCategory === 'yearly') && (
              <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4">
                <div className="flex justify-between items-center border-b border-[#30363D] pb-3">
                  <span className="text-xs font-mono text-[#8B949E] uppercase block">{activeCategory === 'monthly' ? 'Monthly Milestones' : 'Yearly Roadmap'}</span>
                </div>

                <div className="space-y-3.5">
                  {db.tasks
                    .filter(t => t.type === activeCategory)
                    .sort((a, b) => {
                      if (activeCategory === 'monthly') {
                        return sortMonthlyTasks(a, b);
                      } else {
                        return sortYearlyTasks(a, b);
                      }
                    })
                    .map(task => {
                      const expired = isTaskExpired(task);
                      return (
                        <div key={task.id} className={`flex justify-between items-center bg-[#1C2128] border p-3 rounded-xl ${expired ? 'border-[#F85149]/30' : 'border-[#30363D]'}`}>
                          <div className="flex items-center space-x-3.5 min-w-0 flex-1">
                            <button
                              onClick={() => toggleTaskComplete(task.id)}
                              className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer shrink-0 ${task.isCompleted ? 'bg-[#3FB950] border-[#3FB950]' : 'border-[#30363D]'}`}
                            >
                              {task.isCompleted && <Check size={10} className="text-[#0D1117]" />}
                            </button>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`text-xs font-semibold text-slate-200 block truncate ${task.isCompleted ? 'line-through text-[#8B949E]' : ''}`}>
                                  {task.title}
                                </span>
                                {expired && (
                                  <span className="px-1.5 py-0.5 rounded text-[8px] font-mono bg-[#F85149]/10 text-[#F85149] border border-[#F85149]/20 flex items-center gap-0.5">
                                    <AlertTriangle size={8} /> Expired
                                  </span>
                                )}
                                <span className={`text-[8px] font-mono px-1.5 py-0.5 rounded border uppercase ${
                                  task.priority === 'high' ? 'bg-[#F85149]/10 text-[#F85149] border-[#F85149]/20' : task.priority === 'medium' ? 'bg-[#D29922]/10 text-[#D29922] border-[#D29922]/20' : 'bg-[#FFD60A]/10 text-[#FFD60A] border-[#FFD60A]/20'
                                }`}>
                                  {task.priority}
                                </span>
                              </div>
                              {task.description && (
                                <p className="text-[10px] text-[#8B949E] mt-0.5 truncate">{task.description}</p>
                              )}
                              <div className="flex flex-wrap gap-2 items-center mt-1 text-[9px] font-mono text-[#8B949E]">
                                <span>📁 {task.subcategory}</span>
                                {task.dueInfo.dueDayOfMonth !== undefined && task.type === 'monthly' && <span>• Day {task.dueInfo.dueDayOfMonth}</span>}
                                {task.dueInfo.dueMonthOfYear !== undefined && task.type === 'yearly' && (
                                  <span>• Month {new Date(0, task.dueInfo.dueMonthOfYear).toLocaleDateString('en-US', { month: 'short' })}</span>
                                )}
                                <span>• Created: {new Date(task.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center space-x-1.5 shrink-0 ml-3">
                            <button onClick={() => startEditTask(task)} className="text-[#8B949E] hover:text-[#FFD60A] p-1.5 hover:bg-[#30363D]/20 rounded-lg transition-colors cursor-pointer" title="Edit Task">
                              <Edit size={13} />
                            </button>
                            <button onClick={() => deleteTask(task.id)} className="text-[#8B949E] hover:text-[#F85149] p-1.5 hover:bg-[#30363D]/20 rounded-lg transition-colors cursor-pointer" title="Delete Task">
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  {db.tasks.filter(t => t.type === activeCategory).length === 0 && (
                    <p className="text-center py-12 text-xs font-mono text-[#8B949E]">No items scheduled in this horizon.</p>
                  )}
                </div>
              </div>
            )}

          </div>

        </div>
      ) : (
        /* Productivity Reports */
        (() => {
          // Calculations inside block so they remain completely encapsulated and up-to-date
          const completedTasksCount = db.tasks.filter(t => t.isCompleted).length;
          const totalTasksCount = db.tasks.length;
          const completionRate = totalTasksCount > 0 ? Math.round((completedTasksCount / totalTasksCount) * 100) : 0;
          
          // Calculate streak
          const calculateStreak = () => {
            let streak = 0;
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            
            const completedDatesSet = new Set<string>();
            db.tasks.forEach(t => {
              if (t.type === 'daily' && t.completedDates) {
                t.completedDates.forEach(d => {
                  completedDatesSet.add(new Date(d).toDateString());
                });
              } else if (t.isCompleted && t.completedAt) {
                completedDatesSet.add(new Date(t.completedAt).toDateString());
              }
            });

            let checkDate = new Date(today);
            if (!completedDatesSet.has(checkDate.toDateString())) {
              checkDate.setDate(checkDate.getDate() - 1);
            }
            while (true) {
              if (completedDatesSet.has(checkDate.toDateString())) {
                streak++;
                checkDate.setDate(checkDate.getDate() - 1);
              } else {
                break;
              }
            }
            return streak;
          };
          const currentStreak = calculateStreak();

          // Last 7 days dynamic calculation
          const last7DaysData = Array.from({ length: 7 }, (_, i) => {
            const d = new Date();
            d.setDate(d.getDate() - i);
            return d;
          }).reverse().map(date => {
            const dayName = date.toLocaleDateString('en-US', { weekday: 'short' });
            const formattedDate = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            const dateStr = date.toDateString();
            const dateYmd = getLocalDateString(date);
            
            const completed = db.tasks.filter(t => {
              if (t.type === 'daily' && t.completedDates) {
                return t.completedDates.includes(dateYmd);
              }
              if (!t.isCompleted || !t.completedAt) return false;
              return new Date(t.completedAt).toDateString() === dateStr;
            }).length;
            
            const created = db.tasks.filter(t => {
              return new Date(t.createdAt).toDateString() === dateStr;
            }).length;

            return { dayName, formattedDate, completed, created, dayNum: date.getDate() };
          });

          const maxActivityCount = Math.max(...last7DaysData.map(d => Math.max(d.completed, d.created)), 1);

          // Subcategory Breakdown (Area of Focus)
          const subcategoryData = (() => {
            const map: Record<string, { completed: number; total: number }> = {};
            db.tasks.forEach(t => {
              const cat = t.subcategory || 'Personal';
              if (!map[cat]) map[cat] = { completed: 0, total: 0 };
              map[cat].total++;
              if (t.isCompleted) map[cat].completed++;
            });
            return Object.entries(map).map(([name, stats]) => {
              const pct = stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0;
              return { name, ...stats, pct };
            }).sort((a, b) => b.completed - a.completed).slice(0, 5); // top 5
          })();

          // Priority Performance
          const priorityStats = (() => {
            const result = {
              high: { completed: 0, total: 0 },
              medium: { completed: 0, total: 0 },
              low: { completed: 0, total: 0 }
            };
            db.tasks.forEach(t => {
              const p = t.priority;
              if (result[p]) {
                result[p].total++;
                if (t.isCompleted) result[p].completed++;
              }
            });
            return result;
          })();

          // Cognitive / Workload Recommendations
          const diagnostics = (() => {
            const list: { type: 'warning' | 'success' | 'info'; title: string; desc: string }[] = [];
            
            if (expiredTasks.length > 0) {
              list.push({
                type: 'warning',
                title: `${expiredTasks.length} Overdue Task Backlogs`,
                desc: `You have expired objectives left untouched. Reschedule or chunk them into micro-steps to reduce focus anxiety.`
              });
            }
            
            const highPriorityIncomplete = db.tasks.filter(t => t.priority === 'high' && !t.isCompleted);
            if (highPriorityIncomplete.length > 0) {
              list.push({
                type: 'info',
                title: 'High-Impact Priorities Pending',
                desc: `You have ${highPriorityIncomplete.length} high priority tasks outstanding. Prioritize these to amplify your output index.`
              });
            }

            if (productivityScore >= 80) {
              list.push({
                type: 'success',
                title: 'Elite Executive Momentum',
                desc: 'Incredible focus and prioritization discipline! You are executing high impact tasks flawlessly.'
              });
            } else if (productivityScore >= 50) {
              list.push({
                type: 'info',
                title: 'Steady & Scalable Flow',
                desc: 'A robust rhythm is established. Keep balance between long-term milestones and daily tasks.'
              });
            } else {
              list.push({
                type: 'warning',
                title: 'Workload Surcharge Danger',
                desc: 'Low completion rate detected. Try setting zero-timed daily micro-tasks to trigger immediate completion loops.'
              });
            }

            return list;
          })();

          return (
            <div className="space-y-6 animate-fade-in" id="reports-view-root">
              
              {/* Executive Grid: Key KPIs */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                
                {/* Gauge Chart / Productivity Index */}
                <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 flex flex-col justify-between relative overflow-hidden group hover:border-[#FFD60A]/30 transition-colors">
                  <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:scale-110 transition-transform">
                    <Award size={80} className="text-[#FFD60A]" />
                  </div>
                  <div>
                    <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block mb-1">Productivity Index</span>
                    <div className="flex items-baseline gap-1.5 mt-2">
                      <span className="text-4xl font-bold font-mono text-slate-100">{productivityScore}</span>
                      <span className="text-xs font-mono text-[#FFD60A]">pts</span>
                    </div>
                    <p className="text-[10px] text-[#8B949E] mt-2 leading-relaxed">Weighted prioritisation metric (High priority carries 3x weight).</p>
                  </div>
                  <div className="mt-4">
                    <div className="flex justify-between text-[10px] font-mono mb-1 text-[#8B949E]">
                      <span>Progress</span>
                      <span>{productivityScore}%</span>
                    </div>
                    <div className="w-full bg-[#1C2128] h-1.5 rounded-full overflow-hidden">
                      <div className="bg-gradient-to-r from-[#D29922] to-[#FFD60A] h-full transition-all duration-500" style={{ width: `${productivityScore}%` }} />
                    </div>
                  </div>
                </div>

                {/* Overall Completion Rate */}
                <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 flex flex-col justify-between relative overflow-hidden group hover:border-[#3FB950]/30 transition-colors">
                  <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:scale-110 transition-transform">
                    <Activity size={80} className="text-[#3FB950]" />
                  </div>
                  <div>
                    <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block mb-1">Total Completion Ratio</span>
                    <div className="flex items-baseline gap-1.5 mt-2">
                      <span className="text-4xl font-bold font-mono text-slate-100">{completionRate}%</span>
                    </div>
                    <p className="text-[10px] text-[#8B949E] mt-2 leading-relaxed">Combined completions out of all scheduled and logged tasks.</p>
                  </div>
                  <div className="mt-4">
                    <div className="flex justify-between text-[10px] font-mono mb-1 text-[#8B949E]">
                      <span>{completedTasksCount} / {totalTasksCount} Completed</span>
                      <span>{completionRate}%</span>
                    </div>
                    <div className="w-full bg-[#1C2128] h-1.5 rounded-full overflow-hidden">
                      <div className="bg-[#3FB950] h-full transition-all duration-500" style={{ width: `${completionRate}%` }} />
                    </div>
                  </div>
                </div>

                {/* Cognitive Focus / Daily Streak */}
                <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 flex flex-col justify-between relative overflow-hidden group hover:border-[#58A6FF]/30 transition-colors">
                  <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:scale-110 transition-transform">
                    <Sparkles size={80} className="text-[#58A6FF]" />
                  </div>
                  <div>
                    <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block mb-1">Completion Streak</span>
                    <div className="flex items-baseline gap-1.5 mt-2">
                      <span className="text-4xl font-bold font-mono text-slate-100">{currentStreak}</span>
                      <span className="text-xs font-mono text-[#58A6FF]">days</span>
                    </div>
                    <p className="text-[10px] text-[#8B949E] mt-2 leading-relaxed">Consecutive calendar days with at least one task ticked completed.</p>
                  </div>
                  <div className="mt-4 pt-1.5 border-t border-[#30363D]/40">
                    <span className="text-[9px] font-mono text-[#8B949E] flex items-center gap-1">
                      🔥 Streak momentum is active.
                    </span>
                  </div>
                </div>

                {/* Priority completion matrix */}
                <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 flex flex-col justify-between hover:border-slate-500/20 transition-colors">
                  <div>
                    <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block mb-2.5">Priority Completions</span>
                    <div className="space-y-2">
                      {(['high', 'medium', 'low'] as const).map(p => {
                        const stats = priorityStats[p];
                        const pct = stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0;
                        const color = p === 'high' ? 'bg-[#F85149]' : p === 'medium' ? 'bg-[#D29922]' : 'bg-[#FFD60A]';
                        return (
                          <div key={p} className="text-[10px]">
                            <div className="flex justify-between font-mono mb-0.5 text-slate-300">
                              <span className="capitalize">{p}</span>
                              <span className="text-[#8B949E]">{stats.completed}/{stats.total} ({pct}%)</span>
                            </div>
                            <div className="w-full bg-[#1C2128] h-1 rounded-full overflow-hidden">
                              <div className={`${color} h-full`} style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

              </div>

              {/* Middle Section: Historical Progression & Category Breakdowns */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                
                {/* Last 7 Days Interactive Chart (8/12 wide) */}
                <div className="lg:col-span-8 bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4">
                  <div className="flex justify-between items-center border-b border-[#30363D]/60 pb-3">
                    <div>
                      <h4 className="text-xs font-bold font-sans text-slate-100 flex items-center gap-2">
                        <TrendingUp size={14} className="text-[#FFD60A]" /> Last 7 Days Velocity Progression
                      </h4>
                      <p className="text-[10px] text-[#8B949E] font-mono mt-0.5">Real-time tracker of created vs completed tasks</p>
                    </div>
                    <div className="flex gap-3 text-[9px] font-mono">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#3FB950]" />
                        <span className="text-[#8B949E]">Completed</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#1F6FEB]" />
                        <span className="text-[#8B949E]">Created</span>
                      </div>
                    </div>
                  </div>

                  <div className="h-56 flex items-end justify-between px-2 pt-6 pb-2 border-b border-[#30363D]/80 relative">
                    {/* Background grid lines */}
                    <div className="absolute inset-x-0 top-6 bottom-2 flex flex-col justify-between pointer-events-none opacity-5">
                      <div className="border-t border-slate-100 w-full" />
                      <div className="border-t border-slate-100 w-full" />
                      <div className="border-t border-slate-100 w-full" />
                    </div>

                    {last7DaysData.map((day, idx) => {
                      const completedPct = (day.completed / maxActivityCount) * 100;
                      const createdPct = (day.created / maxActivityCount) * 100;

                      return (
                        <div key={idx} className="flex-1 flex flex-col items-center group relative z-10 px-1">
                          
                          {/* Tooltip on hover */}
                          <div className="absolute -top-12 bg-[#1C2128] border border-[#30363D] px-2.5 py-1.5 rounded-lg opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity z-50 text-center shadow-xl min-w-[110px]">
                            <span className="text-[8px] font-mono text-[#8B949E] block">{day.formattedDate}</span>
                            <div className="flex flex-col gap-0.5 mt-1 text-[9px] font-mono text-left">
                              <span className="text-[#3FB950]">✓ Done: {day.completed}</span>
                              <span className="text-[#58A6FF]">✚ New: {day.created}</span>
                            </div>
                          </div>

                          {/* Bars container */}
                          <div className="w-full flex items-end justify-center gap-1 h-36">
                            {/* Completed bar */}
                            <div className="w-3.5 flex flex-col justify-end h-full">
                              <div 
                                className="w-full bg-gradient-to-t from-[#2ea043] to-[#3FB950] rounded-t-sm transition-all hover:brightness-110 group-hover:shadow-[0_0_8px_rgba(63,185,80,0.3)] relative"
                                style={{ height: day.completed > 0 ? `${completedPct}%` : '4%' }}
                              >
                                {day.completed > 0 && (
                                  <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-[8px] font-bold font-mono text-[#3FB950]">
                                    {day.completed}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Created bar */}
                            <div className="w-3.5 flex flex-col justify-end h-full">
                              <div 
                                className="w-full bg-gradient-to-t from-[#0d6efd] to-[#1F6FEB] rounded-t-sm transition-all hover:brightness-110 group-hover:shadow-[0_0_8px_rgba(31,111,235,0.3)] relative"
                                style={{ height: day.created > 0 ? `${createdPct}%` : '4%' }}
                              >
                                {day.created > 0 && (
                                  <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-[8px] font-bold font-mono text-[#58A6FF]">
                                    {day.created}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <span className="text-[10px] font-mono text-slate-300 font-bold mt-2.5">{day.dayName}</span>
                          <span className="text-[8px] font-mono text-[#8B949E]">{day.dayNum}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Subcategory focus breakdown (4/12 wide) */}
                <div className="lg:col-span-4 bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4 flex flex-col justify-between font-sans">
                  <div>
                    <h4 className="text-xs font-bold font-sans text-slate-100 flex items-center gap-2 border-b border-[#30363D]/60 pb-3">
                      <Target size={14} className="text-[#FFD60A]" /> Areas of Focus Distribution
                    </h4>
                    
                    {subcategoryData.length === 0 ? (
                      <p className="text-center py-12 text-xs font-mono text-[#8B949E]">
                        No categorised completed tasks recorded.
                      </p>
                    ) : (
                      <div className="space-y-4 mt-3">
                        {subcategoryData.map(sub => {
                          return (
                            <div key={sub.name} className="space-y-1">
                              <div className="flex justify-between items-center text-[10px] font-mono">
                                <span className="text-slate-200 font-bold max-w-[150px] truncate">📁 {sub.name}</span>
                                <span className="text-[#8B949E]">{sub.completed}/{sub.total} Done ({sub.pct}%)</span>
                              </div>
                              <div className="w-full bg-[#1C2128] h-2 rounded-full overflow-hidden">
                                <div className="bg-[#FFD60A] h-full rounded-full transition-all duration-300" style={{ width: `${sub.pct}%` }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-[#30363D]/40 text-center">
                    <span className="text-[9px] font-mono text-[#8B949E]">
                      Reflects completed vs active tasks per tag.
                    </span>
                  </div>
                </div>

              </div>

              {/* Bottom Row: AI Neuro-Focus Coach & Backlog list */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 font-sans">
                
                {/* Diagnostics Insights Panel (5/12 wide) */}
                <div className="lg:col-span-5 bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4">
                  <h4 className="text-xs font-bold font-sans text-slate-100 flex items-center gap-2 border-b border-[#30363D]/60 pb-3">
                    <Sparkles size={14} className="text-[#FFD60A]" /> Diagnostic Insights Coach
                  </h4>

                  <div className="space-y-3">
                    {diagnostics.map((diag, i) => {
                      const borderColor = diag.type === 'warning' ? 'border-[#F85149]/20' : diag.type === 'success' ? 'border-[#3FB950]/20' : 'border-[#30363D]';
                      const bg = diag.type === 'warning' ? 'bg-[#F85149]/5' : diag.type === 'success' ? 'bg-[#3FB950]/5' : 'bg-[#1C2128]';
                      const textIcon = diag.type === 'warning' ? '⚠️' : diag.type === 'success' ? '🏆' : '💡';
                      return (
                        <div key={i} className={`p-3 border rounded-xl ${borderColor} ${bg} space-y-1 transition-all`}>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs">{textIcon}</span>
                            <span className="text-xs font-bold text-slate-200">{diag.title}</span>
                          </div>
                          <p className="text-[10px] text-[#8B949E] leading-relaxed ml-5">
                            {diag.desc}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Horizon Completions Stats (7/12 wide) */}
                <div className="lg:col-span-7 bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4">
                  <h4 className="text-xs font-bold font-sans text-slate-100 flex items-center gap-2 border-b border-[#30363D]/60 pb-3">
                    <Calendar size={14} className="text-[#FFD60A]" /> Horizon Completion Rates
                  </h4>

                  <div className="grid grid-cols-2 gap-3">
                    {['daily', 'weekly', 'monthly', 'yearly'].map(t => {
                      const list = db.tasks.filter(task => task.type === t);
                      const comp = list.filter(task => task.isCompleted).length;
                      const total = list.length;
                      const pct = total > 0 ? Math.round((comp / total) * 100) : 0;
                      return (
                        <div key={t} className="bg-[#1C2128] border border-[#30363D] rounded-xl p-3.5 space-y-2.5 group hover:border-slate-500/20 transition-all">
                          <div className="flex justify-between items-center text-[10px] font-mono text-[#8B949E] uppercase">
                            <span className="font-bold text-slate-300">{t}</span>
                            <span>({comp}/{total})</span>
                          </div>
                          <div className="flex flex-col font-sans">
                            <strong className="text-3xl font-bold font-mono text-slate-100 group-hover:text-[#FFD60A] transition-colors tracking-tight leading-none">{pct}%</strong>
                            <span className="text-[10px] font-mono text-[#8B949E] mt-1.5 leading-none">Efficiency Rate</span>
                          </div>
                          <div className="w-full bg-[#161B22] h-1.5 rounded-full overflow-hidden mt-1">
                            <div className="bg-[#3FB950] h-full transition-all duration-300" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

              </div>

              {/* Historical Incomplete & Expired Tasks Logs */}
              <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-4 font-sans">
                <div className="flex items-center space-x-2 border-b border-[#30363D] pb-3">
                  <AlertCircle className="text-[#F85149]" size={18} />
                  <div>
                    <h3 className="text-xs font-bold text-slate-100 font-sans">Historical Incomplete & Expired Tasks</h3>
                    <p className="text-[10px] text-[#8B949E] font-mono mt-0.5">Logged past tasks across all horizons that were left incomplete or have expired</p>
                  </div>
                </div>

                {expiredTasks.length === 0 ? (
                  <p className="text-center py-6 text-xs font-mono text-[#8B949E]">
                    All clean! Zero incomplete task backlogs across all horizons.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                    {expiredTasks.map(task => {
                      const taskDate = new Date(task.createdAt).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric'
                      });
                      return (
                        <div key={task.id} className="flex items-center justify-between bg-[#1C1616]/40 p-3 rounded-xl border border-[#F85149]/10">
                          <div className="flex items-center space-x-3 min-w-0 flex-1">
                            <button 
                              onClick={() => toggleTaskComplete(task.id)}
                              className="w-4 h-4 rounded-full border border-[#F85149] hover:bg-[#F85149]/20 flex items-center justify-center shrink-0 cursor-pointer"
                              title="Complete task"
                            >
                              {task.isCompleted && <Check size={10} className="text-[#F85149]" />}
                            </button>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs text-slate-200 font-semibold block truncate">{task.title}</span>
                                <span className="px-1.5 py-0.2 rounded text-[7px] font-mono bg-[#30363D] text-[#8B949E] border border-[#30363D] uppercase">
                                  {task.type}
                                </span>
                              </div>
                              {task.description && (
                                <p className="text-[10px] text-[#8B949E] mt-0.5 truncate">{task.description}</p>
                              )}
                              <span className="text-[9px] font-mono text-[#8B949E] block mt-0.5">
                                Created: {taskDate} {task.dueInfo.timeStart ? `• Slot: ${task.dueInfo.timeStart}` : ''}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center space-x-2 shrink-0 ml-3 font-sans">
                            <button onClick={() => startEditTask(task)} className="text-[#8B949E] hover:text-[#FFD60A] p-1.5 hover:bg-[#30363D]/20 rounded-lg transition-colors cursor-pointer" title="Edit Task">
                              <Edit size={13} />
                            </button>
                            <button onClick={() => deleteTask(task.id)} className="text-[#8B949E] hover:text-[#F85149] p-1.5 hover:bg-[#30363D]/20 rounded-lg transition-colors cursor-pointer" title="Delete Task">
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()
      )}

      {/* Edit Task Modal Dialog */}
      {editingTask && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 z-[1000] animate-fade-in" id="edit-task-modal-backdrop">
          <div className="bg-[#161B22] border border-[#30363D] rounded-2xl w-full max-w-lg p-6 shadow-2xl relative">
            <h3 className="font-bold text-slate-100 text-base mb-4 flex items-center gap-2 border-b border-[#30363D] pb-3">
              <Edit size={18} className="text-[#FFD60A]" /> Edit Task Configuration
            </h3>
            
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Title</label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Sub-Category</label>
                  <input
                    type="text"
                    value={editSubcat}
                    onChange={(e) => setEditSubcat(e.target.value)}
                    className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A]"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Priority</label>
                  <select
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as any)}
                    className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2 text-xs text-slate-200 focus:outline-none"
                  >
                    <option value="low">🟢 Low</option>
                    <option value="medium">🟡 Medium</option>
                    <option value="high">🔴 High</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Timeline Horizon</label>
                  <select
                    value={editType}
                    onChange={(e) => setEditType(e.target.value as any)}
                    className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A]"
                  >
                    <option value="daily">Daily Schedule</option>
                    <option value="weekly">Weekly Milestones</option>
                    <option value="monthly">Monthly Horizon</option>
                    <option value="yearly">Yearly Roadmap</option>
                  </select>
                </div>

                {/* Conditional Fields based on selected Type in Edit Modal */}
                {editType === 'daily' && (
                  <div className="col-span-2 space-y-3 p-3 bg-[#1C2128]/50 border border-[#30363D] rounded-xl">
                    <span className="block text-[9px] font-bold font-mono text-[#FFD60A] uppercase">Daily Time & Repeat Options</span>
                    
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[9px] font-mono text-[#8B949E] uppercase mb-1">Start Time</label>
                        <input
                          type="time"
                          value={editTimeStart}
                          onChange={(e) => setEditTimeStart(e.target.value)}
                          className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2 text-xs text-slate-200 focus:outline-none"
                          style={{ colorScheme: 'dark' }}
                        />
                      </div>
                      <div>
                        <label className="block text-[9px] font-mono text-[#8B949E] uppercase mb-1">End Time</label>
                        <input
                          type="time"
                          value={editTimeEnd}
                          onChange={(e) => setEditTimeEnd(e.target.value)}
                          className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2 text-xs text-slate-200 focus:outline-none"
                          style={{ colorScheme: 'dark' }}
                        />
                      </div>
                    </div>

                     <div className="space-y-3.5">
                      <div>
                        <label className="block text-[9px] font-mono text-[#8B949E] uppercase mb-1">Schedule Type</label>
                        <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#1C2128] border border-[#30363D] rounded-xl">
                          <button
                            type="button"
                            onClick={() => {
                              setEditDailyMode('one-time');
                              setEditRepeatDays([]); // clear repeats when switching to one-time
                            }}
                            className={`py-1 text-center text-xs font-mono font-bold rounded-lg transition-all cursor-pointer ${
                              editDailyMode === 'one-time'
                                ? 'bg-[#FFD60A] text-[#0D1117]'
                                : 'text-[#8B949E] hover:text-slate-100'
                            }`}
                          >
                            📅 One-time
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditDailyMode('repeat');
                              setEditDueDate(''); // clear date when switching to repeat
                            }}
                            className={`py-1 text-center text-xs font-mono font-bold rounded-lg transition-all cursor-pointer ${
                              editDailyMode === 'repeat'
                                ? 'bg-[#FFD60A] text-[#0D1117]'
                                : 'text-[#8B949E] hover:text-slate-100'
                            }`}
                          >
                            🔄 Repeat
                          </button>
                        </div>
                      </div>

                      {editDailyMode === 'one-time' ? (
                        <div className="animate-fade-in">
                          <label className="block text-[9px] font-mono text-[#8B949E] uppercase mb-1">Target Date</label>
                          <input
                            type="date"
                            value={editDueDate}
                            onChange={(e) => {
                              setEditDueDate(e.target.value);
                            }}
                            className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-[#FFD60A]"
                            style={{ colorScheme: 'dark' }}
                          />
                        </div>
                      ) : (
                        <div className="animate-fade-in space-y-1.5">
                          <label className="block text-[9px] font-mono text-[#8B949E] uppercase mb-1.5">Repeat Frequency</label>
                          <div className="flex justify-between bg-[#1C2128] border border-[#30363D] rounded-xl p-1.5">
                            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, idx) => {
                              const dayVal = idx === 6 ? 0 : idx + 1;
                              const active = editRepeatDays.includes(dayVal);
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => {
                                    setEditRepeatDays(prev => 
                                      prev.includes(dayVal) ? prev.filter(d => d !== dayVal) : [...prev, dayVal]
                                    );
                                  }}
                                  className={`w-7 h-7 rounded-lg text-[10px] font-bold font-mono transition-colors cursor-pointer ${
                                    active ? 'bg-[#FFD60A] text-[#0D1117]' : 'text-[#8B949E] hover:bg-[#30363D]'
                                  }`}
                                >
                                  {day}
                                </button>
                              );
                            })}
                          </div>
                          {editRepeatDays.length === 0 && (
                            <span className="text-[8px] font-mono text-[#8B949E]/70 mt-1 block">
                              💡 Select at least one day for weekly repetition.
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {editType === 'weekly' && (
                  <div className="col-span-2 p-3 bg-[#1C2128]/50 border border-[#30363D]/60 rounded-xl text-center">
                    <span className="text-xs font-mono text-[#8B949E]">
                      ℹ️ Weekly tasks are active for 7 days from creation. If not marked done within 7 days, they expire.
                    </span>
                  </div>
                )}

                {editType === 'monthly' && (
                  <div className="col-span-2 p-3 bg-[#1C2128]/50 border border-[#30363D]/60 rounded-xl text-center">
                    <span className="text-xs font-mono text-[#8B949E]">
                      ℹ️ Monthly tasks are active for the current calendar month. If not completed before month-end, they expire.
                    </span>
                  </div>
                )}

                {editType === 'yearly' && (
                  <div className="col-span-2 p-3 bg-[#1C2128]/50 border border-[#30363D]/60 rounded-xl text-center">
                    <span className="text-xs font-mono text-[#8B949E]">
                      ℹ️ Yearly tasks are active for the current calendar year. If not completed before year-end, they expire.
                    </span>
                  </div>
                )}

                <div className="col-span-2">
                  <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Description</label>
                  <textarea
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    rows={2}
                    className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A] resize-none"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t border-[#30363D]">
                <button
                  type="button"
                  onClick={() => setEditingTask(null)}
                  className="px-4 py-2 bg-transparent text-xs font-mono text-[#8B949E] hover:text-slate-200 hover:bg-[#30363D] rounded-lg border border-[#30363D] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#FFD60A] text-xs font-mono text-[#0D1117] font-bold hover:bg-[#FFD60A]/90 rounded-lg transition-colors cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
