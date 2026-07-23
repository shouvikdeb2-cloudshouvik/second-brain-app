import React, { useState, useEffect } from 'react';
import { 
  loadDatabase, 
  saveDatabase, 
  loadUserPreferences, 
  saveUserPreferences, 
  runKeepAlivePing,
  DatabaseState
} from './utils/storage';
import { UserPreferences, Note, JournalEntry, Task } from './types';

// Tab components
import HomeTab from './components/HomeTab';
import NotesTab from './components/NotesTab';
import JournalTab from './components/JournalTab';
import TasksTab from './components/TasksTab';
import MoreTab from './components/MoreTab';

// Icons
import { 
  Home, BookOpen, BookText, CheckSquare, Layers, Search, 
  CloudLightning, Wifi, WifiOff, X, ArrowUpRight, Clock 
} from 'lucide-react';

export default function App() {
  const [db, setDb] = useState<DatabaseState>(() => loadDatabase());
  const [preferences, setPreferences] = useState<UserPreferences>(() => loadUserPreferences());
  const [activeTab, setActiveTab] = useState<string>('home');
  
  const getLocalDateString = (d: Date = new Date()) => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  // Cross-tab states
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [journalDate, setJournalDate] = useState<string>(() => getLocalDateString());

  // UI state
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'warning' | 'info' } | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchTypeFilter, setSearchTypeFilter] = useState<'all' | 'notes' | 'journals' | 'tasks'>('all');
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  // Sync / Keep alive status
  const [syncStatus, setSyncStatus] = useState<'offline' | 'checking' | 'active'>('offline');

  // Load state and trigger ping/connections
  useEffect(() => {
    // Monitor online status
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Run Supabase keep-alive ping on startup if configured
    const runPing = async () => {
      if (preferences.supabaseUrl && preferences.supabaseKey) {
        setSyncStatus('checking');
        const active = await runKeepAlivePing(preferences);
        setSyncStatus(active ? 'active' : 'offline');
      }
    };
    runPing();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [preferences.supabaseUrl, preferences.supabaseKey]);

  // Auto save DB whenever it changes
  useEffect(() => {
    saveDatabase(db);
  }, [db]);

  // Save Preferences whenever they change
  useEffect(() => {
    saveUserPreferences(preferences);
  }, [preferences]);

  // Toast notifier
  const triggerToast = (msg: string, type: 'success' | 'warning' | 'info' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  // Quick Capture handler (lands in uncategorized notes, consolidated in a single note per day)
  const addQuickCapture = (content: string) => {
    const todayLabel = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const targetTitle = 'Quick Capture: ' + todayLabel;
    
    setDb(prev => {
      const existingNoteIdx = prev.notes.findIndex(
        n => n.categoryId === 'uncategorized' && n.title === targetTitle && !n.isDeleted
      );
      
      const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      
      if (existingNoteIdx !== -1) {
        // Prepending to the existing daily quick capture note with a visual line break
        const updatedNotes = [...prev.notes];
        const existingNote = updatedNotes[existingNoteIdx];
        const newline = `<div class="mb-2 pb-2 border-b border-[#30363D]/40 text-xs text-[#8B949E] flex items-center gap-1.5"><span class="text-[#FFD60A] font-mono text-[10px] shrink-0">[${timestamp}]</span><span>${content}</span></div>`;
        const updatedNote = {
          ...existingNote,
          body: newline + existingNote.body,
          updatedAt: new Date().toISOString()
        };
        updatedNotes[existingNoteIdx] = updatedNote;
        return {
          ...prev,
          notes: updatedNotes
        };
      } else {
        // Creating a new daily quick capture note
        const initialBody = `<div class="text-xs text-[#8B949E] flex items-center gap-1.5"><span class="text-[#FFD60A] font-mono text-[10px] shrink-0">[${timestamp}]</span><span>${content}</span></div>`;
        const newNote: Note = {
          id: 'note-' + Date.now(),
          categoryId: 'uncategorized',
          title: targetTitle,
          body: initialBody,
          tags: ['ideas'],
          isPinned: false,
          isArchived: false,
          isDeleted: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        return {
          ...prev,
          notes: [newNote, ...prev.notes]
        };
      }
    });
  };

  // Unified Search Results matching highlights
  const getSearchResults = () => {
    if (!searchQuery.trim()) return { notes: [], journals: [], tasks: [] };
    const q = searchQuery.toLowerCase();

    // Notes matches
    const notes = db.notes
      .filter(n => !n.isDeleted && (searchTypeFilter === 'all' || searchTypeFilter === 'notes'))
      .filter(n => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q));

    // Journals matches
    const journals = db.journals
      .filter(j => searchTypeFilter === 'all' || searchTypeFilter === 'journals')
      .filter(j => j.title.toLowerCase().includes(q) || j.body.toLowerCase().includes(q) || j.learnings.toLowerCase().includes(q));

    // Tasks matches
    const tasks = db.tasks
      .filter(t => searchTypeFilter === 'all' || searchTypeFilter === 'tasks')
      .filter(t => t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q));

    return { notes, journals, tasks };
  };

  const searchResults = getSearchResults();

  const handleSearchSelect = (type: 'note' | 'journal' | 'task', id: string, date?: string) => {
    // Add to recents
    if (searchQuery.trim() && !recentSearches.includes(searchQuery.trim())) {
      setRecentSearches(prev => [searchQuery.trim(), ...prev].slice(0, 5));
    }

    setIsSearchOpen(false);
    setSearchQuery('');

    if (type === 'note') {
      setSelectedNoteId(id);
      setActiveTab('notes');
    } else if (type === 'journal' && date) {
      setJournalDate(date);
      setActiveTab('journal');
    } else if (type === 'task') {
      setActiveTab('tasks');
    }
  };

  const fontScales = {
    small: '0.85',
    normal: '1',
    large: '1.15',
    'extra-large': '1.3'
  };

  const globalScale = fontScales[preferences.fontSizeGlobal || 'normal'] || '1';
  const notesScale = fontScales[preferences.fontSizeNotes || 'normal'] || '1';
  const journalScale = fontScales[preferences.fontSizeJournal || 'normal'] || '1';

  const amoledBg = preferences.theme === 'amoled' ? 'bg-[#000000]' : 'bg-[#0D1117]';
  const amoledCard = preferences.theme === 'amoled' ? 'bg-[#0A0A0A] border-[#1F1F1F]' : 'bg-[#161B22] border-[#30363D]';

  return (
    <div 
      className={`min-h-screen ${amoledBg} text-[#C9D1D9] flex flex-col transition-colors duration-300`}
      style={{
        '--app-font-scale-global': globalScale,
        '--app-font-scale-notes': notesScale,
        '--app-font-scale-journal': journalScale,
      } as React.CSSProperties}
    >
      
      {/* Top Header Navigation */}
      <header className={`border-b border-[#30363D] h-14 ${amoledCard} flex items-center justify-between px-4 sticky top-0 z-[800]`}>
        <div className="flex items-center space-x-3.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#FFD60A] to-[#D29922] flex items-center justify-center shadow-lg">
            <span className="text-sm font-bold text-[#0D1117]">🧠</span>
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-slate-100 font-sans">Second Brain</h1>
            <p className="text-[10px] font-mono text-[#FFD60A] mt-0.5">Mind Workspace</p>
          </div>
        </div>

        {/* Sync & Search status */}
        <div className="flex items-center space-x-3">
          <div className="hidden sm:flex items-center space-x-2 text-[10px] font-mono px-2.5 py-1 bg-[#1C2128] border border-[#30363D] rounded-full">
            {isOnline ? (
              <span className="flex items-center space-x-1.5 text-[#3FB950]">
                <Wifi size={11} />
                <span>Offline-Ready (Synced)</span>
              </span>
            ) : (
              <span className="flex items-center space-x-1.5 text-[#D29922]">
                <WifiOff size={11} />
                <span>Offline Work Mode</span>
              </span>
            )}
          </div>

          {/* Search Trigger */}
          <button
            onClick={() => setIsSearchOpen(true)}
            className="p-2 hover:bg-[#30363D]/40 rounded-xl transition-all hover:scale-105 active:scale-95 text-[#8B949E] hover:text-[#FFD60A] cursor-pointer"
            title="Search Brain (Ctrl+K)"
          >
            <Search size={18} />
          </button>
        </div>
      </header>

      {/* Main Workspace Frame */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 pb-24 md:p-6 md:pb-28 overflow-y-auto">
        {activeTab === 'home' && (
          <HomeTab
            db={db}
            setDb={setDb}
            addQuickCapture={addQuickCapture}
            setActiveTab={setActiveTab}
            setSelectedNoteId={setSelectedNoteId}
            setJournalDate={setJournalDate}
            onToast={triggerToast}
          />
        )}
        {activeTab === 'notes' && (
          <div className="notes-font-container flex flex-col flex-1 min-h-0">
            <NotesTab
              db={db}
              setDb={setDb}
              selectedNoteId={selectedNoteId}
              setSelectedNoteId={setSelectedNoteId}
              onToast={triggerToast}
            />
          </div>
        )}
        {activeTab === 'journal' && (
          <div className="journal-font-container flex flex-col flex-1 min-h-0">
            <JournalTab
              db={db}
              setDb={setDb}
              journalDate={journalDate}
              setJournalDate={setJournalDate}
              onToast={triggerToast}
            />
          </div>
        )}
        {activeTab === 'tasks' && (
          <TasksTab
            db={db}
            setDb={setDb}
            onToast={triggerToast}
          />
        )}
        {activeTab === 'more' && (
          <MoreTab
            db={db}
            setDb={setDb}
            preferences={preferences}
            setPreferences={setPreferences}
            setActiveTab={setActiveTab}
            setSelectedNoteId={setSelectedNoteId}
            onToast={triggerToast}
          />
        )}
      </main>

      {/* Bottom Navigation Deck */}
      <nav className={`fixed bottom-0 left-0 right-0 h-16 border-t border-[#30363D] ${amoledCard} flex items-center justify-around px-2 z-[800]`}>
        {[
          { id: 'home', icon: <Home size={18} />, label: 'Home' },
          { id: 'notes', icon: <BookText size={18} />, label: 'Notes' },
          { id: 'journal', icon: <BookOpen size={18} />, label: 'Journal' },
          { id: 'tasks', icon: <CheckSquare size={18} />, label: 'Tasks' },
          { id: 'more', icon: <Layers size={18} />, label: 'More' }
        ].map(tab => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center justify-center w-14 h-12 rounded-xl transition-all cursor-pointer ${
                active 
                  ? 'text-[#FFD60A] font-bold scale-105' 
                  : 'text-[#8B949E] hover:text-slate-100 hover:scale-102'
              }`}
            >
              {tab.icon}
              <span className="text-[9px] mt-1 font-mono">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast Notification HUD */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 bg-[#1C2128] border border-[#30363D] text-slate-200 py-3 px-5 rounded-2xl shadow-2xl flex items-center space-x-3.5 z-[1100] animate-fade-in w-11/12 max-w-xs justify-between">
          <div className="flex items-center space-x-2.5 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[#FFD60A] animate-ping shrink-0" />
            <p className="text-xs font-mono font-bold line-clamp-1 truncate">{toast.msg}</p>
          </div>
          <button onClick={() => setToast(null)} className="text-[#8B949E] hover:text-slate-100">
            <X size={13} />
          </button>
        </div>
      )}

      {/* Universal Search Modal Overlay */}
      {isSearchOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-start justify-center pt-16 p-4 z-[1000] animate-fade-in">
          <div className={`border border-[#30363D] ${amoledCard} rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden`}>
            
            {/* Search Input bar */}
            <div className="p-4 border-b border-[#30363D] flex items-center space-x-3">
              <Search className="text-[#8B949E]" size={18} />
              <input
                type="text"
                placeholder="Search notes, logs, key points, journals..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-transparent border-none text-slate-100 text-sm focus:outline-none focus:ring-0 flex-1 font-mono"
                autoFocus
              />
              <button onClick={() => setIsSearchOpen(false)} className="text-[#8B949E] hover:text-slate-100">
                <X size={16} />
              </button>
            </div>

            {/* Filter buttons */}
            <div className="flex space-x-2 px-4 py-2 border-b border-[#30363D]/60 text-[10px] font-mono text-[#8B949E]">
              {['all', 'notes', 'journals', 'tasks'].map(filter => (
                <button
                  key={filter}
                  onClick={() => setSearchTypeFilter(filter as any)}
                  className={`px-2.5 py-0.5 rounded-md capitalize ${searchTypeFilter === filter ? 'bg-[#30363D] text-[#FFD60A]' : 'hover:text-slate-100'}`}
                >
                  {filter}
                </button>
              ))}
            </div>

            {/* Results pane */}
            <div className="max-h-[350px] overflow-y-auto p-4 space-y-4">
              {!searchQuery.trim() ? (
                <div className="space-y-2">
                  <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block">Recent searches</span>
                  {recentSearches.length === 0 ? (
                    <span className="text-xs text-[#8B949E] italic block">No recent lookups. Type query above...</span>
                  ) : (
                    recentSearches.map((s, idx) => (
                      <button
                        key={idx}
                        onClick={() => setSearchQuery(s)}
                        className="block w-full text-left text-xs font-mono text-[#FFD60A] hover:underline"
                      >
                        • {s}
                      </button>
                    ))
                  )}
                </div>
              ) : (
                <div className="space-y-3.5">
                  {/* Notes Matches */}
                  {searchResults.notes.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[9px] font-mono text-[#8B949E] uppercase tracking-wider block">Knowledge Thoughts ({searchResults.notes.length})</span>
                      {searchResults.notes.slice(0, 3).map(n => (
                        <button
                          key={n.id}
                          onClick={() => handleSearchSelect('note', n.id)}
                          className="w-full text-left bg-[#1C2128] border border-[#30363D] hover:border-[#FFD60A] rounded-xl p-2.5 transition-all block cursor-pointer"
                        >
                          <h5 className="font-bold text-xs text-slate-200 truncate">{n.title}</h5>
                          <p className="text-[10px] text-[#8B949E] mt-0.5 line-clamp-1">{n.body.replace(/<[^>]*>/g, '')}</p>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Journal Matches */}
                  {searchResults.journals.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[9px] font-mono text-[#8B949E] uppercase tracking-wider block">Daily Reflections ({searchResults.journals.length})</span>
                      {searchResults.journals.slice(0, 3).map(j => (
                        <button
                          key={j.id}
                          onClick={() => handleSearchSelect('journal', j.id, j.date)}
                          className="w-full text-left bg-[#1C2128] border border-[#30363D] hover:border-[#FFD60A] rounded-xl p-2.5 transition-all block cursor-pointer"
                        >
                          <h5 className="font-bold text-xs text-slate-200 truncate">{j.title || 'Daily Entry'}</h5>
                          <span className="text-[9px] font-mono text-[#8B949E]">{j.date}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Task Matches */}
                  {searchResults.tasks.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[9px] font-mono text-[#8B949E] uppercase tracking-wider block">Schedules & Tasks ({searchResults.tasks.length})</span>
                      {searchResults.tasks.slice(0, 3).map(t => (
                        <button
                          key={t.id}
                          onClick={() => handleSearchSelect('task', t.id)}
                          className="w-full text-left bg-[#1C2128] border border-[#30363D] hover:border-[#FFD60A] rounded-xl p-2.5 transition-all block cursor-pointer"
                        >
                          <h5 className="font-bold text-xs text-slate-200 truncate">{t.title}</h5>
                          <span className="text-[9px] font-mono text-[#8B949E] capitalize">{t.type} horizon</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.notes.length === 0 && searchResults.journals.length === 0 && searchResults.tasks.length === 0 && (
                    <p className="text-center py-6 text-xs font-mono text-[#8B949E]">No matches found in any memory matrices.</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
