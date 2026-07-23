import React from 'react';
import { Task } from '../types';
import { Clock, Play, CheckCircle2, Calendar, AlertCircle } from 'lucide-react';

/**
 * Parses a "HH:MM" or "H:MM" time string (supporting optional AM/PM or 24-hour formats)
 * into absolute minutes from midnight.
 * 
 * Includes smart PM heuristics:
 * - If hour is between 1 and 7 and no AM/PM is specified, it is treated as PM (13:00 to 19:00).
 */
export const getMinutesFromMidnight = (timeStr: string): number | null => {
  if (!timeStr) return null;
  const clean = timeStr.trim().toLowerCase();
  
  // Regex to match hours, minutes, and optional am/pm
  const match = clean.match(/^(\d{1,2})[:.](\d{2})\s*(am|pm)?$/);
  if (!match) return null;
  
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const ampm = match[3];
  
  if (ampm === 'pm' && hours < 12) {
    hours += 12;
  } else if (ampm === 'am' && hours === 12) {
    hours = 0;
  } else if (!ampm) {
    // Smart heuristic: assume hours 1-7 are PM unless it's explicitly styled with a leading zero
    // (e.g. "03:00") which represents standard 24h visual time selection.
    const hasLeadingZero = match[1].length === 2 && match[1].startsWith('0');
    if (hours > 0 && hours <= 7 && !hasLeadingZero) {
      hours += 12;
    }
  }
  
  return hours * 60 + minutes;
};

/**
 * Formats minutes from midnight back into a clean 12-hour AM/PM string for visual display.
 */
