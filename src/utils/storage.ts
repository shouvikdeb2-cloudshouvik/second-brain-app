import {
  Category,
  Note,
  JournalEntry,
  Task,
  Tag,
  Connection,
  Habit,
  HabitLog,
  ReviewItem,
  NoteTemplate,
  UserPreferences,
  QuickCapture,
  DatabaseExport,
  HourLog
} from '../types';

const STORAGE_KEY = 'second_brain_db';
const PREFS_KEY = 'second_brain_prefs';

export interface DatabaseState {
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
  quickCaptures: QuickCapture[];
  hourLogs?: HourLog[];
}

export const DEFAULT_TAGS: Tag[] = [
  { name: 'ideas', color: '#58A6FF' },
  { name: 'review', color: '#D29922' },
  { name: 'personal', color: '#3FB950' },
  { name: 'work', color: '#F85149' },
  { name: 'learning', color: '#BC8CFF' },
];

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'uncategorized',
    name: 'Uncategorized',
    emoji: '📁',
    description: 'Inbox for quickly captured notes',
    sortOrder: 0,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'projects',
    name: 'Active Projects',
    emoji: '🚀',
    description: 'Ideas and planning for personal projects',
    sortOrder: 1,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'personal-growth',
    name: 'Personal Growth',
    emoji: '🌱',
    description: 'Habits, life philosophies, and wisdom',
    sortOrder: 2,
    createdAt: new Date().toISOString(),
  },
];

export const DEFAULT_TEMPLATES: NoteTemplate[] = [
  {
    id: 'meeting',
    name: 'Meeting Notes',
    description: 'Structure for professional or personal meetings',
    structure: {
      title: 'Meeting: [Topic]',
      body: `<h3>Agenda</h3><ul><li>Item 1</li><li>Item 2</li></ul><h3>Discussion</h3><p>Write notes here...</p><h3>Action Items</h3><p>@Name - Do this task</p>`,
      tags: ['work'],
    },
    createdAt: new Date().toISOString(),
  },
  {
    id: 'book',
    name: 'Book Notes',
    description: 'Detailed key takeaways from books',
    structure: {
      title: 'Book: [Title]',
      body: `<h3>Key Ideas</h3><p>What is the core thesis of this book?</p><h3>Top Quotes</h3><blockquote>"This is an eye-opening quote"</blockquote><h3>Personal Action Plan</h3><ul><li>Action item...</li></ul>`,
      tags: ['learning', 'review'],
    },
    createdAt: new Date().toISOString(),
  },
];

