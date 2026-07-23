import React, { useState, useEffect, useRef } from 'react';
import { Category, Note, Tag, Connection, SubNote, MindMap, InlineChart } from '../types';
import { DatabaseState } from '../utils/storage';
import MindMapCanvas from './MindMapCanvas';
import CognitiveChart from './CognitiveChart';
import { 
  FolderPlus, Folder, Edit3, Trash2, Pin, Archive, Tag as TagIcon,
  Plus, Search, Grid, List, ChevronDown, ChevronRight, CheckSquare, 
  Square, Calendar, Copy, Link as LinkIcon, Mic, Palette, Paintbrush, 
  Map, BarChart, Eye, Layout, Settings, Sparkles, Check, X, ArrowLeft,
  Image as ImageIcon, Volume2, MoreVertical, ChevronLeft, Undo, Redo
} from 'lucide-react';

interface NotesTabProps {
  db: DatabaseState;
  setDb: React.Dispatch<React.SetStateAction<DatabaseState>>;
  selectedNoteId: string | null;
  setSelectedNoteId: (id: string | null) => void;
  onToast: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

export default function NotesTab({
  db,
  setDb,
  selectedNoteId,
  setSelectedNoteId,
  onToast
}: NotesTabProps) {
  // Navigation & Search State
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [sortBy, setSortBy] = useState<'modified' | 'created' | 'alpha'>('modified');
  const [filterMode, setFilterMode] = useState<'active' | 'archived' | 'trash'>('active');

  // Category State
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatEmoji, setNewCatEmoji] = useState('📁');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCatParentId, setNewCatParentId] = useState<string>('');

  // Custom Category Reordering & Dropdown Menu States
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [showFolderMenu, setShowFolderMenu] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [deleteConfirmCatId, setDeleteConfirmCatId] = useState<string | null>(null);
  const [deleteConfirmNoteId, setDeleteConfirmNoteId] = useState<string | null>(null);
  const [draggedCatId, setDraggedCatId] = useState<string | null>(null);
  const longPressTimerRef = useRef<any | null>(null);
  const [isRenamingInline, setIsRenamingInline] = useState(false);
  const [inlineRenameText, setInlineRenameText] = useState('');

  // Editor State
  const [editorTitle, setEditorTitle] = useState('');
  const [editorBody, setEditorBody] = useState('');
  const [editorTagsText, setEditorTagsText] = useState('');
  const [editorCategory, setEditorCategory] = useState('uncategorized');
  const [editorSubnotes, setEditorSubnotes] = useState<SubNote[]>([]);
  const [editorSketch, setEditorSketch] = useState<string>('');
  const [editorMindMap, setEditorMindMap] = useState<MindMap>({ nodes: [] });
  const [editorChart, setEditorChart] = useState<InlineChart | undefined>(undefined);
  const [editorImages, setEditorImages] = useState<string[]>([]);
  const [editorVoiceNotes, setEditorVoiceNotes] = useState<{ id: string; audioUrl: string; transcription?: string; createdAt: string }[]>([]);
  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number; text: string } | null>(null);

  // New inline states to replace prompt() dialogs
  const [newMindNodeText, setNewMindNodeText] = useState('');
  const [mindNodeParentId, setMindNodeParentId] = useState<string>('');
  const [newChartLabel, setNewChartLabel] = useState('');
  const [newChartValue, setNewChartValue] = useState('');
  const [newSubNoteTitle, setNewSubNoteTitle] = useState('');

  // Real voice notes recording states
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);

  // Tools Panel Mode
  const [activeEditorTool, setActiveEditorTool] = useState<'text' | 'sketch' | 'mindmap' | 'chart' | 'subnotes' | 'preview'>('text');

  // Sketch Canvas state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [brushColor, setBrushColor] = useState('#58A6FF');
  const [brushSize, setBrushSize] = useState(3);

  // Internal Link Lookup
  const [showLinkLookup, setShowLinkLookup] = useState(false);
  const [linkLookupQuery, setLinkLookupQuery] = useState('');
  const editorBodyRef = useRef<HTMLDivElement | null>(null);

  // Speech to Text state
  const [isRecordingSpeech, setIsRecordingSpeech] = useState(false);
  const [speechLanguage, setSpeechLanguage] = useState<'en-IN' | 'en-US' | 'hi-IN'>('en-IN');
  const speechRecognitionRef = useRef<any>(null);

  useEffect(() => {
    return () => {
      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current.stop();
        } catch (e) {
          console.error(e);
        }
      }
    };
  }, []);

  // Undo/Redo (Back/Restore) states and references
  const historyRef = useRef<string[]>([]);
  const historyIndexRef = useRef<number>(-1);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const lastPushTimeRef = useRef<number>(0);
  const typingTimeoutRef = useRef<any>(null);

  const pushHistory = (newHtml: string) => {
    const currentHistory = historyRef.current;
    const currentIndex = historyIndexRef.current;

    // Discard any redos
    const updatedHistory = currentHistory.slice(0, currentIndex + 1);

    // Avoid duplicate pushing of the exact same body
    if (updatedHistory.length > 0 && updatedHistory[updatedHistory.length - 1] === newHtml) return;

    updatedHistory.push(newHtml);
    historyRef.current = updatedHistory;
    historyIndexRef.current = updatedHistory.length - 1;

    setCanUndo(updatedHistory.length > 1);
    setCanRedo(false);
  };

  const handleUndo = () => {
    const currentIndex = historyIndexRef.current;
    if (currentIndex > 0) {
      const newIndex = currentIndex - 1;
      historyIndexRef.current = newIndex;
      const previousHtml = historyRef.current[newIndex];

      setEditorBody(previousHtml);
      if (editorBodyRef.current) {
        editorBodyRef.current.innerHTML = previousHtml;
      }

      setCanUndo(newIndex > 0);
      setCanRedo(true);
      onToast('Undone typing step.', 'info');
    }
  };

  const handleRedo = () => {
    const currentIndex = historyIndexRef.current;
    const historyLen = historyRef.current.length;
    if (currentIndex < historyLen - 1) {
      const newIndex = currentIndex + 1;
      historyIndexRef.current = newIndex;
      const nextHtml = historyRef.current[newIndex];

      setEditorBody(nextHtml);
      if (editorBodyRef.current) {
        editorBodyRef.current.innerHTML = nextHtml;
      }

      setCanUndo(true);
      setCanRedo(newIndex < historyLen - 1);
      onToast('Restored next typed state.', 'info');
    }
  };

  const handleEditorInputWithHistory = (html: string) => {
    // Clear any existing timer
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    const now = Date.now();
    // Check if ends with space, break or punctuation for semantic word boundary check
    const cleanText = html.replace(/<[^>]*>/g, '');
    const endsWithBoundary = /\s+$/.test(cleanText) || /[.,!?;:]$/.test(cleanText);

    if (now - lastPushTimeRef.current > 1500 || endsWithBoundary) {
      pushHistory(html);
      lastPushTimeRef.current = now;
    } else {
      typingTimeoutRef.current = setTimeout(() => {
        pushHistory(html);
        lastPushTimeRef.current = Date.now();
      }, 800);
    }
  };

  // Auto-save states & refs
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const hasUnsavedChangesRef = useRef(false);
  const isInitialLoadRef = useRef(true);

  // Helper to handle note switching securely without losing changes
  const handleNoteSelection = (noteId: string | null) => {
    if (selectedNoteId && hasUnsavedChangesRef.current) {
      saveNote(true);
    }
    setSelectedNoteId(noteId);
  };

  // Load Note into Editor
  useEffect(() => {
    isInitialLoadRef.current = true;
    hasUnsavedChangesRef.current = false;
    setSaveStatus('saved');
    setDeleteConfirmNoteId(null);

    if (selectedNoteId) {
      const note = db.notes.find(n => n.id === selectedNoteId);
      if (note) {
        setEditorTitle(note.title);
        setEditorBody(note.body);
        if (editorBodyRef.current) {
          editorBodyRef.current.innerHTML = note.body;
        }
        setEditorTagsText(note.tags.join(', '));
        setEditorCategory(note.categoryId);
        setEditorSubnotes(note.subNotes || []);
        setEditorSketch(note.sketchData || '');
        setEditorMindMap(note.mindMap || { nodes: [] });
        setEditorChart(note.inlineChart);
        setEditorImages(note.images || []);
        setEditorVoiceNotes(note.voiceNotes || []);
        setActiveEditorTool('text');

        // Setup undo/redo history
        historyRef.current = [note.body];
        historyIndexRef.current = 0;
        setCanUndo(false);
        setCanRedo(false);
      }
    } else {
      clearEditor();
      if (editorBodyRef.current) {
        editorBodyRef.current.innerHTML = '';
      }
      historyRef.current = [''];
      historyIndexRef.current = 0;
      setCanUndo(false);
      setCanRedo(false);
    }

    // After states are updated, allow auto-save to observe subsequent user changes
    const timer = setTimeout(() => {
      isInitialLoadRef.current = false;
    }, 100);
    return () => clearTimeout(timer);
  }, [selectedNoteId]);

  // Trigger auto-save whenever any content changes (with 800ms debounce for typing smoothness)
  useEffect(() => {
    if (!selectedNoteId || isInitialLoadRef.current || activeEditorTool === 'preview') return;

    // Mark as having unsaved changes and set status to saving
    hasUnsavedChangesRef.current = true;
    setSaveStatus('saving');

    const delayDebounceFn = setTimeout(() => {
      saveNote(true); // silent auto-save
      hasUnsavedChangesRef.current = false;
      setSaveStatus('saved');
    }, 800);

    return () => clearTimeout(delayDebounceFn);
  }, [
    selectedNoteId,
    editorTitle,
    editorBody,
    editorTagsText,
    editorCategory,
    editorSubnotes,
    editorSketch,
    editorMindMap,
    editorChart,
    editorImages,
    editorVoiceNotes
  ]);

  // Clean-up hook to save notes when tab or component unmounts
  useEffect(() => {
    return () => {
      if (selectedNoteId && hasUnsavedChangesRef.current) {
        saveNote(true);
      }
    };
  }, [selectedNoteId, editorTitle, editorBody, editorTagsText, editorCategory, editorSubnotes, editorSketch, editorMindMap, editorChart, editorImages, editorVoiceNotes]);

  const clearEditor = () => {
    setEditorTitle('');
    setEditorBody('');
    setEditorTagsText('');
    setEditorCategory('uncategorized');
    setEditorSubnotes([]);
    setEditorSketch('');
    setEditorMindMap({ nodes: [] });
    setEditorChart(undefined);
    setEditorImages([]);
    setEditorVoiceNotes([]);
  };

  const createNewNote = (templateStructure?: any) => {
    if (selectedNoteId && hasUnsavedChangesRef.current) {
      saveNote(true);
    }

    const newNoteId = 'note-' + Date.now();
    const newNote: Note = {
      id: newNoteId,
      categoryId: selectedCategoryId !== 'all' ? selectedCategoryId : 'uncategorized',
      title: templateStructure?.title || 'Untitled Thought',
      body: templateStructure?.body || '<p>Start typing your thoughts here...</p>',
      tags: templateStructure?.tags || [],
      isPinned: false,
      isArchived: false,
      isDeleted: false,
      subNotes: templateStructure?.subNotes || [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    setDb(prev => ({
      ...prev,
      notes: [newNote, ...prev.notes]
    }));
    setSelectedNoteId(newNoteId);
    onToast('New thought canvas initialized!', 'success');
  };

  const deleteNote = (noteId: string) => {
    setDb(prev => {
      const isTrash = prev.notes.find(n => n.id === noteId)?.isDeleted;
      if (isTrash) {
        // Hard delete
        return {
          ...prev,
          notes: prev.notes.filter(n => n.id !== noteId),
          connections: prev.connections.filter(c => c.sourceNoteId !== noteId && c.targetNoteId !== noteId)
        };
      } else {
        // Move to trash
        return {
          ...prev,
          notes: prev.notes.map(n => n.id === noteId ? { ...n, isDeleted: true, deletedAt: new Date().toISOString() } : n)
        };
      }
    });
    if (selectedNoteId === noteId) {
      setSelectedNoteId(null);
    }
    onToast('Thought moved to trash.', 'warning');
  };

  const archiveNote = (noteId: string) => {
    setDb(prev => ({
      ...prev,
      notes: prev.notes.map(n => n.id === noteId ? { ...n, isArchived: !n.isArchived } : n)
    }));
    onToast('Note archive status toggled.', 'success');
  };

  const pinNote = (noteId: string) => {
    setDb(prev => ({
      ...prev,
      notes: prev.notes.map(n => n.id === noteId ? { ...n, isPinned: !n.isPinned } : n)
    }));
  };

  const saveNote = (silent = false) => {
    if (!selectedNoteId) return;

    // Parse tag names
    const parsedTags = editorTagsText
      .split(',')
      .map(t => t.trim().toLowerCase())
      .filter(t => t.length > 0);

    // Save and check internal link double bracket syntax [[Note Title]] to auto-generate connections
    const connectionList: Connection[] = [];
    const linkRegex = /\[\[(.*?)\]\]/g;
    let match;
    const bodyContent = editorBodyRef.current ? editorBodyRef.current.innerHTML : editorBody;

    while ((match = linkRegex.exec(bodyContent)) !== null) {
      const targetTitle = match[1].trim();
      const targetNote = db.notes.find(n => n.title.toLowerCase() === targetTitle.toLowerCase() && !n.isDeleted);
      if (targetNote && targetNote.id !== selectedNoteId) {
        // Check if connection already exists
        const exists = db.connections.some(
          c => (c.sourceNoteId === selectedNoteId && c.targetNoteId === targetNote.id) ||
               (c.sourceNoteId === targetNote.id && c.targetNoteId === selectedNoteId)
        );
        if (!exists) {
          connectionList.push({
            id: `c-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
            sourceNoteId: selectedNoteId,
            targetNoteId: targetNote.id,
            createdAt: new Date().toISOString()
          });
        }
      }
    }

    setDb(prev => {
      // Create new tags if they do not exist
      const existingTagNames = prev.tags.map(t => t.name);
      const newTagsToCreate: Tag[] = [];
      parsedTags.forEach(name => {
        if (!existingTagNames.includes(name)) {
          const colors = ['#58A6FF', '#3FB950', '#D29922', '#F85149', '#BC8CFF'];
          const randomColor = colors[Math.floor(Math.random() * colors.length)];
          newTagsToCreate.push({ name, color: randomColor });
        }
      });

      return {
        ...prev,
        notes: prev.notes.map(n => n.id === selectedNoteId ? {
          ...n,
          title: editorTitle,
          body: bodyContent,
          categoryId: editorCategory,
          tags: parsedTags,
          subNotes: editorSubnotes,
          sketchData: editorSketch,
          mindMap: editorMindMap,
          inlineChart: editorChart,
          images: editorImages,
          voiceNotes: editorVoiceNotes,
          updatedAt: new Date().toISOString()
        } : n),
        tags: [...prev.tags, ...newTagsToCreate],
        connections: [...prev.connections, ...connectionList]
      };
    });

    if (!silent) {
      onToast('Cognitive changes integrated perfectly!', 'success');
    }
  };

  // Add Category Handler (supports both Create and Update)
  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;

    if (editingCategory) {
      setDb(prev => ({
        ...prev,
        categories: prev.categories.map(cat => 
          cat.id === editingCategory.id
            ? {
                ...cat,
                name: newCatName.trim(),
                emoji: newCatEmoji,
                description: newCatDesc.trim(),
                parentId: newCatParentId || undefined
              }
            : cat
        )
      }));
      onToast('Shelf updated successfully!', 'success');
    } else {
      const newCat: Category = {
        id: 'cat-' + Date.now(),
        name: newCatName.trim(),
        emoji: newCatEmoji,
        description: newCatDesc.trim(),
        parentId: newCatParentId || undefined,
        sortOrder: db.categories.length,
        createdAt: new Date().toISOString()
      };

      setDb(prev => ({
        ...prev,
        categories: [...prev.categories, newCat]
      }));
      onToast('Category created successfully.', 'success');
    }

    setNewCatName('');
    setNewCatDesc('');
    setNewCatEmoji('📁');
    setNewCatParentId('');
    setEditingCategory(null);
    setIsCategoryModalOpen(false);
  };

  // Trigger editing of an existing category
  const handleEditCategory = (cat: Category) => {
    setEditingCategory(cat);
    setNewCatName(cat.name);
    setNewCatEmoji(cat.emoji);
    setNewCatDesc(cat.description || '');
    setNewCatParentId(cat.parentId || '');
    setIsCategoryModalOpen(true);
  };

  // Safe Deletion Handler for Categories
  const handleDeleteCategory = (catId: string) => {
    if (catId === 'uncategorized') {
      onToast('Cannot delete default category.', 'warning');
      return;
    }

    setDb(prev => ({
      ...prev,
      categories: prev.categories.filter(c => c.id !== catId),
      notes: prev.notes.map(n => n.categoryId === catId ? { ...n, categoryId: 'uncategorized' } : n)
    }));

    if (selectedCategoryId === catId) {
      setSelectedCategoryId('all');
    }
    setDeleteConfirmCatId(null);
    onToast('Category deleted. Inside thoughts migrated to Uncategorized.', 'success');
  };

  // Reorder moving left or right
  const moveCategory = (catId: string, direction: 'left' | 'right') => {
    const cats = [...db.categories].sort((a, b) => {
      const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : 999;
      const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : 999;
      return orderA - orderB;
    });

    const index = cats.findIndex(c => c.id === catId);
    if (index === -1) return;

    const targetIndex = direction === 'left' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= cats.length) return;

    // Swap positions
    const updatedCats = [...cats];
    const temp = updatedCats[index];
    updatedCats[index] = updatedCats[targetIndex];
    updatedCats[targetIndex] = temp;

    // Save with explicit sortOrders
    const savedCats = updatedCats.map((cat, idx) => ({
      ...cat,
      sortOrder: idx
    }));

    setDb(prev => ({
      ...prev,
      categories: savedCats
    }));
  };

  // Desktop Drag & Drop logic
  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggedCatId(id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedCatId || draggedCatId === targetId) return;

    const cats = [...db.categories].sort((a, b) => {
      const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : 999;
      const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : 999;
      return orderA - orderB;
    });

    const dragIndex = cats.findIndex(c => c.id === draggedCatId);
    const dropIndex = cats.findIndex(c => c.id === targetId);

    if (dragIndex === -1 || dropIndex === -1) return;

    const updatedCats = [...cats];
    const [removed] = updatedCats.splice(dragIndex, 1);
    updatedCats.splice(dropIndex, 0, removed);

    const savedCats = updatedCats.map((cat, idx) => ({
      ...cat,
      sortOrder: idx
    }));

    setDb(prev => ({
      ...prev,
      categories: savedCats
    }));
    setDraggedCatId(null);
    onToast('Category order rearranged!', 'success');
  };

  // Long press event handlers to activate reorder mode
  const startLongPress = (catId: string) => {
    longPressTimerRef.current = setTimeout(() => {
      setIsReorderMode(true);
      onToast('Arrange Mode Activated! Move shelves using chevrons or drag them.', 'info');
    }, 600); // 600ms hold trigger
  };

  const endLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
    }
  };

  // Tag Toggling Filter
  const toggleTagFilter = (tagName: string) => {
    setSelectedTags(prev => 
      prev.includes(tagName) ? prev.filter(t => t !== tagName) : [...prev, tagName]
    );
  };

  // Note filter and search logic
  const filteredNotes = db.notes
    .filter(note => {
      // Filter by archive / active / trash status
      if (filterMode === 'trash') return note.isDeleted;
      if (filterMode === 'archived') return note.isArchived && !note.isDeleted;
      return !note.isArchived && !note.isDeleted;
    })
    .filter(note => {
      // Category filter
      if (selectedCategoryId === 'all') return true;
      // Also match child subcategories
      const cat = db.categories.find(c => c.id === selectedCategoryId);
      const isSub = note.categoryId === selectedCategoryId;
      const childCats = db.categories.filter(c => c.parentId === selectedCategoryId).map(c => c.id);
      return isSub || childCats.includes(note.categoryId);
    })
    .filter(note => {
      // Tags multi-select filter
      if (selectedTags.length === 0) return true;
      return selectedTags.every(t => note.tags.includes(t));
    })
    .filter(note => {
      // Search term
      const term = searchTerm.toLowerCase();
      return (
        note.title.toLowerCase().includes(term) ||
        note.body.toLowerCase().includes(term) ||
        note.tags.some(t => t.toLowerCase().includes(term))
      );
    })
    .sort((a, b) => {
      // Sort logic
      if (sortBy === 'alpha') return a.title.localeCompare(b.title);
      if (sortBy === 'created') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

  // Calculate stats
  const wordCount = editorBody.replace(/<[^>]*>/g, '').trim().split(/\s+/).filter(Boolean).length;
  const readingTime = Math.max(1, Math.ceil(wordCount / 200));

  // Canvas drawing handlers
  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.strokeStyle = brushColor;
    ctx.lineWidth = brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const rect = canvas.getBoundingClientRect();
    let clientX, clientY;

    if ('touches' in e) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }

    ctx.beginPath();
    ctx.moveTo(clientX - rect.left, clientY - rect.top);
    setIsDrawing(true);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    let clientX, clientY;

    if ('touches' in e) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }

    ctx.lineTo(clientX - rect.left, clientY - rect.top);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
    saveCanvasData();
  };

  const saveCanvasData = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const dataUrl = canvas.toDataURL();
      setEditorSketch(dataUrl);
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        setEditorSketch('');
      }
    }
  };

  // Trigger loading canvas image on load
  useEffect(() => {
    if (activeEditorTool === 'sketch' && canvasRef.current && editorSketch) {
      const img = new Image();
      img.src = editorSketch;
      img.onload = () => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        ctx?.drawImage(img, 0, 0);
      };
    }
  }, [activeEditorTool, editorSketch]);

  // Speech Recognition (Web Speech API)
  const toggleSpeechRecording = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      // Simulate Speech to Text if browser unsupported
      onToast('Speech Recognition not supported natively in this browser. Simulating stream...', 'warning');
      setIsRecordingSpeech(true);
      setTimeout(() => {
        let simulatedText = ' [Hinglish: Goal set karo and automatic daily update milestones follow up karo.]';
        if (speechLanguage === 'en-US') {
          simulatedText = ' [English: Set up goals and automatically follow up on daily update milestones.]';
        } else if (speechLanguage === 'hi-IN') {
          simulatedText = ' [Hindi: अपने लक्ष्य निर्धारित करें और दैनिक प्रगति की निगरानी करें।]';
        }

        if (editorBodyRef.current) {
          const currentHTML = editorBodyRef.current.innerHTML.trim();
          const separator = currentHTML && !currentHTML.endsWith('<br>') && !currentHTML.endsWith('&nbsp;') ? ' ' : '';
          editorBodyRef.current.innerHTML = currentHTML + separator + simulatedText;
          setEditorBody(editorBodyRef.current.innerHTML);
        } else {
          setEditorBody(prev => {
            const separator = prev.trim() ? ' ' : '';
            return prev.trim() + separator + simulatedText;
          });
        }
        setIsRecordingSpeech(false);
        onToast('Appended simulated voice log.', 'success');
      }, 2000);
      return;
    }

    if (isRecordingSpeech) {
      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current.stop();
        } catch (e) {
          console.error(e);
        }
      }
      setIsRecordingSpeech(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.lang = speechLanguage;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setIsRecordingSpeech(true);
    };

    recognition.onerror = (event: any) => {
      console.error('Speech recognition error:', event);
      if (event.error === 'no-speech' || event.error === 'aborted') {
        // Silently handle benign events where no speech was detected or the recognition was stopped/aborted
        setIsRecordingSpeech(false);
        return;
      }
      if (event.error === 'not-allowed') {
        onToast('Microphone access denied. Please allow microphone permissions in your browser.', 'warning');
      } else if (event.error === 'network') {
        onToast('Network connection issue. Dictation stopped.', 'warning');
      } else {
        onToast(`Speech error: ${event.error}`, 'warning');
      }
      setIsRecordingSpeech(false);
    };

    recognition.onend = () => {
      setIsRecordingSpeech(false);
      speechRecognitionRef.current = null;
    };

    recognition.onresult = (event: any) => {
      let finalTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript + ' ';
        }
      }
      
      if (finalTranscript.trim()) {
        const textToAppend = finalTranscript.trim();
        if (editorBodyRef.current) {
          const currentHTML = editorBodyRef.current.innerHTML.trim();
          const separator = currentHTML && !currentHTML.endsWith('<br>') && !currentHTML.endsWith('&nbsp;') ? ' ' : '';
          editorBodyRef.current.innerHTML = currentHTML + separator + textToAppend;
          setEditorBody(editorBodyRef.current.innerHTML);
        } else {
          setEditorBody(prev => {
            const separator = prev.trim() ? ' ' : '';
            return prev.trim() + separator + textToAppend;
          });
        }
        onToast('Dictation merged live!', 'success');
      }
    };

    speechRecognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (err) {
      console.error(err);
      setIsRecordingSpeech(false);
    }
  };

  // Voice Recording Memo (with real microphone chunks and audio element playback)
  const startAudioRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        const audioBlob = new Blob(chunks, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64Audio = reader.result as string;
          const simulatedTranscripts = [
            "Analytical insight: Cognitive workflow structures optimized for rapid recall.",
            "Reflecting on strategic priorities and architectural decisions for today.",
            "Idea: Simplify the dashboard layers, keeping details contextual and highly actionable."
          ];
          const randomTranscript = simulatedTranscripts[Math.floor(Math.random() * simulatedTranscripts.length)];

          const newVoiceNote = {
            id: 'voice-' + Date.now(),
            audioUrl: base64Audio,
            transcription: randomTranscript,
            createdAt: new Date().toISOString()
          };

          setEditorVoiceNotes(prev => [...prev, newVoiceNote]);
          onToast('Voice recording completed & saved!', 'success');
        };
        reader.readAsDataURL(audioBlob);
      };

      recorder.start();
      setMediaRecorder(recorder);
      setIsRecordingAudio(true);
      onToast('Recording real-time audio memo...', 'info');
    } catch (err) {
      onToast('Microphone access denied or unsupported.', 'warning');
    }
  };

  const stopAudioRecording = () => {
    if (mediaRecorder && isRecordingAudio) {
      mediaRecorder.stop();
      setIsRecordingAudio(false);
      mediaRecorder.stream.getTracks().forEach(track => track.stop());
    }
  };

  // Image Upload Handler
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => {
      const base64 = reader.result as string;
      setEditorImages(prev => [...prev, base64]);
      onToast('Image attached successfully!', 'success');
    };
    reader.readAsDataURL(file);
  };

  const removeAttachedImage = (indexToRemove: number) => {
    setEditorImages(prev => prev.filter((_, idx) => idx !== indexToRemove));
    onToast('Image attachment removed.', 'info');
  };

  const savedRangeRef = useRef<Range | null>(null);
  const [showFontSelector, setShowFontSelector] = useState(false);

  // Selected Text Formatting helper
  const handleSelectionChange = () => {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      const text = selection.toString();
      if (text.length > 0) {
        // Just verify selection is within our editor body
        const editor = editorBodyRef.current;
        if (editor && editor.contains(range.commonAncestorContainer)) {
          setSelectionRange({ start: 0, end: text.length, text });
          savedRangeRef.current = range.cloneRange();
          return;
        }
      }
    }
    // Only clear if the selection actually collapses and we are not touching styling buttons
    const activeEl = document.activeElement;
    if (activeEl && (activeEl.closest('#editor-touch-deck') || activeEl.closest('#selection-style-deck-top') || activeEl.closest('#font-family-dropdown-panel'))) {
      return;
    }
    setSelectionRange(null);
  };

  const applySelectedTextStyle = (styleType: 'color' | 'highlight' | 'font', value: string) => {
    const selection = window.getSelection();
    const editor = editorBodyRef.current;
    if (!editor) return;

    let range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    
    // Restore selection from ref if current selection is collapsed or invalid
    if ((!range || range.collapsed || !editor.contains(range.commonAncestorContainer)) && savedRangeRef.current) {
      range = savedRangeRef.current;
      selection?.removeAllRanges();
      selection?.addRange(range);
    }

    if (!selection || !range || range.collapsed || !editor.contains(range.commonAncestorContainer)) {
      onToast('Please select some text in the editor first.', 'info');
      return;
    }

    const text = selection.toString();
    let wrapper: HTMLElement;
    if (styleType === 'highlight') {
      wrapper = document.createElement('mark');
      wrapper.style.backgroundColor = value;
      wrapper.style.color = '#0D1117';
      wrapper.style.padding = '2px 4px';
      wrapper.style.borderRadius = '4px';
    } else {
      wrapper = document.createElement('span');
      if (styleType === 'color') {
        wrapper.style.color = value;
      } else if (styleType === 'font') {
        wrapper.style.fontFamily = value;
      }
    }

    try {
      wrapper.appendChild(range.extractContents());
      range.insertNode(wrapper);
      
      // Create a zero-width space text node to serve as a cursor pocket outside the styled wrapper
      const zeroWidthNode = document.createTextNode('\u200b');
      if (wrapper.nextSibling) {
        wrapper.parentNode?.insertBefore(zeroWidthNode, wrapper.nextSibling);
      } else {
        wrapper.parentNode?.appendChild(zeroWidthNode);
      }

      // Force cursor placement right into this plain-text zero-width node
      const newRange = document.createRange();
      newRange.setStart(zeroWidthNode, 1);
      newRange.setEnd(zeroWidthNode, 1);
      selection.removeAllRanges();
      selection.addRange(newRange);

      const newHtml = editor.innerHTML;
      setEditorBody(newHtml);
      pushHistory(newHtml);
      setSelectionRange(null);
      savedRangeRef.current = null;
      onToast('Applied style successfully!', 'success');
    } catch (e) {
      console.error('Error applying text style:', e);
      onToast('Failed to apply text style.', 'warning');
    }
  };

  const clearSelectedTextStyle = () => {
    const selection = window.getSelection();
    const editor = editorBodyRef.current;
    if (!editor) return;

    let range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    if ((!range || range.collapsed || !editor.contains(range.commonAncestorContainer)) && savedRangeRef.current) {
      range = savedRangeRef.current;
      selection?.removeAllRanges();
      selection?.addRange(range);
    }

    if (!selection || !range || range.collapsed || !editor.contains(range.commonAncestorContainer)) {
      onToast('Please select some text in the editor first.', 'info');
      return;
    }

    try {
      const text = selection.toString();
      const textNode = document.createTextNode(text);
      range.deleteContents();
      range.insertNode(textNode);

      // Place cursor right after the text node
      const newRange = document.createRange();
      newRange.setStartAfter(textNode);
      newRange.setEndAfter(textNode);
      selection.removeAllRanges();
      selection.addRange(newRange);

      const newHtml = editor.innerHTML;
      setEditorBody(newHtml);
      pushHistory(newHtml);
      setSelectionRange(null);
      savedRangeRef.current = null;
      onToast('Cleared styles from selection!', 'success');
    } catch (e) {
      console.error('Error clearing text style:', e);
      onToast('Failed to clear style.', 'warning');
    }
  };

  // Automated custom bracket, quotes, and bullet helpers
  const insertAndFocusBetween = (leftChar: string, rightChar: string) => {
    const editor = editorBodyRef.current;
    if (!editor) return;
    editor.focus();

    const selection = window.getSelection();
    if (!selection) return;

    let range: Range;
    if (selection.rangeCount > 0) {
      range = selection.getRangeAt(0);
    } else {
      range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
    }

    range.deleteContents();

    const leftNode = document.createTextNode(leftChar);
    const cursorNode = document.createTextNode('');
    const rightNode = document.createTextNode(rightChar);

    range.insertNode(rightNode);
    range.insertNode(cursorNode);
    range.insertNode(leftNode);

    const newRange = document.createRange();
    newRange.setStartAfter(leftNode);
    newRange.setEndAfter(leftNode);
    newRange.collapse(true);

    selection.removeAllRanges();
    selection.addRange(newRange);

    const newHtml = editor.innerHTML;
    setEditorBody(newHtml);
    pushHistory(newHtml);
  };

  // Automated keydown listener for bullet lists continuation
  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Undo keyboard shortcut: Ctrl+Z or Cmd+Z
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
      e.preventDefault();
      handleUndo();
      return;
    }
    // Redo keyboard shortcut: Ctrl+Y or Cmd+Y or Ctrl+Shift+Z or Cmd+Shift+Z
    if (((e.ctrlKey || e.metaKey) && e.key === 'y') || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')) {
      e.preventDefault();
      handleRedo();
      return;
    }

    if (e.key === 'Enter') {
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        const container = range.startContainer;
        
        const textContent = container.textContent || '';
        const offset = range.startOffset;
        const textBeforeCursor = textContent.substring(0, offset);

        const trimmed = textBeforeCursor.trimStart();
        let bulletPrefix = '';
        if (trimmed.startsWith('• ')) {
          bulletPrefix = '• ';
        } else if (trimmed.startsWith('. ')) {
          bulletPrefix = '. ';
        } else if (trimmed.startsWith('* ')) {
          bulletPrefix = '• ';
        } else if (trimmed.startsWith('- ')) {
          bulletPrefix = '- ';
        }

        if (bulletPrefix) {
          // If the bullet point line is empty, stop bullet list
          if (trimmed === bulletPrefix) {
            e.preventDefault();
            const nodeVal = container.nodeValue || '';
            const beforeStart = nodeVal.substring(0, offset - bulletPrefix.length);
            const afterCursor = nodeVal.substring(offset);
            container.nodeValue = beforeStart + afterCursor;
            
            const newRange = document.createRange();
            newRange.setStart(container, offset - bulletPrefix.length);
            newRange.setEnd(container, offset - bulletPrefix.length);
            selection.removeAllRanges();
            selection.addRange(newRange);
            return;
          }

          e.preventDefault();
          
          const br = document.createElement('br');
          const bulletText = document.createTextNode(bulletPrefix);
          
          range.deleteContents();
          range.insertNode(bulletText);
          range.insertNode(br);
          
          const newRange = document.createRange();
          newRange.setStartAfter(bulletText);
          newRange.setEndAfter(bulletText);
          selection.removeAllRanges();
          selection.addRange(newRange);

          const editor = editorBodyRef.current;
          if (editor) {
            const inner = editor.innerHTML;
            setEditorBody(inner);
            pushHistory(inner);
          }
        }
      }
    }
  };

  // Body typing check for double bracket `[[`
  const handleEditorInput = (e: React.FormEvent<HTMLDivElement>) => {
    const html = e.currentTarget.innerHTML;
    setEditorBody(html);
    handleEditorInputWithHistory(html);

    // Smart Caret Auto-Scroll Helper to guarantee butter-smooth typing scrolling
    setTimeout(() => {
      try {
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
          const range = selection.getRangeAt(0);
          const rect = range.getBoundingClientRect();
          if (rect && rect.top > 0) {
            const wrapper = editorBodyRef.current?.parentElement;
            if (wrapper) {
              const wrapperRect = wrapper.getBoundingClientRect();
              if (rect.bottom > wrapperRect.bottom - 40) {
                wrapper.scrollTop += (rect.bottom - wrapperRect.bottom + 60);
              } else if (rect.top < wrapperRect.top + 20) {
                wrapper.scrollTop -= (wrapperRect.top - rect.top + 40);
              }
            }
          }
        }
      } catch (err) {
        console.warn('Caret auto-scroll error:', err);
      }
    }, 10);

    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      const textNode = range.startContainer;
      if (textNode && textNode.nodeType === Node.TEXT_NODE) {
        const text = textNode.textContent || '';
        const offset = range.startOffset;
        const textBeforeCursor = text.substring(0, offset);
        const lastOpenIndex = textBeforeCursor.lastIndexOf('[[');
        if (lastOpenIndex !== -1 && lastOpenIndex >= textBeforeCursor.lastIndexOf(']]')) {
          const query = textBeforeCursor.substring(lastOpenIndex + 2);
          setLinkLookupQuery(query);
          setShowLinkLookup(true);
          return;
        }
      }
    }
    setShowLinkLookup(false);
  };

  // Select reference from [[ lookup
  const insertInternalLink = (noteTitle: string) => {
    if (!editorBodyRef.current) return;
    const editor = editorBodyRef.current;
    
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      const textNode = range.startContainer;
      
      if (textNode && textNode.nodeType === Node.TEXT_NODE) {
        const text = textNode.textContent || '';
        const offset = range.startOffset;
        const textBeforeCursor = text.substring(0, offset);
        const lastOpenIndex = textBeforeCursor.lastIndexOf('[[');
        
        if (lastOpenIndex !== -1) {
          // Replace [[query with [[noteTitle]]
          const nodeVal = textNode.nodeValue || '';
          const beforeLink = nodeVal.substring(0, lastOpenIndex);
          const afterCursor = nodeVal.substring(offset);
          textNode.nodeValue = beforeLink + `[[${noteTitle}]]` + afterCursor;
          
          // Place caret after the closing double brackets
          const newOffset = lastOpenIndex + noteTitle.length + 4;
          try {
            range.setStart(textNode, newOffset);
            range.setEnd(textNode, newOffset);
            selection.removeAllRanges();
            selection.addRange(range);
          } catch (err) {
            console.warn('Could not reset caret offset precisely', err);
          }
          
          const inner = editor.innerHTML;
          setEditorBody(inner);
          pushHistory(inner);
          setShowLinkLookup(false);
          onToast(`Linked to reference: "${noteTitle}"`, 'info');
          return;
        }
      }
    }
    
    // Fallback: Append link
    editor.innerHTML += `[[${noteTitle}]]`;
    const innerFallback = editor.innerHTML;
    setEditorBody(innerFallback);
    pushHistory(innerFallback);
    setShowLinkLookup(false);
    onToast(`Linked to reference: "${noteTitle}"`, 'info');
  };

  const insertCheckboxElement = () => {
    const editor = editorBodyRef.current;
    if (!editor) return;
    editor.focus();

    const selection = window.getSelection();
    if (!selection) return;

    let range: Range;
    if (selection.rangeCount > 0) {
      range = selection.getRangeAt(0);
    } else {
      range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
    }

    range.deleteContents();

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'w-4 h-4 mr-2 accent-[#FFD60A] cursor-pointer align-middle';

    const spaceNode = document.createTextNode('\u00A0');
    const textNode = document.createTextNode('New Task');

    range.insertNode(textNode);
    range.insertNode(spaceNode);
    range.insertNode(checkbox);

    const newRange = document.createRange();
    newRange.setStart(textNode, 0);
    newRange.setEnd(textNode, textNode.length);
    selection.removeAllRanges();
    selection.addRange(newRange);

    const newHtml = editor.innerHTML;
    setEditorBody(newHtml);
    pushHistory(newHtml);
    onToast('Inserted checklist task!', 'success');
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target && target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'checkbox') {
      const checkbox = target as HTMLInputElement;
      if (checkbox.checked) {
        checkbox.setAttribute('checked', 'checked');
      } else {
        checkbox.removeAttribute('checked');
      }
      
      const newHtml = e.currentTarget.innerHTML;
      setEditorBody(newHtml);
      pushHistory(newHtml);
    }
  };

  const applyFormatCommand = (tag: string, placeholderText: string) => {
    const selection = window.getSelection();
    const editor = editorBodyRef.current;
    if (!editor) return;

    let range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    if ((!range || range.collapsed || !editor.contains(range.commonAncestorContainer)) && savedRangeRef.current) {
      range = savedRangeRef.current;
      selection?.removeAllRanges();
      selection?.addRange(range);
    }

    if (selection && range && !range.collapsed) {
      if (editor.contains(range.commonAncestorContainer)) {
        const wrapper = document.createElement(tag);
        try {
          wrapper.appendChild(range.extractContents());
          range.insertNode(wrapper);

          // Create a zero-width space text node to serve as a cursor pocket outside the styled wrapper
          const zeroWidthNode = document.createTextNode('\u200b');
          if (wrapper.nextSibling) {
            wrapper.parentNode?.insertBefore(zeroWidthNode, wrapper.nextSibling);
          } else {
            wrapper.parentNode?.appendChild(zeroWidthNode);
          }

          // Force cursor placement right into this plain-text zero-width node
          const newRange = document.createRange();
          newRange.setStart(zeroWidthNode, 1);
          newRange.setEnd(zeroWidthNode, 1);
          selection.removeAllRanges();
          selection.addRange(newRange);

          setEditorBody(editor.innerHTML);
          savedRangeRef.current = null;
          setSelectionRange(null);
          return;
        } catch (e) {
          console.error(e);
        }
      }
    }

    // Insert tag with placeholder at cursor or append
    const htmlToInsert = `<${tag}>${placeholderText}</${tag}>`;
    if (selection && range) {
      if (editor.contains(range.commonAncestorContainer)) {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = htmlToInsert;
        const frag = document.createDocumentFragment();
        let node;
        while ((node = tempDiv.firstChild)) {
          frag.appendChild(node);
        }
        range.insertNode(frag);
        setEditorBody(editor.innerHTML);
        return;
      }
    }
    
    editor.innerHTML += htmlToInsert;
    setEditorBody(editor.innerHTML);
  };

  const insertDivider = () => {
    const editor = editorBodyRef.current;
    if (!editor) return;
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      if (editor.contains(range.commonAncestorContainer)) {
        const hr = document.createElement('hr');
        range.insertNode(hr);
        range.setStartAfter(hr);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        setEditorBody(editor.innerHTML);
        return;
      }
    }
    editor.innerHTML += '<hr />';
    setEditorBody(editor.innerHTML);
  };

  const insertBulletList = () => {
    const editor = editorBodyRef.current;
    if (!editor) return;
    const selection = window.getSelection();
    const htmlToInsert = '<ul><li>Bullet list item</li></ul>';
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      if (editor.contains(range.commonAncestorContainer)) {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = htmlToInsert;
        const frag = document.createDocumentFragment();
        let node;
        while ((node = tempDiv.firstChild)) {
          frag.appendChild(node);
        }
        range.insertNode(frag);
        setEditorBody(editor.innerHTML);
        return;
      }
    }
    editor.innerHTML += htmlToInsert;
    setEditorBody(editor.innerHTML);
  };

  const insertCodeBlock = () => {
    const editor = editorBodyRef.current;
    if (!editor) return;
    const selection = window.getSelection();
    const htmlToInsert = '<pre><code>// Insert code here</code></pre>';
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      if (editor.contains(range.commonAncestorContainer)) {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = htmlToInsert;
        const frag = document.createDocumentFragment();
        let node;
        while ((node = tempDiv.firstChild)) {
          frag.appendChild(node);
        }
        range.insertNode(frag);
        setEditorBody(editor.innerHTML);
        return;
      }
    }
    editor.innerHTML += htmlToInsert;
    setEditorBody(editor.innerHTML);
  };

  // Mind map tools helper
  const addMindMapNode = (label: string, parentId?: string) => {
    if (!label) return;
    const newNode = {
      id: 'mm-' + Date.now(),
      label,
      parentId
    };
    setEditorMindMap(prev => ({
      ...prev,
      nodes: [...prev.nodes, newNode]
    }));
  };

  const removeMindMapNode = (nodeId: string) => {
    setEditorMindMap(prev => ({
      ...prev,
      nodes: prev.nodes.filter(n => n.id !== nodeId && n.parentId !== nodeId) // removes node and direct children
    }));
  };

  // Inline dynamic SVG Chart tools helper
  const addChartDataPoint = (label: string, valueStr: string) => {
    if (!label || !valueStr) return;
    const val = parseFloat(valueStr);
    if (isNaN(val)) return;

    if (!editorChart) {
      setEditorChart({
        type: 'bar',
        title: 'Metric Progress',
        data: [{ label, value: val }]
      });
    } else {
      setEditorChart(prev => prev ? {
        ...prev,
        data: [...prev.data, { label, value: val }]
      } : undefined);
    }
  };

  // Sub-note nested items helper
  const addSubNoteItem = (title: string) => {
    if (!title) return;
    const newItem: SubNote = {
      id: 'sub-' + Date.now(),
      title,
      body: 'Write contents here...',
      subNotes: []
    };
    setEditorSubnotes(prev => [...prev, newItem]);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-24 animate-fade-in lg:h-[calc(100vh-140px)] lg:overflow-hidden min-h-0" id="notes-tab-root">
      
      {/* Left Column: Explorer (4/12 width) */}
      <div className={`lg:col-span-4 flex flex-col space-y-4 lg:h-full min-h-0 ${selectedNoteId ? 'hidden lg:flex' : 'flex'}`} id="notes-sidebar">
        
        {/* Controls, Toggles, Search */}
        <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-4 space-y-3.5">
          <div className="flex justify-between items-center">
            <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Folder size={16} className="text-[#FFD60A]" /> Knowledge Vault
            </h2>
            <div className="flex items-center space-x-1 bg-[#1C2128] border border-[#30363D] rounded-lg p-0.5">
              <button 
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-md cursor-pointer ${viewMode === 'grid' ? 'bg-[#30363D] text-[#FFD60A]' : 'text-[#8B949E]'}`}
                title="Grid view"
              >
                <Grid size={13} />
              </button>
              <button 
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-md cursor-pointer ${viewMode === 'list' ? 'bg-[#30363D] text-[#FFD60A]' : 'text-[#8B949E]'}`}
                title="List view"
              >
                <List size={13} />
              </button>
            </div>
          </div>

          {/* Search bar */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 text-[#8B949E]" size={14} />
            <input
              type="text"
              placeholder="Search title, content, or tags..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl pl-9 pr-4 py-1.5 text-xs text-slate-200 placeholder-[#8B949E] focus:outline-none focus:border-[#FFD60A]"
            />
          </div>

          {/* Quick Filters */}
          <div className="flex space-x-2 text-[11px] font-mono border-b border-[#30363D] pb-1.5">
            <button
              onClick={() => setFilterMode('active')}
              className={`pb-1 px-1 border-b-2 cursor-pointer transition-colors ${filterMode === 'active' ? 'border-[#FFD60A] text-slate-100 font-bold' : 'border-transparent text-[#8B949E]'}`}
            >
              Thoughts
            </button>
            <button
              onClick={() => setFilterMode('archived')}
              className={`pb-1 px-1 border-b-2 cursor-pointer transition-colors ${filterMode === 'archived' ? 'border-[#FFD60A] text-slate-100 font-bold' : 'border-transparent text-[#8B949E]'}`}
            >
              Archived
            </button>
            <button
              onClick={() => setFilterMode('trash')}
              className={`pb-1 px-1 border-b-2 cursor-pointer transition-colors ${filterMode === 'trash' ? 'border-[#FFD60A] text-slate-100 font-bold' : 'border-transparent text-[#8B949E]'}`}
            >
              Trash
            </button>
          </div>

          {/* Sliding categories deck */}
          <div className="space-y-2" id="categories-slider-container">
            <div className="flex justify-between items-center text-xs font-mono text-[#8B949E]">
              <span className="flex items-center gap-1">📺 <strong className="text-[#FFD60A]">Series Channels</strong></span>
              <div className="flex items-center space-x-2">
                <button 
                  type="button"
                  onClick={() => setIsReorderMode(!isReorderMode)}
                  className={`text-[10px] font-mono px-2 py-0.5 rounded border transition-all cursor-pointer ${isReorderMode ? 'bg-[#FFD60A] text-[#0D1117] border-[#FFD60A] font-bold' : 'text-[#8B949E] border-[#30363D] hover:text-[#FFD60A]'}`}
                  title="Toggle Reorder Mode"
                >
                  {isReorderMode ? 'Done' : 'Arrange'}
                </button>
                <button 
                  type="button"
                  onClick={() => {
                    setEditingCategory(null);
                    setIsCategoryModalOpen(true);
                  }}
                  className="text-[#FFD60A] hover:underline flex items-center gap-0.5 cursor-pointer text-[10px]"
                >
                  <Plus size={11} /> Add Channel
                </button>
              </div>
            </div>
            
            {/* Horizontal Deck */}
            <div className="no-scrollbar overflow-x-auto flex space-x-2.5 pb-2 scroll-smooth" id="netflix-categories-deck">
              {/* All Categories Channel card */}
              <button
                type="button"
                onClick={() => setSelectedCategoryId('all')}
                className={`flex-none w-24 h-28 rounded-xl border p-2 transition-all flex flex-col justify-between text-left relative overflow-hidden cursor-pointer ${
                  selectedCategoryId === 'all'
                    ? 'bg-[#242212] border-[#FFD60A] shadow-[0_0_8px_rgba(255,214,10,0.15)] scale-102'
                    : 'bg-[#1C2128]/60 border-[#30363D] hover:border-[#8B949E]'
                }`}
              >
                {selectedCategoryId === 'all' && (
                  <span className="absolute top-1 right-1 bg-[#FFD60A] text-[#0D1117] text-[6px] font-bold font-mono px-1 py-0.2 rounded uppercase">
                    On Air
                  </span>
                )}
                <div className="text-xl mt-1">📁</div>
                <div className="min-w-0">
                  <h4 className="font-bold text-[10px] text-slate-200 truncate leading-snug font-sans">All Series</h4>
                  <span className="text-[8px] font-mono text-[#8B949E] mt-0.5 block">
                    {db.notes.filter(n => !n.isDeleted).length} EPs
                  </span>
                </div>
              </button>

              {/* Custom Category Cards */}
              {[...db.categories]
                .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
                .map(cat => {
                  const epCount = db.notes.filter(n => n.categoryId === cat.id && !n.isDeleted).length;
                  const active = selectedCategoryId === cat.id;
                  return (
                    <div
                      key={cat.id}
                      draggable={isReorderMode}
                      onDragStart={(e) => handleDragStart(e, cat.id)}
                      onDragOver={handleDragOver}
                      onDrop={(e) => handleDrop(e, cat.id)}
                      onMouseDown={() => startLongPress(cat.id)}
                      onMouseUp={endLongPress}
                      onMouseLeave={endLongPress}
                      onTouchStart={() => startLongPress(cat.id)}
                      onTouchEnd={endLongPress}
                      onTouchMove={endLongPress}
                      className={`flex-none w-24 h-28 rounded-xl border p-2 transition-all flex flex-col justify-between text-left relative overflow-hidden select-none ${
                        active
                          ? 'bg-[#242212] border-[#FFD60A] shadow-[0_0_8px_rgba(255,214,10,0.15)] scale-102'
                          : 'bg-[#1C2128]/60 border-[#30363D] hover:border-[#8B949E]'
                      } ${isReorderMode ? 'cursor-move border-[#FFD60A]/50 border-dashed ring-1 ring-[#FFD60A]/10' : 'cursor-pointer'}`}
                      onClick={() => {
                        if (!isReorderMode) {
                          setSelectedCategoryId(cat.id);
                        }
                      }}
                      title={isReorderMode ? "Drag to rearrange, or click arrows" : "Hold long-press to arrange/move"}
                    >
                      {active && !isReorderMode && (
                        <span className="absolute top-1 right-1 bg-[#FFD60A] text-[#0D1117] text-[6px] font-bold font-mono px-1 py-0.2 rounded uppercase">
                          Active
                        </span>
                      )}

                      {/* Move controls shown in Arrange mode */}
                      {isReorderMode && (
                        <div className="absolute top-1 right-1 flex space-x-1 z-20">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              moveCategory(cat.id, 'left');
                            }}
                            className="p-1 bg-[#161B22]/95 hover:bg-[#FFD60A] hover:text-[#0D1117] border border-[#30363D] rounded text-[#FFD60A] transition-colors cursor-pointer"
                            title="Move Left"
                          >
                            <ChevronLeft size={8} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              moveCategory(cat.id, 'right');
                            }}
                            className="p-1 bg-[#161B22]/95 hover:bg-[#FFD60A] hover:text-[#0D1117] border border-[#30363D] rounded text-[#FFD60A] transition-colors cursor-pointer"
                            title="Move Right"
                          >
                            <ChevronRight size={8} />
                          </button>
                        </div>
                      )}

                      <div className="text-xl mt-1">{cat.emoji}</div>
                      <div className="min-w-0">
                        <h4 className="font-bold text-[10px] text-slate-200 truncate leading-snug font-sans">{cat.name}</h4>
                        <span className="text-[8px] font-mono text-[#8B949E] mt-0.5 block">
                          {epCount} EPs
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Sort Selector */}
          <div className="flex justify-between items-center text-xs font-mono text-[#8B949E] border-t border-[#30363D]/40 pt-2">
            <span>Sort by:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-transparent text-slate-300 focus:outline-none border-none cursor-pointer text-xs font-mono"
            >
              <option value="modified">Latest Edited</option>
              <option value="created">Created Date</option>
              <option value="alpha">Alphabetical</option>
            </select>
          </div>
        </div>

        {/* Active Folder Detail Banner (Rename, Delete under 3-dot when open) */}
        {selectedCategoryId !== 'all' && (() => {
          const activeCat = db.categories.find(c => c.id === selectedCategoryId);
          if (!activeCat) return null;
          return (
            <div className="bg-[#1C2128] border border-[#30363D] p-3 rounded-xl flex flex-col space-y-2 animate-fade-in shrink-0" id="opened-category-header">
              {deleteConfirmCatId === activeCat.id ? (
                <div className="flex flex-col space-y-2">
                  <span className="text-[10px] font-bold text-rose-400 font-mono">⚠️ Confirm Shelf Deletion?</span>
                  <p className="text-[10px] text-[#8B949E] leading-normal font-sans">All inner thoughts will safely migrate to "Uncategorized". This cannot be undone.</p>
                  <div className="flex space-x-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(activeCat.id)}
                      className="px-2.5 py-1 bg-[#F85149] text-[#0D1117] hover:bg-rose-500 rounded text-[10px] font-bold font-mono cursor-pointer transition-colors"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmCatId(null)}
                      className="px-2.5 py-1 bg-transparent border border-[#30363D] hover:bg-[#30363D] text-[#8B949E] hover:text-slate-200 rounded text-[10px] font-mono cursor-pointer transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                    <span className="text-xl shrink-0">{activeCat.emoji || '📁'}</span>
                    <div className="min-w-0 flex-1">
                      {isRenamingInline ? (
                        <div className="flex items-center space-x-1.5 py-0.5">
                          <input
                            type="text"
                            value={inlineRenameText}
                            onChange={(e) => setInlineRenameText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                if (inlineRenameText.trim()) {
                                  setDb(prev => ({
                                    ...prev,
                                    categories: prev.categories.map(c => 
                                      c.id === activeCat.id ? { ...c, name: inlineRenameText.trim() } : c
                                    )
                                  }));
                                  onToast('Shelf renamed successfully!', 'success');
                                }
                                setIsRenamingInline(false);
                              } else if (e.key === 'Escape') {
                                setIsRenamingInline(false);
                              }
                            }}
                            className="bg-[#161B22] border border-[#FFD60A] rounded-lg px-2 py-0.5 text-xs text-slate-200 focus:outline-none focus:ring-0 max-w-[140px] font-mono"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (inlineRenameText.trim()) {
                                setDb(prev => ({
                                  ...prev,
                                  categories: prev.categories.map(c => 
                                    c.id === activeCat.id ? { ...c, name: inlineRenameText.trim() } : c
                                  )
                                }));
                                onToast('Shelf renamed successfully!', 'success');
                              }
                              setIsRenamingInline(false);
                            }}
                            className="p-1.5 bg-[#242212] hover:bg-[#FFD60A] border border-[#FFD60A]/30 rounded-lg text-[#FFD60A] hover:text-[#0D1117] transition-all cursor-pointer"
                            title="Save name"
                          >
                            <Check size={10} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsRenamingInline(false)}
                            className="p-1.5 bg-[#161B22] hover:bg-rose-500/20 border border-[#30363D] rounded-lg text-[#8B949E] hover:text-rose-400 transition-all cursor-pointer"
                            title="Cancel rename"
                          >
                            <X size={10} />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center space-x-1.5">
                            <h3 className="text-xs font-bold text-slate-100 truncate font-mono">{activeCat.name}</h3>
                            <span className="text-[8px] font-mono font-bold px-1 py-0.2 rounded bg-[#30363D] text-[#FFD60A] shrink-0">
                              Channel Open
                            </span>
                          </div>
                          {activeCat.description && (
                            <p className="text-[10px] text-[#8B949E] line-clamp-1 mt-0.5 font-sans leading-normal">{activeCat.description}</p>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowFolderMenu(!showFolderMenu);
                      }}
                      className="p-1.5 hover:bg-[#30363D] text-[#8B949E] hover:text-[#FFD60A] rounded-lg transition-all cursor-pointer"
                      title="Folder Options"
                    >
                      <MoreVertical size={14} />
                    </button>

                    {showFolderMenu && (
                      <div className="absolute right-0 mt-1.5 w-36 bg-[#161B22] border border-[#30363D] rounded-xl shadow-2xl py-1 z-50 animate-fade-in text-left">
                        <button
                          type="button"
                          onClick={() => {
                            setShowFolderMenu(false);
                            setInlineRenameText(activeCat.name);
                            setIsRenamingInline(true);
                          }}
                          className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-[#30363D] hover:text-[#FFD60A] flex items-center gap-2 cursor-pointer font-mono border-b border-[#30363D]/40"
                        >
                          <Edit3 size={12} /> Rename Shelf
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowFolderMenu(false);
                            handleEditCategory(activeCat);
                          }}
                          className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-[#30363D] hover:text-[#FFD60A] flex items-center gap-2 cursor-pointer font-mono"
                        >
                          <Settings size={12} /> Edit Details
                        </button>
                        {activeCat.id !== 'uncategorized' && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowFolderMenu(false);
                              setDeleteConfirmCatId(activeCat.id);
                            }}
                            className="w-full text-left px-3 py-2 text-xs text-rose-400 hover:bg-[#30363D] hover:text-rose-300 flex items-center gap-2 cursor-pointer font-mono border-t border-[#30363D]/40"
                          >
                            <Trash2 size={12} /> Delete Shelf
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Notes list list */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-1" id="notes-scroller">
          {filteredNotes.length === 0 ? (
            <div className="text-center py-12 bg-[#161B22] border border-[#30363D] rounded-2xl text-xs font-mono text-[#8B949E]">
              No thoughts match this perspective.
              <button
                onClick={() => createNewNote()}
                className="mt-3 block mx-auto px-3.5 py-1.5 bg-[#FFD60A] text-[#0D1117] font-bold rounded-lg hover:bg-[#FFD60A]/90 cursor-pointer text-[10px]"
              >
                Incept New Thought
              </button>
            </div>
          ) : (
            <div className={viewMode === 'grid' ? 'grid grid-cols-2 gap-3' : 'space-y-2'}>
              {filteredNotes.map((note, idx) => {
                const epNumber = String(filteredNotes.length - idx).padStart(2, '0');
                const active = selectedNoteId === note.id;
                return (
                  <div
                    key={note.id}
                    onClick={() => handleNoteSelection(note.id)}
                    className={`border rounded-xl p-3 transition-all text-left cursor-pointer group flex flex-col justify-between h-[120px] relative ${
                      active
                        ? 'bg-[#242212] border-[#FFD60A]'
                        : 'bg-[#161B22] border-[#30363D] hover:border-[#FFD60A]/50'
                    }`}
                  >
                    <div>
                      <div className="flex justify-between items-start gap-1">
                        <div className="flex items-center space-x-1.5 min-w-0">
                          <span className="text-[8px] font-mono font-bold px-1 py-0.2 rounded bg-[#1C2128] border border-[#30363D] text-[#FFD60A] shrink-0">
                            EP {epNumber}
                          </span>
                          <h4 className="font-semibold text-xs text-slate-100 line-clamp-1 group-hover:text-[#FFD60A] transition-colors">
                            {note.title}
                          </h4>
                        </div>
                        <div className="flex items-center space-x-0.5 shrink-0">
                          {note.isPinned && <Pin size={10} className="text-[#FFD60A] fill-[#FFD60A]" />}
                          {note.isArchived && <Archive size={10} className="text-[#8B949E]" />}
                        </div>
                      </div>
                      <p 
                        className="text-[10px] text-[#8B949E] line-clamp-2 mt-1.5 leading-relaxed" 
                        dangerouslySetInnerHTML={{ __html: note.body.replace(/<[^>]*>/g, '') }}
                      />
                    </div>

                    <div className="flex justify-between items-center mt-2 pt-1 border-t border-[#30363D]/40">
                      <span className="text-[8px] font-mono text-[#8B949E]">
                        {new Date(note.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                      </span>
                      <div className="flex gap-0.5 max-w-[50%] overflow-hidden">
                        {note.tags.slice(0, 1).map(t => (
                          <span key={t} className="text-[8px] font-mono px-1 py-0.2 bg-[#1C2128] rounded border border-[#30363D] text-[#8B949E] truncate">
                            #{t}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Trigger FAB */}
        <button
          onClick={() => createNewNote()}
          className="w-full bg-[#FFD60A] text-[#0D1117] font-bold py-2.5 rounded-xl hover:bg-[#FFD60A]/90 active:scale-[0.98] transition-all flex items-center justify-center space-x-2 text-xs font-mono cursor-pointer"
        >
          <Plus size={16} />
          <span>Incept New Thought</span>
        </button>
      </div>

      {/* Right Column: Editor Panel (8/12 width) */}
      <div className={`lg:col-span-8 flex flex-col bg-[#161B22] border border-[#30363D] rounded-2xl p-4 lg:p-5 lg:h-full relative ${!selectedNoteId ? 'hidden lg:flex justify-center items-center text-center' : 'flex'}`} id="note-editor">
        
        {!selectedNoteId ? (
          <div className="space-y-3 p-12">
            <Layout size={40} className="text-[#30363D] mx-auto" />
            <h3 className="font-bold text-[#C9D1D9] text-sm">Thought Editor Idle</h3>
            <p className="text-xs text-[#8B949E] max-w-sm">
              Select an existing memory node or incept a fresh layout to begin organizing structures.
            </p>
          </div>
        ) : (
          <div className="flex flex-col lg:h-full space-y-3.5">
            {/* Top Editor controls */}
            <div className="flex justify-between items-center border-b border-[#30363D] pb-3" id="editor-header-controls">
              <button 
                onClick={() => handleNoteSelection(null)}
                className="lg:hidden flex items-center space-x-1 text-xs text-[#FFD60A] font-mono mr-2 shrink-0 cursor-pointer"
              >
                <ArrowLeft size={13} />
                <span>Back</span>
              </button>

              <div className="flex items-center space-x-1.5 overflow-x-auto no-scrollbar py-0.5">
                <select
                  value={editorCategory}
                  onChange={(e) => setEditorCategory(e.target.value)}
                  className="bg-[#1C2128] border border-[#30363D] text-xs text-slate-200 rounded-lg px-2 py-1 focus:outline-none cursor-pointer font-sans"
                >
                  {db.categories.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.emoji} {cat.name}</option>
                  ))}
                </select>

                <button
                  onClick={() => pinNote(selectedNoteId)}
                  className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                    db.notes.find(n => n.id === selectedNoteId)?.isPinned
                      ? 'bg-[#242212] border-[#FFD60A]/40 text-[#FFD60A]'
                      : 'border-[#30363D] text-[#8B949E] hover:text-slate-100'
                  }`}
                  title="Pin Note"
                >
                  <Pin size={13} className={db.notes.find(n => n.id === selectedNoteId)?.isPinned ? 'fill-[#FFD60A]' : ''} />
                </button>

                <button
                  onClick={() => archiveNote(selectedNoteId)}
                  className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                    db.notes.find(n => n.id === selectedNoteId)?.isArchived
                      ? 'bg-[#242212] border-[#FFD60A]/40 text-[#FFD60A]'
                      : 'border-[#30363D] text-[#8B949E] hover:text-slate-100'
                  }`}
                  title="Archive Note"
                >
                  <Archive size={13} />
                </button>

                <button
                  onClick={() => setDeleteConfirmNoteId(prev => prev === selectedNoteId ? null : selectedNoteId)}
                  className={`p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                    deleteConfirmNoteId === selectedNoteId
                      ? 'bg-[#2D1618] border-[#F85149]/50 text-[#F85149]'
                      : 'border-[#30363D] text-[#8B949E] hover:text-[#F85149] hover:border-[#F85149]'
                  }`}
                  title="Move to Trash"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            {deleteConfirmNoteId === selectedNoteId && (
              <div className="bg-[#2D1618] border border-[#F85149]/30 text-slate-100 p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in shrink-0" id="note-delete-confirm-banner">
                <div className="flex items-start space-x-2.5">
                  <span className="text-sm mt-0.5 select-none">⚠️</span>
                  <div className="flex flex-col">
                    <span className="text-xs font-mono font-bold text-rose-400 uppercase tracking-wide">Discard this thought?</span>
                    <span className="text-[10px] text-[#8B949E] mt-0.5 leading-normal font-sans">It will be safely moved to your Trash repository.</span>
                  </div>
                </div>
                <div className="flex items-center space-x-2 self-end sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      deleteNote(selectedNoteId);
                      setDeleteConfirmNoteId(null);
                    }}
                    className="px-3 py-1.5 bg-[#F85149] hover:bg-rose-600 text-[#0D1117] text-xs font-mono font-bold rounded-lg cursor-pointer transition-all active:scale-[0.97]"
                  >
                    Yes, Trash
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmNoteId(null)}
                    className="px-3 py-1.5 bg-transparent border border-[#30363D] text-[#8B949E] hover:text-slate-200 text-xs font-mono rounded-lg cursor-pointer transition-all active:scale-[0.97]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Note Title Input */}
            <input
              type="text"
              value={editorTitle}
              onChange={(e) => setEditorTitle(e.target.value)}
              placeholder="Thought Header / Title"
              className="bg-transparent border-b border-transparent hover:border-[#30363D] focus:border-[#FFD60A] text-base font-bold text-slate-100 focus:outline-none py-1 transition-all"
            />

            {/* Tags line */}
            <div className="flex items-center space-x-2 bg-[#1C2128]/40 border border-[#30363D]/60 rounded-xl px-3 py-1.5">
              <TagIcon size={12} className="text-[#8B949E]" />
              <input
                type="text"
                value={editorTagsText}
                onChange={(e) => setEditorTagsText(e.target.value)}
                placeholder="Tags comma separated (e.g., plans, logic, journal)"
                className="bg-transparent border-none text-xs text-slate-300 placeholder-[#8B949E] focus:outline-none flex-1 font-mono"
              />
            </div>

            {/* Tools Select tabs */}
            <div className="flex space-x-1 border-b border-[#30363D] pb-1 overflow-x-auto no-scrollbar text-xs font-mono">
              <button
                onClick={() => setActiveEditorTool('text')}
                className={`py-1.5 px-3 rounded-t-lg transition-colors cursor-pointer whitespace-nowrap ${activeEditorTool === 'text' ? 'bg-[#1C2128] text-[#FFD60A] border-t border-x border-[#30363D]' : 'text-[#8B949E] hover:text-slate-200'}`}
              >
                Text Writer
              </button>
              <button
                onClick={() => setActiveEditorTool('sketch')}
                className={`py-1.5 px-3 rounded-t-lg transition-colors cursor-pointer whitespace-nowrap ${activeEditorTool === 'sketch' ? 'bg-[#1C2128] text-[#FFD60A] border-t border-x border-[#30363D]' : 'text-[#8B949E] hover:text-slate-200'}`}
              >
                Canvas Draw
              </button>
              <button
                onClick={() => setActiveEditorTool('mindmap')}
                className={`py-1.5 px-3 rounded-t-lg transition-colors cursor-pointer whitespace-nowrap ${activeEditorTool === 'mindmap' ? 'bg-[#1C2128] text-[#FFD60A] border-t border-x border-[#30363D]' : 'text-[#8B949E] hover:text-slate-200'}`}
              >
                Mind Map ({editorMindMap.nodes.length})
              </button>
              <button
                onClick={() => setActiveEditorTool('chart')}
                className={`py-1.5 px-3 rounded-t-lg transition-colors cursor-pointer whitespace-nowrap ${activeEditorTool === 'chart' ? 'bg-[#1C2128] text-[#FFD60A] border-t border-x border-[#30363D]' : 'text-[#8B949E] hover:text-slate-200'}`}
              >
                Graph/Chart
              </button>
              <button
                onClick={() => setActiveEditorTool('subnotes')}
                className={`py-1.5 px-3 rounded-t-lg transition-colors cursor-pointer whitespace-nowrap ${activeEditorTool === 'subnotes' ? 'bg-[#1C2128] text-[#FFD60A] border-t border-x border-[#30363D]' : 'text-[#8B949E] hover:text-slate-200'}`}
              >
                Sub-Notes ({editorSubnotes.length})
              </button>
              <button
                onClick={() => setActiveEditorTool('preview')}
                className={`py-1.5 px-3 rounded-t-lg transition-colors cursor-pointer whitespace-nowrap ${activeEditorTool === 'preview' ? 'bg-[#1C2128] text-[#FFD60A] border-t border-x border-[#30363D]' : 'text-[#8B949E] hover:text-slate-200'}`}
              >
                Review Output
              </button>
            </div>

            {/* Tool Area Container */}
            <div className={`flex-1 lg:min-h-0 bg-[#1C2128]/50 border border-[#30363D] rounded-xl p-4 relative flex flex-col ${activeEditorTool === 'preview' ? 'overflow-y-auto' : 'lg:overflow-hidden overflow-visible'}`}>
                 {/* Text editor view */}
              {activeEditorTool === 'text' && (
                <div className="flex flex-col lg:h-full lg:min-h-0 flex-1 space-y-3" id="text-writer-workspace">
                  {/* Styling and selection formatting tools are permanently placed in the command deck below */}

                  {/* Font dropdown options panel */}
                  {showFontSelector && (
                    <div className="flex flex-wrap items-center gap-1.5 bg-[#161B22] border border-[#30363D] rounded-xl p-2 animate-fade-in text-xs mb-1" id="font-family-dropdown-panel">
                      <span className="text-[9px] font-mono text-[#8B949E] uppercase tracking-wider px-1.5">Select Font Style:</span>
                      {[
                        { name: 'Elegant Serif', value: 'Georgia, serif' },
                        { name: 'JetBrains Mono', value: 'var(--font-mono), monospace' },
                        { name: 'Classic Italic', value: 'italic' },
                        { name: 'Modern Sans', value: 'Inter, sans-serif' },
                        { name: 'Handwritten Script', value: 'Caveat, "Comic Sans MS", cursive' },
                        { name: 'Impact Bold', value: 'Impact, sans-serif' }
                      ].map(font => (
                        <button
                          key={font.name}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onTouchStart={(e) => e.preventDefault()}
                          onClick={() => {
                            if (font.value === 'italic') {
                              applyFormatCommand('em', 'Italic Text');
                            } else {
                              applySelectedTextStyle('font', font.value);
                            }
                            setShowFontSelector(false);
                          }}
                          className="px-2.5 py-1 bg-[#1C2128] hover:bg-[#242212] border border-[#30363D] hover:border-[#FFD60A] text-slate-200 hover:text-[#FFD60A] rounded-lg text-[10px] font-mono transition-all cursor-pointer"
                        >
                          <span style={{ fontFamily: font.value !== 'italic' ? font.value : 'inherit', fontStyle: font.value === 'italic' ? 'italic' : 'normal' }}>
                            {font.name}
                          </span>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setShowFontSelector(false)}
                        className="p-1 text-[#8B949E] hover:text-red-400 ml-auto"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  )}

                  {/* Highly polished, mobile-friendly Touch Formatting Command Deck */}
                  <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-[#30363D]/80" id="editor-touch-deck">
                    {/* Undo / Redo Actions */}
                    <div className="flex items-center space-x-1.5 border-r border-[#30363D]/80 pr-2.5 mr-0.5">
                      <button
                        type="button"
                        onClick={handleUndo}
                        disabled={!canUndo}
                        className={`w-11 h-11 flex flex-col items-center justify-center rounded-xl border transition-all active:scale-95 cursor-pointer ${
                          canUndo
                            ? 'bg-[#242212]/80 border-[#FFD60A]/60 text-[#FFD60A] hover:bg-[#242212] hover:border-[#FFD60A]'
                            : 'bg-[#161B22]/40 border-[#30363D]/60 text-[#8B949E]/40 cursor-not-allowed'
                        }`}
                        title="Back / Undo typing (Ctrl+Z)"
                      >
                        <Undo size={14} />
                        <span className="text-[7px] font-mono font-bold mt-0.5">BACK</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleRedo}
                        disabled={!canRedo}
                        className={`w-11 h-11 flex flex-col items-center justify-center rounded-xl border transition-all active:scale-95 cursor-pointer ${
                          canRedo
                            ? 'bg-[#242212]/80 border-[#FFD60A]/60 text-[#FFD60A] hover:bg-[#242212] hover:border-[#FFD60A]'
                            : 'bg-[#161B22]/40 border-[#30363D]/60 text-[#8B949E]/40 cursor-not-allowed'
                        }`}
                        title="Restore / Redo typing (Ctrl+Y)"
                      >
                        <Redo size={14} />
                        <span className="text-[7px] font-mono font-bold mt-0.5">NEXT</span>
                      </button>
                    </div>

                    <button 
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onTouchStart={(e) => e.preventDefault()}
                      onClick={() => applyFormatCommand('strong', 'Bold')}
                      className="w-11 h-11 flex items-center justify-center text-xs font-bold font-mono rounded-xl bg-[#161B22] border border-[#30363D] hover:bg-[#242212] hover:border-[#FFD60A] text-slate-100 active:scale-95 transition-all cursor-pointer"
                      title="Bold text"
                    >
                      B
                    </button>
                    <button 
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onTouchStart={(e) => e.preventDefault()}
                      onClick={() => setShowFontSelector(!showFontSelector)}
                      className={`w-11 h-11 flex items-center justify-center text-xs font-mono rounded-xl border transition-all active:scale-95 cursor-pointer ${
                        showFontSelector 
                          ? 'bg-[#242212] border-[#FFD60A] text-[#FFD60A]' 
                          : 'bg-[#161B22] border-[#30363D] hover:bg-[#242212] hover:border-[#FFD60A] text-slate-100'
                      }`}
                      title="Font Options & Styles"
                    >
                      I
                    </button>

                    {/* Permanent Color Picker */}
                    <div className="flex items-center space-x-1.5 bg-[#1C2128] border border-[#30363D] rounded-xl px-2.5 h-11" id="permanent-color-deck">
                      <span className="text-[9px] text-[#8B949E] font-mono font-bold uppercase tracking-wider flex items-center gap-1 shrink-0 select-none">
                        <Palette size={11} className="text-[#FFD60A]" /> Color:
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {['#FFD60A', '#3FB950', '#58A6FF', '#F85149', '#C9D1D9'].map(c => (
                          <button
                            key={c}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onTouchStart={(e) => e.preventDefault()}
                            onClick={() => applySelectedTextStyle('color', c)}
                            className="w-5 h-5 rounded-full border border-[#30363D] hover:scale-110 active:scale-90 transition-transform cursor-pointer"
                            style={{ backgroundColor: c }}
                            title={`Color ${c}`}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Permanent Highlight Picker */}
                    <div className="flex items-center space-x-1.5 bg-[#1C2128] border border-[#30363D] rounded-xl px-2.5 h-11" id="permanent-highlight-deck">
                      <span className="text-[9px] text-[#8B949E] font-mono font-bold uppercase tracking-wider flex items-center gap-1 shrink-0 select-none">
                        <Paintbrush size={11} className="text-[#3FB950]" /> Highlight:
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {['#FFD60A', '#3FB950', '#58A6FF', '#F85149'].map(c => (
                          <button
                            key={c}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onTouchStart={(e) => e.preventDefault()}
                            onClick={() => applySelectedTextStyle('highlight', c)}
                            className="w-5 h-5 rounded border border-[#30363D] hover:scale-110 active:scale-90 transition-transform flex items-center justify-center cursor-pointer"
                            style={{ backgroundColor: c }}
                            title={`Highlight ${c}`}
                          >
                            <span className="text-[7px] text-[#0D1117] font-extrabold">H</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Permanent Clear Style Button */}
                    <button 
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onTouchStart={(e) => e.preventDefault()}
                      onClick={clearSelectedTextStyle}
                      className="w-11 h-11 flex flex-col items-center justify-center text-xs font-mono rounded-xl bg-[#161B22] border border-[#30363D] hover:bg-[#242212] hover:border-[#FFD60A] text-slate-100 active:scale-95 transition-all cursor-pointer"
                      title="Clear style from selection"
                    >
                      <span className="text-xs">🧹</span>
                      <span className="text-[7px] font-mono font-bold mt-0.5 leading-none">CLEAR</span>
                    </button>

                    {/* Permanent Copy Button */}
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onTouchStart={(e) => e.preventDefault()}
                      onClick={() => {
                        const sel = window.getSelection();
                        const text = sel ? sel.toString() : '';
                        if (text) {
                          navigator.clipboard.writeText(text);
                          onToast('Copied text to clipboard!', 'success');
                        } else if (savedRangeRef.current) {
                          navigator.clipboard.writeText(savedRangeRef.current.toString());
                          onToast('Copied text to clipboard!', 'success');
                        } else {
                          onToast('Please select some text first.', 'info');
                        }
                      }}
                      className="w-11 h-11 flex flex-col items-center justify-center text-xs font-mono rounded-xl bg-[#161B22] border border-[#30363D] hover:bg-[#242212] hover:border-[#FFD60A] text-slate-100 active:scale-95 transition-all cursor-pointer"
                      title="Copy selected text"
                    >
                      <Copy size={13} className="text-slate-300" />
                      <span className="text-[7px] font-mono font-bold mt-0.5">COPY</span>
                    </button>

                    {/* Permanent Cut Button */}
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onTouchStart={(e) => e.preventDefault()}
                      onClick={() => {
                        const sel = window.getSelection();
                        let range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
                        if ((!range || range.collapsed) && savedRangeRef.current) {
                          range = savedRangeRef.current;
                          sel?.removeAllRanges();
                          sel?.addRange(range);
                        }
                        const text = sel ? sel.toString() : '';
                        if (text) {
                          navigator.clipboard.writeText(text);
                          sel?.deleteFromDocument();
                          if (editorBodyRef.current) {
                            setEditorBody(editorBodyRef.current.innerHTML);
                          }
                          onToast('Cut text to clipboard!', 'success');
                        } else {
                          onToast('Please select some text first.', 'info');
                        }
                      }}
                      className="w-11 h-11 flex flex-col items-center justify-center text-xs font-mono rounded-xl bg-[#161B22] border border-[#30363D] hover:bg-[#242212] hover:border-[#FFD60A] text-slate-100 active:scale-95 transition-all cursor-pointer"
                      title="Cut selected text"
                    >
                      <span className="text-xs">✂️</span>
                      <span className="text-[7px] font-mono font-bold mt-0.5">CUT</span>
                    </button>
                    <button 
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onTouchStart={(e) => e.preventDefault()}
                      onClick={() => insertAndFocusBetween('"', '"')}
                      className="w-11 h-11 flex items-center justify-center text-xs font-mono rounded-xl bg-[#161B22] border border-[#30363D] hover:bg-[#242212] hover:border-[#FFD60A] text-slate-100 active:scale-95 transition-all cursor-pointer"
                      title="Insert double quotes with caret inside"
                    >
                      ”
                    </button>
                    <button 
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onTouchStart={(e) => e.preventDefault()}
                      onClick={insertDivider}
                      className="w-11 h-11 flex items-center justify-center text-xs font-mono rounded-xl bg-[#161B22] border border-[#30363D] hover:bg-[#242212] hover:border-[#FFD60A] text-slate-100 active:scale-95 transition-all cursor-pointer"
                      title="Insert line divider"
                    >
                      —
                    </button>
                    <button 
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onTouchStart={(e) => e.preventDefault()}
                      onClick={() => insertAndFocusBetween('• ', '')}
                      className="w-11 h-11 flex items-center justify-center text-xs font-mono rounded-xl bg-[#161B22] border border-[#30363D] hover:bg-[#242212] hover:border-[#FFD60A] text-slate-100 active:scale-95 transition-all cursor-pointer"
                      title="Bulletin bullet list"
                    >
                      •
                    </button>
                    <button 
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onTouchStart={(e) => e.preventDefault()}
                      onClick={insertCheckboxElement}
                      className="w-11 h-11 flex flex-col items-center justify-center rounded-xl bg-[#161B22] border border-[#30363D] hover:bg-[#242212] hover:border-[#FFD60A] text-slate-100 active:scale-95 transition-all cursor-pointer"
                      title="Insert checklist checkbox"
                    >
                      <CheckSquare size={13} className="text-[#FFD60A]" />
                      <span className="text-[7px] font-mono font-bold mt-0.5 leading-none">CHECK</span>
                    </button>
                    <button 
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onTouchStart={(e) => e.preventDefault()}
                      onClick={() => insertAndFocusBetween('(', ')')}
                      className="w-11 h-11 flex items-center justify-center text-xs font-mono rounded-xl bg-[#161B22] border border-[#30363D] hover:bg-[#242212] hover:border-[#FFD60A] text-slate-100 active:scale-95 transition-all cursor-pointer"
                      title="Bracket helper ( )"
                    >
                      &lt;/&gt;
                    </button>

                    {/* Speech to Text Microphone */}
                    <div className="flex items-center space-x-1 border border-[#FFD60A]/20 bg-[#1C1A10] rounded-xl px-1.5 h-11" id="notes-dictation-control">
                      <button
                        type="button"
                        onClick={toggleSpeechRecording}
                        className={`h-8 px-2.5 text-xs font-mono rounded-lg border flex items-center space-x-1.5 cursor-pointer transition-colors active:scale-95 ${
                          isRecordingSpeech 
                            ? 'bg-[#F85149] border-[#F85149] text-[#0D1117] font-bold animate-pulse'
                            : 'bg-[#242212]/80 border-[#FFD60A]/40 hover:bg-[#242212] text-[#FFD60A]'
                        }`}
                        title="Speech to Text dictation (Continuous)"
                      >
                        <Mic size={13} />
                        <span className="text-[9px] uppercase tracking-wider font-bold">{isRecordingSpeech ? 'Listening...' : 'Voice'}</span>
                      </button>

                      <select
                        value={speechLanguage}
                        onChange={(e) => {
                          const lang = e.target.value as any;
                          setSpeechLanguage(lang);
                          onToast(`Voice language switched to ${lang === 'en-IN' ? 'Hinglish (India)' : lang === 'en-US' ? 'English (US)' : 'Hindi'}`, 'info');
                        }}
                        className="h-8 px-1.5 text-[9px] font-mono rounded-lg bg-[#0D1117] border border-[#30363D] text-[#8B949E] hover:border-[#FFD60A] hover:text-[#FFD60A] cursor-pointer transition-all focus:outline-none shrink-0"
                        title="Dictation Language"
                      >
                        <option value="en-IN">🇮🇳 Hinglish / en-IN</option>
                        <option value="en-US">🇬🇧 English / en-US</option>
                        <option value="hi-IN">🟧 Hindi / hi-IN</option>
                      </select>
                    </div>

                    {/* Backlink Helper */}
                    <button
                      onClick={() => {
                        setEditorBody(prev => prev + ' [[Note Title]]');
                        onToast('Type double brackets "[[ " to look up connection nodes!', 'info');
                      }}
                      className="h-11 px-3 text-xs font-mono rounded-xl bg-[#161B22] border border-[#30363D] hover:border-[#FFD60A] text-[#FFD60A] active:scale-95 transition-all cursor-pointer"
                      title="Connect memory link"
                    >
                      🔗 Link Node
                    </button>

                    {/* Voice Memo Recording Button */}
                    <button
                      type="button"
                      onClick={isRecordingAudio ? stopAudioRecording : startAudioRecording}
                      className={`h-11 px-3.5 text-xs font-mono rounded-xl border flex items-center space-x-1.5 cursor-pointer transition-colors active:scale-95 ${
                        isRecordingAudio 
                          ? 'bg-[#F85149] border-[#F85149] text-[#0D1117] font-bold animate-pulse'
                          : 'bg-[#1C2128] border-[#30363D] hover:border-[#FFD60A] text-[#FFD60A]'
                      }`}
                      title="Record Voice Memo (microphone)"
                    >
                      <Volume2 size={14} className={isRecordingAudio ? 'animate-bounce' : ''} />
                      <span className="text-[10px] uppercase tracking-wider font-bold">
                        {isRecordingAudio ? 'Recording...' : 'Record Memo'}
                      </span>
                    </button>

                    {/* Image Attachment Button */}
                    <label className="h-11 px-3.5 text-xs font-mono rounded-xl bg-[#161B22] border border-[#30363D] hover:border-[#FFD60A] text-[#FFD60A] active:scale-95 transition-all cursor-pointer flex items-center space-x-1.5">
                      <ImageIcon size={14} />
                      <span className="text-[10px] uppercase tracking-wider font-bold">Attach Image</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {/* Body Textarea */}
                  <div className="flex-1 lg:min-h-0 relative flex flex-col space-y-3.5 lg:overflow-y-auto overflow-visible pr-2">
                    {/* Attached Images Horizontal Row */}
                    {editorImages && editorImages.length > 0 && (
                      <div className="space-y-1.5 border-b border-[#30363D]/40 pb-2.5">
                        <span className="text-[9px] font-mono text-[#8B949E] uppercase tracking-wider block">Attached Image Canvas ({editorImages.length})</span>
                        <div className="flex space-x-3.5 overflow-x-auto no-scrollbar py-1">
                          {editorImages.map((img, idx) => (
                            <div key={idx} className="relative w-24 h-16 rounded-xl border border-[#30363D] overflow-hidden group shrink-0 shadow-lg">
                              <img src={img} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                              <button
                                type="button"
                                onClick={() => removeAttachedImage(idx)}
                                className="absolute top-1 right-1 bg-black/75 hover:bg-[#F85149] text-white p-1 rounded-full transition-colors opacity-0 group-hover:opacity-100 cursor-pointer"
                              >
                                <X size={10} />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Voice Recordings List Row */}
                    {editorVoiceNotes && editorVoiceNotes.length > 0 && (
                      <div className="space-y-2 border-b border-[#30363D]/40 pb-3">
                        <span className="text-[9px] font-mono text-[#8B949E] uppercase tracking-wider block">Recorded Audio Nodes ({editorVoiceNotes.length})</span>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          {editorVoiceNotes.map((v) => (
                            <div key={v.id} className="bg-[#1C2128] border border-[#30363D] rounded-xl p-2.5 space-y-2 relative">
                              <div className="flex justify-between items-center text-[8px] font-mono text-[#8B949E]">
                                <span>🎙️ Memo {new Date(v.createdAt).toLocaleTimeString()}</span>
                                <button
                                  type="button"
                                  onClick={() => setEditorVoiceNotes(prev => prev.filter(note => note.id !== v.id))}
                                  className="text-[#8B949E] hover:text-[#F85149] cursor-pointer"
                                  title="Delete Audio"
                                >
                                  <X size={11} />
                                </button>
                              </div>
                              <audio src={v.audioUrl} controls className="w-full h-8 opacity-90 filter invert-85 border border-[#30363D] rounded-md" />
                              <p className="text-[10px] text-[#8B949E] italic line-clamp-2 leading-normal">
                                "{v.transcription || 'No transcription parsed.'}"
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div
                      ref={editorBodyRef}
                      contentEditable
                      suppressContentEditableWarning
                      onInput={handleEditorInput}
                      onClick={handleEditorClick}
                      onMouseUp={handleSelectionChange}
                      onKeyUp={handleSelectionChange}
                      onKeyDown={handleEditorKeyDown}
                      data-placeholder="Input mind logs or structured knowledge here. Standard HTML tags are supported inline. Select text to highlight/colorize/change fonts! Type [[ to reference another note."
                      className="w-full bg-transparent border-none text-slate-200 placeholder-[#8B949E] focus:outline-none font-sans text-xs lg:text-sm leading-relaxed min-h-[300px] h-auto pb-32"
                      style={{ outline: 'none' }}
                    />

                    {/* [[ Lookup Popover */}
                    {showLinkLookup && (
                      <div className="absolute top-10 left-4 bg-[#161B22] border border-[#30363D] rounded-xl shadow-2xl max-w-[280px] w-full p-2 z-[900] space-y-1">
                        <span className="text-[10px] font-mono text-[#8B949E] block border-b border-[#30363D] pb-1 mb-1 px-1">
                          Ref Link Target:
                        </span>
                        <div className="max-h-[150px] overflow-y-auto space-y-0.5">
                          {db.notes
                            .filter(n => !n.isDeleted && n.id !== selectedNoteId && n.title.toLowerCase().includes(linkLookupQuery.toLowerCase()))
                            .map(n => (
                              <button
                                key={n.id}
                                onClick={() => insertInternalLink(n.title)}
                                className="w-full text-left text-xs px-2 py-1.5 hover:bg-[#30363D] rounded text-slate-200 truncate cursor-pointer block"
                              >
                                {n.title}
                              </button>
                            ))}
                          {db.notes.filter(n => !n.isDeleted && n.id !== selectedNoteId && n.title.toLowerCase().includes(linkLookupQuery.toLowerCase())).length === 0 && (
                            <span className="text-[10px] font-mono text-[#8B949E] block px-2 py-1">No note found</span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Sketch drawing view */}
              {activeEditorTool === 'sketch' && (
                <div className="flex flex-col space-y-3 h-full items-center">
                  <div className="flex space-x-3 items-center self-stretch justify-between bg-[#161B22] p-2 border border-[#30363D] rounded-xl text-xs font-mono">
                    <div className="flex items-center space-x-2">
                      <Paintbrush size={14} className="text-[#FFD60A]" />
                      <span>Canvas sketching</span>
                    </div>
                    <div className="flex items-center space-x-2">
                      <button
                        onClick={clearCanvas}
                        className="p-1 px-2 bg-[#1C2128] border border-[#30363D] hover:border-[#F85149] rounded hover:text-[#F85149]"
                      >
                        Clear Canvas
                      </button>
                    </div>
                  </div>
                  <div className="bg-[#0D1117] border border-[#30363D] rounded-xl p-1 overflow-hidden max-w-full">
                    <canvas
                      ref={canvasRef}
                      width={500}
                      height={320}
                      className="bg-black/80 rounded-lg cursor-crosshair touch-none"
                      onMouseDown={startDrawing}
                      onMouseMove={draw}
                      onMouseUp={stopDrawing}
                      onMouseLeave={stopDrawing}
                      onTouchStart={startDrawing}
                      onTouchMove={draw}
                      onTouchEnd={stopDrawing}
                    />
                  </div>
                  <p className="text-[10px] font-mono text-[#8B949E]">
                    Draw freehand directly using your mouse/trackpad or touch screens. Auto-embeds in notes.
                  </p>
                </div>
              )}

              {/* Mind map node building view */}
              {activeEditorTool === 'mindmap' && (
                <div className="space-y-4 h-full flex flex-col justify-between animate-fade-in">
                  <div className="flex justify-between items-center pb-2 border-b border-[#30363D]">
                    <span className="text-xs font-mono text-[#8B949E]">Interactive Cognitive Map</span>
                    {editorMindMap.nodes.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setEditorMindMap({ nodes: [{ id: 'node-root', label: editorTitle || 'Central Hub', color: '#FFD60A', size: 'large' }] })}
                        className="text-xs text-[#FFD60A] hover:underline font-mono"
                      >
                        Initialize Root Node
                      </button>
                    )}
                  </div>
                  
                  <div className="flex-1 min-h-0">
                    <MindMapCanvas 
                      nodes={editorMindMap.nodes}
                      onChange={(newNodes) => setEditorMindMap({ nodes: newNodes })}
                      onToast={onToast}
                    />
                  </div>
                </div>
              )}

              {/* Dynamic inline chart creator */}
              {activeEditorTool === 'chart' && (
                <div className="space-y-4 h-full flex flex-col justify-between animate-fade-in">
                  <div className="flex flex-col gap-2 pb-3 border-b border-[#30363D]">
                    <span className="text-xs font-mono text-[#8B949E]">Inline Visual Metrics</span>
                    <div className="flex items-center gap-2 mt-1">
                      <input
                        type="text"
                        placeholder="Label (e.g. Mon, Jan)..."
                        value={newChartLabel}
                        onChange={(e) => setNewChartLabel(e.target.value)}
                        className="bg-[#1C2128] border border-[#30363D] text-xs text-slate-100 rounded-lg px-2 py-1.5 focus:outline-none focus:border-[#FFD60A] placeholder-[#8B949E] font-sans flex-1 min-w-[80px]"
                      />
                      <input
                        type="number"
                        placeholder="Value..."
                        value={newChartValue}
                        onChange={(e) => setNewChartValue(e.target.value)}
                        className="bg-[#1C2128] border border-[#30363D] text-xs text-slate-100 rounded-lg px-2 py-1.5 focus:outline-none focus:border-[#FFD60A] placeholder-[#8B949E] font-sans w-16"
                      />
                      <button
                        onClick={() => {
                          if (!newChartLabel.trim() || !newChartValue.trim()) return;
                          const val = parseFloat(newChartValue);
                          if (isNaN(val)) return;
                          const label = newChartLabel.trim();
                          
                          addChartDataPoint(label, newChartValue);
                          setNewChartLabel('');
                          setNewChartValue('');
                          onToast(`Added metric node: ${label}`, 'success');
                        }}
                        className="px-2.5 py-1.5 bg-[#FFD60A]/20 text-[#FFD60A] font-mono text-xs hover:bg-[#FFD60A]/30 rounded-lg border border-[#FFD60A]/30 cursor-pointer shrink-0 font-bold"
                      >
                        + Add
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-3">
                    {!editorChart || editorChart.data.length === 0 ? (
                      <p className="text-center text-xs font-mono text-[#8B949E] py-12">
                        No inline visual metric configurations established.
                      </p>
                    ) : (
                      <div className="space-y-4">
                        <div className="bg-[#161B22] border border-[#30363D] p-4 rounded-xl space-y-2">
                          <span className="text-xs font-bold text-slate-200 block font-mono">SVG Preview Graph</span>
                          <CognitiveChart data={editorChart.data} type="area" color="#FFD60A" />
                        </div>

                        {/* List items to manage */}
                        <div className="space-y-2 max-h-[140px] overflow-y-auto pr-1">
                          {editorChart.data.map((dp, idx) => (
                            <div key={idx} className="flex justify-between items-center bg-[#161B22]/50 border border-[#30363D] rounded-lg p-2 text-xs">
                              <span className="font-mono text-slate-300">{dp.label} : <strong>{dp.value}</strong></span>
                              <button
                                onClick={() => setEditorChart(prev => prev ? {
                                  ...prev,
                                  data: prev.data.filter((_, i) => i !== idx)
                                } : undefined)}
                                className="text-[10px] text-[#F85149] hover:underline cursor-pointer font-mono"
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Sub-notes recursive editing view */}
              {activeEditorTool === 'subnotes' && (
                <div className="space-y-4 h-full flex flex-col justify-between animate-fade-in">
                  <div className="flex flex-col gap-2 pb-3 border-b border-[#30363D]">
                    <span className="text-xs font-mono text-[#8B949E]">Nested Sub-Thoughts (Max 3 levels)</span>
                    <div className="flex items-center gap-2 mt-1">
                      <input
                        type="text"
                        placeholder="Sub-note heading/title..."
                        value={newSubNoteTitle}
                        onChange={(e) => setNewSubNoteTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (newSubNoteTitle.trim()) {
                              const title = newSubNoteTitle.trim();
                              addSubNoteItem(title);
                              setNewSubNoteTitle('');
                              onToast(`Added sub-note: "${title}"`, 'success');
                            }
                          }
                        }}
                        className="bg-[#1C2128] border border-[#30363D] text-xs text-slate-100 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#FFD60A] placeholder-[#8B949E] font-sans flex-1"
                      />
                      <button
                        onClick={() => {
                          if (newSubNoteTitle.trim()) {
                            const title = newSubNoteTitle.trim();
                            addSubNoteItem(title);
                            setNewSubNoteTitle('');
                            onToast(`Added sub-note: "${title}"`, 'success');
                          }
                        }}
                        className="px-2.5 py-1.5 bg-[#FFD60A]/20 text-[#FFD60A] font-mono text-xs hover:bg-[#FFD60A]/30 rounded-lg border border-[#FFD60A]/30 cursor-pointer shrink-0 font-bold"
                      >
                        + Add Sub-note
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                    {editorSubnotes.length === 0 ? (
                      <p className="text-center text-xs font-mono text-[#8B949E] py-12">
                        No nested sub-thoughts established.
                      </p>
                    ) : (
                      editorSubnotes.map((sub, idx) => (
                        <div key={sub.id} className="bg-[#161B22] border border-[#30363D] p-3 rounded-xl space-y-2">
                          <div className="flex justify-between items-center">
                            <input
                              type="text"
                              value={sub.title}
                              onChange={(e) => {
                                const newSubTitle = e.target.value;
                                setEditorSubnotes(prev => prev.map(s => s.id === sub.id ? { ...s, title: newSubTitle } : s));
                              }}
                              className="bg-transparent border-b border-transparent focus:border-[#30363D] text-xs font-bold text-slate-200 focus:outline-none"
                            />
                            <button
                              onClick={() => setEditorSubnotes(prev => prev.filter(s => s.id !== sub.id))}
                              className="text-[10px] text-[#F85149] hover:underline font-mono"
                            >
                              Cut
                            </button>
                          </div>
                          <textarea
                            value={sub.body}
                            onChange={(e) => {
                              const newSubBody = e.target.value;
                              setEditorSubnotes(prev => prev.map(s => s.id === sub.id ? { ...s, body: newSubBody } : s));
                            }}
                            className="w-full bg-[#1C2128] border border-[#30363D] rounded-lg p-2 text-xs text-slate-300 focus:outline-none focus:border-[#FFD60A] h-12 resize-none"
                          />
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Review/Preview rich page view */}
              {activeEditorTool === 'preview' && (
                <div className="space-y-4 animate-fade-in text-slate-200">
                  <div className="border-b border-[#30363D] pb-3">
                    <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-widest block mb-1">
                      Cognitive Preview Page
                    </span>
                    <h2 className="text-xl font-bold text-slate-100">{editorTitle || 'Untitled Note'}</h2>
                  </div>

                  {/* Body HTML */}
                  <div 
                    className="prose prose-invert max-w-none text-sm text-slate-300 leading-relaxed space-y-3"
                    dangerouslySetInnerHTML={{ __html: editorBody }}
                    onClick={(e) => {
                      const target = e.target as HTMLElement;
                      if (target && target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'checkbox') {
                        const checkbox = target as HTMLInputElement;
                        if (checkbox.checked) {
                          checkbox.setAttribute('checked', 'checked');
                        } else {
                          checkbox.removeAttribute('checked');
                        }
                        
                        // We need to update both editorBody state and save the updated HTML back
                        const newHtml = e.currentTarget.innerHTML;
                        setEditorBody(newHtml);
                        pushHistory(newHtml);
                      }
                    }}
                  />

                  {/* Drawing overlay */}
                  {editorSketch && (
                    <div className="bg-[#161B22] border border-[#30363D] rounded-xl p-3.5 space-y-2.5 mt-4">
                      <span className="text-[10px] font-mono text-[#8B949E] block">Emanated Freehand Drawing</span>
                      <img src={editorSketch} alt="Canvas drawing" className="max-h-[220px] rounded-lg bg-black" />
                    </div>
                  )}

                  {/* Inline visual chart preview */}
                  {editorChart && editorChart.data.length > 0 && (
                    <div className="bg-[#161B22] border border-[#30363D] rounded-xl p-4 mt-4 space-y-3">
                      <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block">
                        {editorChart.title}
                      </span>
                      <CognitiveChart data={editorChart.data} type="area" color="#FFD60A" />
                    </div>
                  )}

                  {/* Mind map tree rendering */}
                  {editorMindMap.nodes.length > 0 && (
                    <div className="bg-[#161B22] border border-[#30363D] rounded-xl p-4 mt-4 space-y-3">
                      <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block">
                        Mind Map Connections
                      </span>
                      <MindMapCanvas 
                        nodes={editorMindMap.nodes}
                        onChange={(newNodes) => setEditorMindMap({ nodes: newNodes })}
                        onToast={onToast}
                      />
                    </div>
                  )}

                  {/* Preview Attached Images */}
                  {editorImages && editorImages.length > 0 && (
                    <div className="bg-[#161B22] border border-[#30363D] rounded-xl p-4 mt-4 space-y-3">
                      <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block">
                        Attached Images
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                        {editorImages.map((img, i) => (
                          <div key={i} className="relative aspect-video rounded-lg overflow-hidden border border-[#30363D] shadow-md">
                            <img src={img} alt="Attached asset" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Preview Voice Notes */}
                  {editorVoiceNotes && editorVoiceNotes.length > 0 && (
                    <div className="bg-[#161B22] border border-[#30363D] rounded-xl p-4 mt-4 space-y-3">
                      <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block">
                        Recorded Voice Memos
                      </span>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        {editorVoiceNotes.map((v) => (
                          <div key={v.id} className="bg-[#1C2128] border border-[#30363D] rounded-xl p-3 space-y-2.5">
                            <div className="text-[8px] font-mono text-[#8B949E]">
                              🎙️ Memo {new Date(v.createdAt).toLocaleDateString()} at {new Date(v.createdAt).toLocaleTimeString()}
                            </div>
                            <audio src={v.audioUrl} controls className="w-full h-8 opacity-90 filter invert-85 border border-[#30363D] rounded-md" />
                            <p className="text-[11px] text-[#8B949E] italic leading-normal">
                              "{v.transcription || 'No transcription parsed.'}"
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Backlink checker */}
                  <div className="border-t border-[#30363D] pt-4 mt-6">
                    <span className="text-[10px] font-mono text-[#8B949E] uppercase block mb-2">Backlinks & Network</span>
                    <div className="space-y-1.5">
                      {db.connections.filter(c => c.targetNoteId === selectedNoteId || c.sourceNoteId === selectedNoteId).length === 0 ? (
                        <p className="text-xs text-[#8B949E] font-mono">No network connections established.</p>
                      ) : (
                        db.connections
                          .filter(c => c.targetNoteId === selectedNoteId || c.sourceNoteId === selectedNoteId)
                          .map(c => {
                            const otherId = c.sourceNoteId === selectedNoteId ? c.targetNoteId : c.sourceNoteId;
                            const otherNote = db.notes.find(n => n.id === otherId);
                            if (!otherNote) return null;
                            return (
                              <button
                                key={c.id}
                                onClick={() => setSelectedNoteId(otherNote.id)}
                                className="inline-flex items-center space-x-1 bg-[#161B22] border border-[#30363D] hover:border-[#FFD60A] px-2.5 py-1 rounded-lg text-xs text-[#FFD60A] cursor-pointer mr-2 mb-2"
                              >
                                <span>🔗</span>
                                <span>{otherNote.title}</span>
                              </button>
                            );
                          })
                      )}
                    </div>
                  </div>
                </div>
              )}

            </div>

            {/* Editor stats bar */}
            <div className="flex justify-between items-center text-[10px] font-mono text-[#8B949E] pt-2 border-t border-[#30363D]">
              <span>Reading Time: {readingTime} min ({wordCount} words)</span>
              <span>Last Sync Saved: {new Date(db.notes.find(n => n.id === selectedNoteId)?.updatedAt || '').toLocaleTimeString()}</span>
            </div>

          </div>
        )}

      </div>

      {/* Category Creation / Editing Modal Popup */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-[1000] animate-fade-in">
          <div className="bg-[#161B22] border border-[#30363D] rounded-2xl w-full max-w-md p-5 shadow-2xl relative">
            <h3 className="font-bold text-slate-100 text-lg mb-2 flex items-center gap-2">
              {editingCategory ? (
                <>
                  <Edit3 size={20} className="text-[#FFD60A]" /> Update Knowledge Shelf
                </>
              ) : (
                <>
                  <FolderPlus size={20} className="text-[#FFD60A]" /> New Knowledge Shelf
                </>
              )}
            </h3>
            <p className="text-xs text-[#8B949E] mb-4">
              {editingCategory 
                ? 'Update titles, cover emojis, and descriptive summaries of your shelf.'
                : 'Organize structural frameworks by setting categories and nested structures.'}
            </p>
            <form onSubmit={handleAddCategory} className="space-y-4">
              <div>
                <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Emoji Cover</label>
                <div className="flex space-x-2">
                  {['📁', '🚀', '🌱', '💡', '🧪', '🧘', '⚙️', '📖'].map(emo => (
                    <button
                      key={emo}
                      type="button"
                      onClick={() => setNewCatEmoji(emo)}
                      className={`w-10 h-10 rounded-xl text-xl flex items-center justify-center border transition-all ${newCatEmoji === emo ? 'bg-[#242212] border-[#FFD60A]' : 'bg-[#1C2128] border-[#30363D] hover:border-[#8B949E]'}`}
                    >
                      {emo}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Shelf Name</label>
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="e.g., Deep Learning, Core Logic"
                  className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A]"
                  required
                />
              </div>

              {/* Only show parent nesting if not editing or editing non-parent categories to avoid circular dependencies */}
              {(!editingCategory || !db.categories.some(c => c.parentId === editingCategory.id)) && (
                <div>
                  <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Nesting Parent Category (Optional)</label>
                  <select
                    value={newCatParentId}
                    onChange={(e) => setNewCatParentId(e.target.value)}
                    className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none"
                  >
                    <option value="">None - Root Level</option>
                    {db.categories
                      .filter(c => !c.parentId && (!editingCategory || c.id !== editingCategory.id))
                      .map(c => (
                        <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>
                      ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-mono text-[#8B949E] uppercase mb-1">Description</label>
                <textarea
                  value={newCatDesc}
                  onChange={(e) => setNewCatDesc(e.target.value)}
                  placeholder="Conceptual summary of this structural shelf..."
                  rows={2}
                  className="w-full bg-[#1C2128] border border-[#30363D] rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-[#FFD60A] resize-none"
                />
              </div>

              <div className="flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsCategoryModalOpen(false);
                    setNewCatName('');
                    setNewCatDesc('');
                    setNewCatEmoji('📁');
                    setNewCatParentId('');
                    setEditingCategory(null);
                  }}
                  className="px-4 py-2 bg-transparent text-xs font-mono text-[#8B949E] hover:text-slate-200 hover:bg-[#30363D] rounded-lg border border-[#30363D] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#FFD60A] text-xs font-mono text-[#0D1117] font-bold hover:bg-[#FFD60A]/90 rounded-lg transition-colors cursor-pointer"
                >
                  {editingCategory ? 'Update Shelf' : 'Create Shelf'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
