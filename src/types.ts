export interface Category {
  id: string;
  name: string;
  emoji: string;
  description: string;
  color?: string;
  parentId?: string; // One level of nesting
  sortOrder: number;
  createdAt: string;
}

export interface MindMapNode {
  id: string;
  label: string;
  parentId?: string;
  x?: number;
  y?: number;
  color?: string;
  size?: 'small' | 'medium' | 'large';
}

export interface MindMap {
  nodes: MindMapNode[];
}

export interface ChartDataPoint {
  label: string;
  value: number;
}

export interface InlineChart {
  type: 'bar' | 'line' | 'pie';
  title: string;
  data: ChartDataPoint[];
}

export interface SubNote {
  id: string;
  title: string;
  body: string;
  subNotes?: SubNote[]; // recursive up to 3 levels in UI
}

export interface Note {
  id: string;
  categoryId: string;
  title: string;
  body: string; // HTML or Markdown or text content
  tags: string[]; // tag names
  isPinned: boolean;
  isArchived: boolean;
  isDeleted: boolean;
  deletedAt?: string;
  templateId?: string;
  sketchData?: string; // base64 or SVG path string for drawings
  mindMap?: MindMap;
  inlineChart?: InlineChart;
  subNotes?: SubNote[];
  images?: string[]; // base64 or local object URLs for image attachments
  voiceNotes?: { id: string; audioUrl: string; transcription?: string; createdAt: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface JournalEntry {
  id: string;
  date: string; // YYYY-MM-DD
  mood: 'sad' | 'neutral' | 'good' | 'happy' | 'amazing';
  title: string;
  body: string;
  keyPoints: string[]; // bullets
  learnings: string; // core highlighted learning
  sketchData?: string;
  mindMap?: MindMap;
  inlineChart?: InlineChart;
  subNotes?: SubNote[];
  images?: string[]; // base64 or local object URLs for image attachments
  voiceNotes?: { id: string; audioUrl: string; transcription?: string; createdAt: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface Task {
  id: string;
  type: 'daily' | 'weekly' | 'monthly' | 'yearly';
  subcategory: string; // e.g. "Personal", "Business", etc.
  title: string;
  description: string;
  isCompleted: boolean;
  completedAt?: string;
  dueInfo: {
    timeStart?: string; // HH:MM for daily
    timeEnd?: string;   // HH:MM for daily
    dueDate?: string;   // YYYY-MM-DD for daily scheduled date
    dueDayOfWeek?: number; // 0 (Sun) - 6 (Sat) for weekly
    dueDayOfMonth?: number; // 1-31 for monthly
    dueMonthOfYear?: number; // 0-11 for yearly
    repeatDays?: number[]; // [1,2,3...] days of week for daily repeat
    repeatWeeksCount?: number; // weekly repeat frequency (1, 2, 4...)
    repeatMonthsCount?: number; // monthly repeat frequency (1, 2, 3...)
  };
  priority: 'low' | 'medium' | 'high';
  sortOrder: number;
  completedDates?: string[]; // list of YYYY-MM-DD strings of daily task completion dates
  createdAt: string;
  updatedAt: string;
}

export interface Tag {
  name: string;
  color: string;
}

export interface Connection {
  id: string;
  sourceNoteId: string;
  targetNoteId: string;
  createdAt: string;
}

export interface Habit {
  id: string;
  name: string;
  emoji: string;
  frequency: 'daily' | 'weekly';
  target: string; // e.g., "Read 30 min"
  createdAt: string;
}

export interface HabitLog {
  id: string;
  habitId: string;
  date: string; // YYYY-MM-DD
  completed: boolean;
  createdAt: string;
}

export interface ReviewItem {
  id: string;
  sourceType: 'note' | 'journal_learning';
  sourceId: string;
  contentPreview: string;
  nextReviewDate: string; // YYYY-MM-DD
  intervalDays: number; // 1 -> 3 -> 7 -> 14 -> 30 -> 90 -> done
  createdAt: string;
}

export interface NoteTemplate {
  id: string;
  name: string;
  description: string;
  structure: {
    title: string;
    body: string;
    tags: string[];
    subNotes?: SubNote[];
  };
  createdAt: string;
}

export interface UserPreferences {
  theme: 'dark' | 'amoled';
  profileName: string;
  profileAvatar?: string;
  supabaseUrl: string;
  supabaseKey: string;
  lastSyncAt?: string;
  fontSizeGlobal?: 'small' | 'normal' | 'large' | 'extra-large';
  fontSizeNotes?: 'small' | 'normal' | 'large' | 'extra-large';
  fontSizeJournal?: 'small' | 'normal' | 'large' | 'extra-large';
}

export interface QuickCapture {
  id: string;
  content: string;
  createdAt: string;
}

export interface HourLog {
  id: string; // format: YYYY-MM-DD-HH
  date: string; // YYYY-MM-DD
  hour: number; // 0 - 23
  status: 'productive' | 'neutral' | 'waste';
  createdAt: string;
}

export interface DatabaseExport {
  export_date: string;
  version: string;
  categories: Category[];
  notes: Note[];
  journals: JournalEntry[];
  tasks: Task[];
  habits: Habit[];
  habitLogs: HabitLog[];
  tags: Tag[];
  connections: Connection[];
  templates: NoteTemplate[];
  reviewItems: ReviewItem[];
  quickCaptures?: QuickCapture[];
  hourLogs?: HourLog[];
}