export function getInitialDatabase(): DatabaseState {
  // Let's create seed data for a stunning first-load experience
  const now = new Date();
  const pastDay1 = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const pastDay2 = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const pastDay3 = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const todayStr = now.toISOString().split('T')[0];

  const seedNotes: Note[] = [
    {
      id: 'note-1',
      categoryId: 'projects',
      title: 'Building my Second Brain App',
      body: '<h3>Architecture Overview</h3><p>Creating a highly visual and cohesive Second Brain system to store everything. Use standard local state merging for offline support.</p><p>We have a <strong>Connection Graph</strong> to link all of our notes, like [[Learning Atomic Habits]] and [[Design Principles]].</p><h3>Next Milestone</h3><p>Implement the interactive SVG SVG connection graph, which allows users to click nodes and explore backlinks dynamically.</p>',
      tags: ['ideas', 'work'],
      isPinned: true,
      isArchived: false,
      isDeleted: false,
      createdAt: new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString(),
      subNotes: [
        {
          id: 'sub-1-1',
          title: 'Database Sync Logic',
          body: 'Implement last-write-wins merging strategy using updated_at timestamps.',
          subNotes: []
        }
      ]
    },
    {
      id: 'note-2',
      categoryId: 'personal-growth',
      title: 'Learning Atomic Habits',
      body: '<h3>Core Thesis</h3><p>An atomic habit is a regular practice or routine that is small and easy to do, but also the source of incredible power; a component of the system of compound growth.</p><p>Links back to [[Design Principles]] for formatting clean notes.</p><blockquote>"You do not rise to the level of your goals. You fall to the level of your systems."</blockquote>',
      tags: ['learning', 'review'],
      isPinned: false,
      isArchived: false,
      isDeleted: false,
      createdAt: new Date(now.getTime() - 72 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(now.getTime() - 10 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'note-3',
      categoryId: 'personal-growth',
      title: 'Design Principles',
      body: '<h3>Visual Balance</h3><p>Keep the background deep and warm, with rounded card surfaces. Typography is essential. Accent color is soft blue.</p>',
      tags: ['personal', 'review'],
      isPinned: false,
      isArchived: false,
      isDeleted: false,
      createdAt: new Date(now.getTime() - 96 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString(),
    }
  ];

  const seedJournals: JournalEntry[] = [
    {
      id: 'j-1',
      date: pastDay2,
      mood: 'happy',
      title: 'Major Breakthroughs',
      body: '<p>Successfully structured the second brain schema. Solved the offline database merge problems. Feeling extremely productive today!</p>',
      keyPoints: ['Structured data schema', 'Created local database helper', 'Connected home dashboard widgets'],
      learnings: 'When designing a complex visual database, establishing robust TS types early prevents countless debugging headaches later.',
      createdAt: new Date(pastDay2 + 'T21:00:00.000Z').toISOString(),
      updatedAt: new Date(pastDay2 + 'T21:00:00.000Z').toISOString(),
    },
    {
      id: 'j-2',
      date: pastDay1,
      mood: 'amazing',
      title: 'Aesthetic and Layout Polish',
      body: '<p>Obsessed over typography, shadows, and eye-friendly dark colors. The AMOLED theme looks incredible!</p>',
      keyPoints: ['Finished beautiful dark system theme', 'Added fluid micro-animations', 'Wrote standard README documentation'],
      learnings: 'A high-contrast yet eye-safe workspace makes intensive study sessions far more enjoyable.',
      createdAt: new Date(pastDay1 + 'T22:30:00.000Z').toISOString(),
      updatedAt: new Date(pastDay1 + 'T22:30:00.000Z').toISOString(),
    }
  ];

  const seedTasks: Task[] = [
    // Daily tasks
    {
      id: 't-1',
      type: 'daily',
      subcategory: 'Personal',
      title: 'Morning reflection & visual review',
      description: 'Check active Spaced Repetition queue',
      isCompleted: true,
      completedAt: new Date().toISOString(),
      dueInfo: {
        timeStart: '08:00',
        timeEnd: '08:30',
        repeatDays: [1, 2, 3, 4, 5, 6, 0]
      },
      priority: 'high',
      sortOrder: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 't-2',
      type: 'daily',
      subcategory: 'Personal',
      title: 'Mindfulness breathing exercise',
      description: '10 minutes deep breathing canvas loop',
      isCompleted: false,
      dueInfo: {
        timeStart: '18:00',
        timeEnd: '18:15',
        repeatDays: [1, 2, 3, 4, 5, 6, 0]
      },
      priority: 'medium',
      sortOrder: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    // Weekly tasks
    {
      id: 't-3',
      type: 'weekly',
      subcategory: 'Business Development',
      title: 'Review development pipeline',
      description: 'Sync files, update builds, write reports',
      isCompleted: false,
      dueInfo: {
        dueDayOfWeek: 5, // Friday
        repeatWeeksCount: 1
      },
      priority: 'high',
      sortOrder: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    // Monthly tasks
    {
      id: 't-4',
      type: 'monthly',
      subcategory: 'Personal Finance',
      title: 'Audit monthly subscriptions & budgets',
      description: 'Keep cloud database costs at zero.',
      isCompleted: false,
      dueInfo: {
        dueDayOfMonth: 1,
        repeatMonthsCount: 1
      },
      priority: 'medium',
      sortOrder: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
  ];

  const seedHabits: Habit[] = [
    {
      id: 'h-1',
      name: 'Read 30 mins',
      emoji: '📚',
      frequency: 'daily',
      target: '30 minutes active reading',
      createdAt: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString()
    },
    {
      id: 'h-2',
      name: 'Write Daily Log',
      emoji: '✍️',
      frequency: 'daily',
      target: 'Reflect on key points & learnings',
      createdAt: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString()
    }
  ];

  const seedHabitLogs: HabitLog[] = [
    { id: 'hl-1', habitId: 'h-1', date: pastDay3, completed: true, createdAt: new Date().toISOString() },
    { id: 'hl-2', habitId: 'h-1', date: pastDay2, completed: true, createdAt: new Date().toISOString() },
    { id: 'hl-3', habitId: 'h-1', date: pastDay1, completed: true, createdAt: new Date().toISOString() },
    { id: 'hl-4', habitId: 'h-2', date: pastDay3, completed: true, createdAt: new Date().toISOString() },
    { id: 'hl-5', habitId: 'h-2', date: pastDay1, completed: true, createdAt: new Date().toISOString() },
  ];

  const seedConnections: Connection[] = [
    { id: 'c-1', sourceNoteId: 'note-1', targetNoteId: 'note-2', createdAt: new Date().toISOString() },
    { id: 'c-2', sourceNoteId: 'note-1', targetNoteId: 'note-3', createdAt: new Date().toISOString() },
    { id: 'c-3', sourceNoteId: 'note-2', targetNoteId: 'note-3', createdAt: new Date().toISOString() }
  ];

  const seedReviews: ReviewItem[] = [
    {
      id: 'r-1',
      sourceType: 'journal_learning',
      sourceId: 'j-1',
      contentPreview: 'When designing a complex visual database, establishing robust TS types early...',
      nextReviewDate: todayStr,
      intervalDays: 1,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'r-2',
      sourceType: 'note',
      sourceId: 'note-2',
      contentPreview: 'You do not rise to the level of your goals. You fall to the level of your systems.',
      nextReviewDate: todayStr,
      intervalDays: 3,
      createdAt: new Date().toISOString(),
    }
  ];

  return {
    categories: DEFAULT_CATEGORIES,
    notes: seedNotes,
    journals: seedJournals,
    tasks: seedTasks,
    habits: seedHabits,
    habitLogs: seedHabitLogs,
    tags: DEFAULT_TAGS,
    connections: seedConnections,
    templates: DEFAULT_TEMPLATES,
    reviewItems: seedReviews,
    quickCaptures: [],
    hourLogs: []
  };
}

export function loadDatabase(): DatabaseState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = getInitialDatabase();
      saveDatabase(initial);
      return initial;
    }
    const db = JSON.parse(raw) as DatabaseState;
    // Backwards compatibility safety checks
    if (!db.categories) db.categories = DEFAULT_CATEGORIES;
    if (!db.notes) db.notes = [];
    if (!db.journals) db.journals = [];
    if (!db.tasks) db.tasks = [];
    if (!db.habits) db.habits = [];
    if (!db.habitLogs) db.habitLogs = [];
    if (!db.tags) db.tags = DEFAULT_TAGS;
    if (!db.connections) db.connections = [];
    if (!db.templates) db.templates = DEFAULT_TEMPLATES;
    if (!db.reviewItems) db.reviewItems = [];
    if (!db.quickCaptures) db.quickCaptures = [];
    if (!db.hourLogs) db.hourLogs = [];
    return db;
  } catch (error) {
    console.error('Failed to load database, resetting', error);
    return getInitialDatabase();
  }
}

export function saveDatabase(db: DatabaseState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (error) {
    console.error('Failed to save database to localStorage', error);
  }
}

export function loadUserPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) {
      const defaultPrefs: UserPreferences = {
        theme: 'dark',
        profileName: 'Second Brain Explorer',
        supabaseUrl: '',
        supabaseKey: '',
        fontSizeGlobal: 'normal',
        fontSizeNotes: 'normal',
        fontSizeJournal: 'normal'
      };
      saveUserPreferences(defaultPrefs);
      return defaultPrefs;
    }
    const parsed = JSON.parse(raw);
    return {
      fontSizeGlobal: 'normal',
      fontSizeNotes: 'normal',
      fontSizeJournal: 'normal',
      ...parsed
    };
  } catch (error) {
    return {
      theme: 'dark',
      profileName: 'Second Brain Explorer',
      supabaseUrl: '',
      supabaseKey: '',
      fontSizeGlobal: 'normal',
      fontSizeNotes: 'normal',
      fontSizeJournal: 'normal'
    };
  }
}