export const formatMinutesTo12hr = (totalMinutes: number): string => {
  const hours24 = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${minutes.toString().padStart(2, '0')} ${ampm}`;
};

export interface ProgressState {
  status: 'upcoming' | 'active' | 'ended';
  percent: number;
  text: string;
  timeLabel: string;
  remainingMinutes?: number;
  startMinutes: number;
  endMinutes: number;
}

/**
 * Computes exact real-time progression for a given task relative to the current time.
 */
export const getTaskProgress = (task: Task, currentMinutes: number): ProgressState | null => {
  if (!task.dueInfo.timeStart) return null;
  
  const startMin = getMinutesFromMidnight(task.dueInfo.timeStart);
  if (startMin === null) return null;
  
  // Default to a 1-hour duration if no end time is specified
  const endMin = task.dueInfo.timeEnd 
    ? getMinutesFromMidnight(task.dueInfo.timeEnd) 
    : startMin + 60;
    
  if (endMin === null || endMin <= startMin) return null;
  
  const timeLabel = `${formatMinutesTo12hr(startMin)}${task.dueInfo.timeEnd ? ` - ${formatMinutesTo12hr(endMin)}` : ''}`;
  
  if (currentMinutes < startMin) {
    const diff = startMin - currentMinutes;
    return {
      status: 'upcoming',
      percent: 0,
      text: diff >= 60 
        ? `In ${Math.floor(diff / 60)}h ${diff % 60}m` 
        : `In ${diff}m`,
      timeLabel,
      startMinutes: startMin,
      endMinutes: endMin
    };
  } else if (currentMinutes >= startMin && currentMinutes < endMin) {
    const duration = endMin - startMin;
    const elapsed = currentMinutes - startMin;
    const remaining = endMin - currentMinutes;
    const percent = Math.min(100, Math.max(0, Math.round((elapsed / duration) * 100)));
    
    return {
      status: 'active',
      percent,
      text: `${percent}% done • ${remaining}m left`,
      timeLabel,
      remainingMinutes: remaining,
      startMinutes: startMin,
      endMinutes: endMin
    };
  } else {
    const diff = currentMinutes - endMin;
    return {
      status: 'ended',
      percent: 100,
      text: diff >= 60 
        ? `${Math.floor(diff / 60)}h ${diff % 60}m ago` 
        : `${diff}m ago`,
      timeLabel,
      startMinutes: startMin,
      endMinutes: endMin
    };
  }
};

interface TaskProgressLineProps {
  task: Task;
  currentMinutes: number;
}

/**
 * Progress Bar Component: Renders a smooth, interactive timeline line
 * indicating elapsed time vs remaining time like a video playbar.
 */
export function TaskProgressLine({ task, currentMinutes }: TaskProgressLineProps) {
  const progress = getTaskProgress(task, currentMinutes);
  if (!progress) return null;

  const { status, percent, text, timeLabel } = progress;

  // Check if the task is ended but NOT completed
  const isEndedIncomplete = status === 'ended' && !task.isCompleted;

  // Visual cues based on real-time status and completion state
  const barColor = 
    isEndedIncomplete ? 'bg-[#F85149]/40' : 
    task.isCompleted ? 'bg-[#3FB950]' : 
    status === 'active' ? 'bg-[#FFD60A]' : 
    status === 'upcoming' ? 'bg-[#30363D]' : 
    'bg-[#8B949E]/40';

  const textColor = 
    isEndedIncomplete ? 'text-[#F85149]' :
    task.isCompleted ? 'text-[#3FB950]' :
    status === 'active' ? 'text-[#FFD60A]' : 
    status === 'upcoming' ? 'text-[#8B949E]' : 
    'text-[#8B949E]/70';

  const badgeBg = 
    isEndedIncomplete ? 'bg-[#F85149]/10 border-[#F85149]/30 text-[#F85149]' :
    task.isCompleted ? 'bg-[#3FB950]/10 border-[#3FB950]/30 text-[#3FB950]' :
    status === 'active' ? 'bg-[#FFD60A]/10 border-[#FFD60A]/40 text-[#FFD60A]' : 
    status === 'upcoming' ? 'bg-[#1C2128] border-[#30363D] text-[#8B949E]' : 
    'bg-[#1C2128]/50 border-[#30363D]/40 text-[#8B949E]/70';

  const displayText = 
    isEndedIncomplete ? 'Time Expired • Incomplete' :
    task.isCompleted ? 'Completed' :
    text;

  return (
    <div className="w-full space-y-1.5 mt-2" id={`task-progress-wrapper-${task.id}`}>
      {/* Time and percentage metrics */}
      <div className="flex justify-between items-center text-[10px] font-mono gap-2">
        <span className={`px-2 py-0.5 rounded-md border font-semibold flex items-center gap-1 ${badgeBg} shrink-0`}>
          <Clock size={10} className={status === 'active' && !task.isCompleted ? 'animate-pulse' : ''} />
          <span>{timeLabel}</span>
        </span>
        <span className={`font-semibold tracking-wider flex items-center gap-1 ${textColor} min-w-0`}>
          {status === 'active' && !task.isCompleted && (
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#FFD60A] mr-1.5 animate-ping shrink-0" />
          )}
          {isEndedIncomplete && <AlertCircle size={10} className="shrink-0 animate-pulse" />}
          {task.isCompleted && <CheckCircle2 size={10} className="shrink-0 text-[#3FB950]" />}
          <span className="truncate">{displayText}</span>
        </span>
      </div>

      {/* Video-player style visual line progress bar */}
      <div 
        className="relative w-full h-2 bg-[#1C2128] border border-[#30363D] rounded-full overflow-hidden group"
        title={task.isCompleted ? 'Completed' : isEndedIncomplete ? 'Expired Incomplete' : `${percent}% Elapsed`}
      >
        {/* Glow behind the active bar */}
        {status === 'active' && !task.isCompleted && (
          <div 
            className="absolute top-0 left-0 h-full bg-[#FFD60A]/20 blur-sm transition-all duration-1000"
            style={{ width: `${percent}%` }}
          />
        )}
        
        {/* Active Fill line */}
        <div 
          className={`h-full rounded-full transition-all duration-1000 ${barColor}`}
          style={{ width: task.isCompleted ? '100%' : `${percent}%` }}
        />

        {/* Pulsing play-head handle for currently active tasks */}
        {status === 'active' && !task.isCompleted && percent > 0 && percent < 100 && (
          <div 
            className="absolute top-0 h-full w-1 bg-white shadow-[0_0_8px_#FFF] animate-pulse"
            style={{ left: `calc(${percent}% - 2px)` }}
          />
        )}
      </div>
    </div>
  );
}

interface LiveTaskTrackerProps {
  tasks: Task[];
  currentTime: Date;
  onToggleComplete: (taskId: string) => void;
}

/**
 * LiveTaskTracker: Renders a premium, real-time "Day Progression Dashboard"
 * showcasing the active task, countdowns, and current actual clock.
 */
export function LiveTaskTracker({ tasks, currentTime, onToggleComplete }: LiveTaskTrackerProps) {
  const currentMinutes = currentTime.getHours() * 60 + currentTime.getMinutes();
  
  const getLocalDateString = (d: Date = new Date()) => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  // Extract all daily tasks scheduled for today with valid starting times
  const dayOfWeek = currentTime.getDay(); // 0-6 where 0 is Sunday
  const todayStr = currentTime.toDateString();
  const todayYmd = getLocalDateString(currentTime); // YYYY-MM-DD

  const timedTasks = tasks
    .filter(t => {
      if (t.type !== 'daily' || !t.dueInfo.timeStart) return false;
      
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
  
  if (timedTasks.length === 0) {
    return (
      <div className="bg-[#161B22]/60 border border-[#30363D]/60 rounded-2xl p-4 text-center" id="live-tracker-empty">
        <p className="text-[11px] font-mono text-[#8B949E]">
          💡 Add a start time (e.g., <code className="text-slate-300">09:00</code>) to your daily tasks on the left to activate the **Real-Time Schedule Tracker**!
        </p>
      </div>
    );
  }

  // Map each task to its computed real-time progress state
  const mapped = timedTasks.map(task => ({
    task,
    progress: getTaskProgress(task, currentMinutes)
  })).filter(item => item.progress !== null) as { task: Task; progress: ProgressState }[];

  // Find all currently active tasks
  const activeItems = mapped.filter(item => item.progress.status === 'active' && !item.task.isCompleted);
  
  // Find next upcoming task (smallest start time that is greater than currentMinutes)
  const upcomingItems = mapped
    .filter(item => item.progress.status === 'upcoming' && !item.task.isCompleted)
    .sort((a, b) => a.progress.startMinutes - b.progress.startMinutes);
  const nextItem = upcomingItems[0];

  // Completed timed tasks count
  const completedTimedCount = timedTasks.filter(t => t.isCompleted).length;
  const totalTimedCount = timedTasks.length;
  const overallPct = Math.round((completedTimedCount / totalTimedCount) * 100);

  // Simple formatting helper for clock
  const timeString = currentTime.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });

  return (
    <div 
      className="bg-gradient-to-br from-[#161B22] to-[#1C2128] border border-[#30363D] rounded-2xl p-5 space-y-4 shadow-xl relative overflow-hidden" 
      id="live-realtime-schedule-dashboard"
    >
      {/* Absolute glass ambient glow */}
      <div className="absolute -top-12 -right-12 w-32 h-32 rounded-full bg-[#FFD60A]/5 blur-3xl pointer-events-none" />

      {/* Header section with clock */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#30363D]/70 pb-3.5">
        <div className="space-y-0.5">
          <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block">⚡ Real-Time Day Sync</span>
          <h2 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
            Today's Schedule Progress
          </h2>
        </div>
        
        {/* Dynamic Digital Clock */}
        <div className="bg-black/40 border border-[#30363D] px-3.5 py-1.5 rounded-xl flex items-center gap-2 self-start sm:self-auto shadow-inner">
          <span className="w-2 h-2 rounded-full bg-[#3FB950] animate-pulse" />
          <span className="text-xs font-mono font-bold text-slate-200 tracking-wide">
            {timeString}
          </span>
        </div>
      </div>

      {/* Main interactive state section */}
      {activeItems.length > 0 ? (
        <div className="space-y-3">
          {activeItems.map((item) => (
            <div key={item.task.id} className="bg-[#242212]/30 border border-[#FFD60A]/20 rounded-xl p-4 space-y-3 animate-fade-in">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono text-[#FFD60A] font-bold uppercase tracking-wider flex items-center gap-1">
                  <Play size={10} className="fill-[#FFD60A] animate-pulse" /> Live Focus Now
                </span>
                <button
                  onClick={() => onToggleComplete(item.task.id)}
                  className="text-[10px] font-mono bg-[#FFD60A] text-[#0D1117] font-bold px-2.5 py-1 rounded-md hover:bg-white transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                >
                  <CheckCircle2 size={11} />
                  <span>Mark Done</span>
                </button>
              </div>

              <div>
                <h3 className="text-xs font-bold text-slate-100">{item.task.title}</h3>
                {item.task.description && (
                  <p className="text-[10px] text-[#8B949E] mt-0.5">{item.task.description}</p>
                )}
              </div>

              <TaskProgressLine task={item.task} currentMinutes={currentMinutes} />
            </div>
          ))}
        </div>
      ) : nextItem ? (
        <div className="bg-[#161B22] border border-[#30363D]/80 rounded-xl p-4 space-y-2.5 animate-fade-in">
          <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block">⏳ Coming Up Next</span>
          
          <div className="flex justify-between items-start gap-4">
            <div className="min-w-0 flex-1">
              <h3 className="text-xs font-bold text-slate-200 break-words">{nextItem.task.title}</h3>
              {nextItem.task.description && (
                <p className="text-[10px] text-[#8B949E] mt-0.5 truncate max-w-full">{nextItem.task.description}</p>
              )}
            </div>
            <span className="text-[10px] font-mono text-[#FFD60A] bg-[#FFD60A]/10 border border-[#FFD60A]/30 px-2 py-0.5 rounded shrink-0 whitespace-nowrap">
              {nextItem.progress.text}
            </span>
          </div>

          <TaskProgressLine task={nextItem.task} currentMinutes={currentMinutes} />
        </div>
      ) : timedTasks.every(t => t.isCompleted) ? (
        <div className="bg-[#1a2e1d] border border-[#2ea44f]/30 rounded-xl p-5 text-center space-y-2 animate-fade-in">
          <CheckCircle2 size={24} className="text-[#3FB950] mx-auto animate-bounce" />
          <h3 className="text-xs font-bold text-[#3FB950]">All Daily Time Slots Concluded!</h3>
          <p className="text-[10px] text-[#8B949E] max-w-sm mx-auto">
            Amazing work! You've successfully accomplished every scheduled milestone for today.
          </p>
        </div>
      ) : (() => {
        const incompleteExpiredCount = timedTasks.filter(t => !t.isCompleted && (getMinutesFromMidnight(t.dueInfo.timeEnd || t.dueInfo.timeStart || '') || 0) <= currentMinutes).length;
        if (incompleteExpiredCount > 0) {
          return (
            <div className="bg-[#1C1616] border border-[#F85149]/30 rounded-xl p-5 text-center space-y-2 animate-fade-in">
              <AlertCircle size={24} className="text-[#F85149] mx-auto animate-pulse" />
              <h3 className="text-xs font-bold text-[#F85149] uppercase tracking-wider font-mono">Time Slots Expired</h3>
              <p className="text-[10px] text-[#8B949E] max-w-sm mx-auto">
                You have {incompleteExpiredCount} scheduled slot{incompleteExpiredCount > 1 ? 's' : ''} today that ended without completion. Check them off in the list below to complete your daily roadmap.
              </p>
            </div>
          );
        }
        return (
          <div className="bg-[#161B22]/40 border border-[#30363D]/40 rounded-xl p-5 text-center space-y-1 animate-fade-in">
            <Calendar size={18} className="text-[#8B949E] mx-auto opacity-70" />
            <h3 className="text-xs font-semibold text-slate-300">Milestones Standing By</h3>
            <p className="text-[10px] text-[#8B949E] max-w-sm mx-auto">
              You have {timedTasks.filter(t => !t.isCompleted).length} remaining timed tasks. Next slot will activate automatically.
            </p>
          </div>
        );
      })()}

      {/* Progress meter across all daily timed slots */}
      <div className="pt-2 border-t border-[#30363D]/40 flex items-center justify-between gap-4 text-[10px] font-mono">
        <span className="text-[#8B949E]">Slot Completion:</span>
        <div className="flex-1 max-w-[120px] bg-[#1C2128] h-2 rounded-full overflow-hidden border border-[#30363D]">
          <div 
            className="bg-[#3FB950] h-full transition-all duration-700" 
            style={{ width: `${overallPct}%` }}
          />
        </div>
        <span className="font-bold text-slate-200">{overallPct}% ({completedTimedCount}/{totalTimedCount})</span>
      </div>
    </div>
  );
}