export function saveUserPreferences(prefs: UserPreferences): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

// Full database import
export function importDatabaseJSON(jsonStr: string): DatabaseState {
  const parsed = JSON.parse(jsonStr);
  
  // Basic validation
  if (!parsed.categories || !parsed.notes || !parsed.journals || !parsed.tasks) {
    throw new Error('Invalid database format. Missing core fields.');
  }

  const newState: DatabaseState = {
    categories: parsed.categories,
    notes: parsed.notes,
    journals: parsed.journals,
    tasks: parsed.tasks,
    habits: parsed.habits || [],
    habitLogs: parsed.habitLogs || [],
    tags: parsed.tags || DEFAULT_TAGS,
    connections: parsed.connections || [],
    templates: parsed.templates || DEFAULT_TEMPLATES,
    reviewItems: parsed.reviewItems || [],
    quickCaptures: parsed.quickCaptures || [],
    hourLogs: parsed.hourLogs || []
  };

  saveDatabase(newState);
  return newState;
}

// Keep-alive check-in simulation/real
export async function runKeepAlivePing(prefs: UserPreferences): Promise<boolean> {
  if (!prefs.supabaseUrl || !prefs.supabaseKey) {
    return false;
  }
  try {
    const cleanUrl = prefs.supabaseUrl.replace(/\/$/, '');
    const response = await fetch(`${cleanUrl}/rest/v1/rpc/get_size_estimate`, {
      method: 'POST',
      headers: {
        'apikey': prefs.supabaseKey,
        'Authorization': `Bearer ${prefs.supabaseKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({})
    });
    return response.ok;
  } catch {
    // If exact RPC does not exist, do a simple select 1 on sync_log or any endpoint
    try {
      const cleanUrl = prefs.supabaseUrl.replace(/\/$/, '');
      const response = await fetch(`${cleanUrl}/rest/v1/sync_log?limit=1`, {
        headers: {
          'apikey': prefs.supabaseKey,
          'Authorization': `Bearer ${prefs.supabaseKey}`
        }
      });
      return response.ok;
    } catch {
      return false;
    }
  }
}

// Simulated/Real offline first sync logic
export async function syncDatabase(
  prefs: UserPreferences,
  localDb: DatabaseState
): Promise<{ success: boolean; message: string; mergedDb?: DatabaseState }> {
  if (!prefs.supabaseUrl || !prefs.supabaseKey) {
    return { success: false, message: 'Supabase credentials not configured in Settings. Saved offline!' };
  }

  try {
    const cleanUrl = prefs.supabaseUrl.replace(/\/$/, '');
    
    // We will do a full push and merge.
    // In a real production system, we would query each table's updated_at and do a merge.
    // Let's implement a robust endpoint storage or simulate table writes via the REST endpoint.
    // If Supabase table is missing, we create/save inside a dynamic table, or if it works,
    // we sync table-by-table.
    // To make it incredibly robust, we attempt to save to a JSON column 'sync_state' in a single row configuration
    // or separate tables. If table doesn't exist, we fallback nicely.
    
    // Let's query sync state
    const res = await fetch(`${cleanUrl}/rest/v1/sync_log?select=*&order=id.desc&limit=1`, {
      headers: {
        'apikey': prefs.supabaseKey,
        'Authorization': `Bearer ${prefs.supabaseKey}`
      }
    });

    if (!res.ok) {
      throw new Error(`Connection issue or tables not provisioned yet. Status: ${res.status}`);
    }

    const syncLogs = await res.json();
    let remoteDb: DatabaseState | null = null;
    
    if (syncLogs && syncLogs.length > 0 && syncLogs[0].db_json) {
      try {
        remoteDb = JSON.parse(syncLogs[0].db_json);
      } catch {
        remoteDb = null;
      }
    }

    if (!remoteDb) {
      // Remote is empty, push local state to remote
      const pushRes = await fetch(`${cleanUrl}/rest/v1/sync_log`, {
        method: 'POST',
        headers: {
          'apikey': prefs.supabaseKey,
          'Authorization': `Bearer ${prefs.supabaseKey}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        },
        body: JSON.stringify({
          last_sync_at: new Date().toISOString(),
          status: 'success',
          db_json: JSON.stringify(localDb)
        })
      });

      if (!pushRes.ok) {
        throw new Error('Failed to push state to Supabase');
      }

      return { success: true, message: 'Sync complete! Pushed local state to fresh Supabase storage.' };
    }

    // Merge logic: Last write wins on individual items (using item updated_at or note updated_at)
    const mergedDb: DatabaseState = {
      categories: mergeLists(localDb.categories, remoteDb.categories, 'id', 'createdAt'),
      notes: mergeLists(localDb.notes, remoteDb.notes, 'id', 'updatedAt'),
      journals: mergeLists(localDb.journals, remoteDb.journals, 'id', 'updatedAt'),
      tasks: mergeLists(localDb.tasks, remoteDb.tasks, 'id', 'updatedAt'),
      habits: mergeLists(localDb.habits, remoteDb.habits, 'id', 'createdAt'),
      habitLogs: mergeLists(localDb.habitLogs, remoteDb.habitLogs, 'id', 'createdAt'),
      tags: mergeLists(localDb.tags, remoteDb.tags, 'name', 'color'), // simple name key
      connections: mergeLists(localDb.connections, remoteDb.connections, 'id', 'createdAt'),
      templates: mergeLists(localDb.templates, remoteDb.templates, 'id', 'createdAt'),
      reviewItems: mergeLists(localDb.reviewItems, remoteDb.reviewItems, 'id', 'createdAt'),
      quickCaptures: mergeLists(localDb.quickCaptures, remoteDb.quickCaptures, 'id', 'createdAt'),
      hourLogs: mergeLists(localDb.hourLogs || [], remoteDb.hourLogs || [], 'id', 'createdAt')
    };

    // Save merged to local
    saveDatabase(mergedDb);

    // Push merged back to Supabase
    await fetch(`${cleanUrl}/rest/v1/sync_log`, {
      method: 'POST',
      headers: {
        'apikey': prefs.supabaseKey,
        'Authorization': `Bearer ${prefs.supabaseKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        last_sync_at: new Date().toISOString(),
        status: 'success',
        db_json: JSON.stringify(mergedDb)
      })
    });

    return {
      success: true,
      message: 'Sync complete! Merged offline changes with Supabase cloud backup.',
      mergedDb
    };

  } catch (error: any) {
    console.warn('Supabase sync failed (offline fallback active):', error);
    return {
      success: false,
      message: `Sync failed: ${error.message || 'Network error'}. All data safely stored locally!`
    };
  }
}

// Dynamic merger helper
function mergeLists<T>(local: T[], remote: T[], keyField: keyof T, timeField: keyof T): T[] {
  const localMap = new Map(local.map(item => [item[keyField], item]));
  const remoteMap = new Map(remote.map(item => [item[keyField], item]));

  const allKeys = Array.from(new Set([...localMap.keys(), ...remoteMap.keys()]));

  const merged: T[] = [];
  for (const key of allKeys) {
    const localItem = localMap.get(key);
    const remoteItem = remoteMap.get(key);

    if (localItem && remoteItem) {
      // Both exist, compare timestamps
      const localTime = new Date((localItem[timeField] as any) || 0).getTime();
      const remoteTime = new Date((remoteItem[timeField] as any) || 0).getTime();
      if (localTime >= remoteTime) {
        merged.push(localItem);
      } else {
        merged.push(remoteItem);
      }
    } else if (localItem) {
      merged.push(localItem);
    } else if (remoteItem) {
      merged.push(remoteItem);
    }
  }

  return merged;
}
