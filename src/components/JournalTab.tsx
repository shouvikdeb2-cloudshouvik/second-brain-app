import React, { useState, useEffect, useRef } from 'react';
import { JournalEntry, SubNote, MindMap, InlineChart } from '../types';
import { DatabaseState } from '../utils/storage';
import MindMapCanvas from './MindMapCanvas';
import CognitiveChart from './CognitiveChart';
import { 
  Smile, Frown, Meh, SmilePlus, Sparkles, BookOpen, ChevronLeft, ChevronRight, 
  Calendar, Award, Activity, Edit3, Trash2, Check, BarChart2, TrendingUp, Zap,
  Mic, Palette, Paintbrush, Map, BarChart, Eye, Layout, X, Plus, Copy, CheckSquare,
  Image as ImageIcon, Volume2, Undo, Redo
} from 'lucide-react';

interface JournalTabProps {
  db: DatabaseState;
  setDb: React.Dispatch<React.SetStateAction<DatabaseState>>;
  journalDate: string;
  setJournalDate: (date: string) => void;
  onToast: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

const MOODS = [
  { key: 'sad', emoji: '😢', label: 'Sad', color: '#F85149' },
  { key: 'neutral', emoji: '😐', label: 'Neutral', color: '#8B949E' },
  { key: 'good', emoji: '🙂', label: 'Good', color: '#FFD60A' },
  { key: 'happy', emoji: '😊', label: 'Happy', color: '#D29922' },
  { key: 'amazing', emoji: '🤩', label: 'Amazing', color: '#3FB950' }
] as const;

export default function JournalTab({
  db,
  setDb,
  journalDate,
  setJournalDate,
  onToast
}: JournalTabProps) {
  // Local state for current entry editing
  const [entryTitle, setEntryTitle] = useState('');
  const [entryBody, setEntryBody] = useState('');
  const [entryMood, setEntryMood] = useState<JournalEntry['mood']>('good');
  const [entryKeyPoints, setEntryKeyPoints] = useState<string[]>(['']);
  const [entryLearning, setEntryLearning] = useState('');
  const [viewMode, setViewMode] = useState<'editor' | 'reports'>('editor');
  const [isDeletingEntry, setIsDeletingEntry] = useState(false);

  // Parity states with Notes Tab
  const [activeEditorTool, setActiveEditorTool] = useState<'text' | 'sketch' | 'mindmap' | 'chart' | 'subnotes' | 'preview'>('text');
  
  const [entryImages, setEntryImages] = useState<string[]>([]);
  const [entryVoiceNotes, setEntryVoiceNotes] = useState<{ id: string; audioUrl: string; transcription?: string; createdAt: string }[]>([]);
  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number; text: string } | null>(null);

  // Sketch/Canvas drawing states
  const [entrySketch, setEntrySketch] = useState<string>('');
  const [isDrawing, setIsDrawing] = useState(false);
  const [brushColor, setBrushColor] = useState('#FFD60A');
  const [brushSize, setBrushSize] = useState(3);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Mind map state
  const [entryMindMap, setEntryMindMap] = useState<MindMap>({ nodes: [] });
  const [newMindNodeText, setNewMindNodeText] = useState('');
  const [selectedMindNodeId, setSelectedMindNodeId] = useState<string | null>(null);

  // Charts metrics state
  const [entryChart, setEntryChart] = useState<InlineChart | undefined>(undefined);
  const [newMetricLabel, setNewMetricLabel] = useState('');
  const [newMetricValue, setNewMetricValue] = useState('');
  const [newMetricTitle, setNewMetricTitle] = useState('Daily Reflection Tracker');

  // Sub-notes state
  const [entrySubnotes, setEntrySubnotes] = useState<SubNote[]>([]);

  // Speech and Audio recording states
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const [isRecordingSpeech, setIsRecordingSpeech] = useState(false);
  const [speechLanguage, setSpeechLanguage] = useState<'en-IN' | 'en-US' | 'hi-IN'>('en-IN');
  const speechRecognitionRef = useRef<any>(null);
  const reflectionBodyRef = useRef<HTMLDivElement | null>(null);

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

      setEntryBody(previousHtml);
      if (reflectionBodyRef.current) {
        reflectionBodyRef.current.innerHTML = previousHtml;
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

      setEntryBody(nextHtml);
      if (reflectionBodyRef.current) {
        reflectionBodyRef.current.innerHTML = nextHtml;
      }

      setCanUndo(true);
      setCanRedo(newIndex < historyLen - 1);
      onToast('Restored next typed state.', 'info');
    }
  };

  const handleEditorInputWithHistory = (html: string) => {
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    const now = Date.now();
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

  // Helper to handle date changes securely without losing changes
  const handleDateSelection = (newDate: string) => {
    if (hasUnsavedChangesRef.current) {
      saveJournalEntry(true);
    }
    setJournalDate(newDate);
  };

  // Load entry if it exists for target date
  useEffect(() => {
    isInitialLoadRef.current = true;
    hasUnsavedChangesRef.current = false;
    setSaveStatus('saved');
    setIsDeletingEntry(false);

    const existing = db.journals.find(j => j.date === journalDate);
    if (existing) {
      setEntryTitle(existing.title || '');
      setEntryBody(existing.body || '');
      if (reflectionBodyRef.current) {
        reflectionBodyRef.current.innerHTML = existing.body || '';
      }
      setEntryMood(existing.mood || 'good');
      setEntryKeyPoints(existing.keyPoints && existing.keyPoints.length > 0 ? existing.keyPoints : ['']);
      setEntryLearning(existing.learnings || '');
      setEntryImages(existing.images || []);
      setEntryVoiceNotes(existing.voiceNotes || []);
      setEntrySketch(existing.sketchData || '');
      setEntryMindMap(existing.mindMap || { nodes: [] });
      setEntryChart(existing.inlineChart);
      setEntrySubnotes(existing.subNotes || []);
      setActiveEditorTool('text');

      // Initialize history stack
      historyRef.current = [existing.body || ''];
      historyIndexRef.current = 0;
      setCanUndo(false);
      setCanRedo(false);
    } else {
      // Clear fields to prompt creation
      setEntryTitle('');
      setEntryBody('');
      if (reflectionBodyRef.current) {
        reflectionBodyRef.current.innerHTML = '';
      }
      setEntryMood('good');
      setEntryKeyPoints(['']);
      setEntryLearning('');
      setEntryImages([]);
      setEntryVoiceNotes([]);
      setEntrySketch('');
      setEntryMindMap({ nodes: [] });
      setEntryChart(undefined);
      setEntrySubnotes([]);
      setActiveEditorTool('text');

      // Initialize blank history stack
      historyRef.current = [''];
      historyIndexRef.current = 0;
      setCanUndo(false);
      setCanRedo(false);
    }

    // After states are set, enable auto-save to listen to subsequent keystrokes / edits
    const timer = setTimeout(() => {
      isInitialLoadRef.current = false;
    }, 100);
    return () => clearTimeout(timer);
  }, [journalDate]);

  // Trigger auto-save whenever any content changes (with 800ms debounce for typing smoothness)
  useEffect(() => {
    if (isInitialLoadRef.current || activeEditorTool === 'preview') return;

    // Check if the current entry has some actual content to avoid saving completely blank entries
    const liveBody = reflectionBodyRef.current ? reflectionBodyRef.current.innerHTML : entryBody;
    const isBlank = (!liveBody.trim() || liveBody === '<br>') && !entryTitle.trim() && !entryLearning.trim();
    if (isBlank) return;

    // Mark as having unsaved changes and set status to saving
    hasUnsavedChangesRef.current = true;
    setSaveStatus('saving');

    const delayDebounceFn = setTimeout(() => {
      saveJournalEntry(true); // silent auto-save
      hasUnsavedChangesRef.current = false;
      setSaveStatus('saved');
    }, 800);

    return () => clearTimeout(delayDebounceFn);
  }, [
    journalDate,
    entryTitle,
    entryBody,
    entryMood,
    entryKeyPoints,
    entryLearning,
    entryImages,
    entryVoiceNotes,
    entrySketch,
    entryMindMap,
    entryChart,
    entrySubnotes
  ]);

  // Clean-up hook to save journal entries on tab or component unmounts
  useEffect(() => {
    return () => {
      if (hasUnsavedChangesRef.current) {
        saveJournalEntry(true);
      }
    };
  }, [journalDate, entryTitle, entryBody, entryMood, entryKeyPoints, entryLearning, entryImages, entryVoiceNotes, entrySketch, entryMindMap, entryChart, entrySubnotes]);

  // Save/Create current journal entry
  const saveJournalEntry = (silent = false) => {
    const liveBody = reflectionBodyRef.current ? reflectionBodyRef.current.innerHTML : entryBody;
    if (!liveBody.trim() || liveBody === '<br>') {
      if (!silent) {
        onToast('Journal content body is required!', 'warning');
      }
      return;
    }

    const filteredKeyPoints = entryKeyPoints.map(kp => kp.trim()).filter(Boolean);

    setDb(prev => {
      const existingIdx = prev.journals.findIndex(j => j.date === journalDate);
      const entryId = existingIdx !== -1 ? prev.journals[existingIdx].id : 'j-' + Date.now();
      const updatedEntry: JournalEntry = {
        id: entryId,
        date: journalDate,
        mood: entryMood,
        title: entryTitle.trim() || 'Daily Reflection',
        body: liveBody,
        keyPoints: filteredKeyPoints,
        learnings: entryLearning.trim(),
        images: entryImages,
        voiceNotes: entryVoiceNotes,
        sketchData: entrySketch,
        mindMap: entryMindMap,
        inlineChart: entryChart,
        subNotes: entrySubnotes,
        createdAt: existingIdx !== -1 ? prev.journals[existingIdx].createdAt : new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      let newJournals = [...prev.journals];
      
      // If journal has learning, also push to Spaced Repetition queue!
      let newReviews = [...prev.reviewItems];
      if (entryLearning.trim()) {
        const hasReview = prev.reviewItems.some(r => r.sourceId === entryId);
        if (!hasReview) {
          newReviews.push({
            id: 'rev-' + Date.now(),
            sourceType: 'journal_learning',
            sourceId: entryId,
            contentPreview: entryLearning.trim().substring(0, 100),
            nextReviewDate: new Date().toISOString().split('T')[0],
            intervalDays: 1,
            createdAt: new Date().toISOString()
          });
        }
      }

      if (existingIdx !== -1) {
        newJournals[existingIdx] = updatedEntry;
      } else {
        newJournals.push(updatedEntry);
      }

      return {
        ...prev,
        journals: newJournals,
        reviewItems: newReviews
      };
    });

    if (!silent) {
      onToast('Daily mental snapshot preserved!', 'success');
    }
  };

  const deleteJournalEntry = () => {
    const existing = db.journals.find(j => j.date === journalDate);
    
    setEntryTitle('');
    setEntryBody('');
    if (reflectionBodyRef.current) {
      reflectionBodyRef.current.innerHTML = '';
    }
    setEntryMood('good');
    setEntryKeyPoints(['']);
    setEntryLearning('');
    setEntryImages([]);
    setEntryVoiceNotes([]);
    setEntrySketch('');
    setEntryMindMap({ nodes: [] });
    setEntryChart(undefined);
    setEntrySubnotes([]);
    setActiveEditorTool('text');
    
    hasUnsavedChangesRef.current = false;
    isInitialLoadRef.current = true;
    setTimeout(() => {
      isInitialLoadRef.current = false;
    }, 150);

    setIsDeletingEntry(false);

    if (existing) {
      setDb(prev => {
        const newJournals = prev.journals.filter(j => j.date !== journalDate);
        const newReviews = prev.reviewItems.filter(r => r.sourceId !== existing.id);
        return {
          ...prev,
          journals: newJournals,
          reviewItems: newReviews
        };
      });
      onToast('Reflection entry deleted.', 'warning');
    } else {
      onToast('Reflection draft cleared.', 'warning');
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
            "Analytical insight: Reflection sequence capturing mental breakthroughs.",
            "Reflecting on personal goals and cognitive state index optimization.",
            "Idea: Simplify the cognitive loop to reinforce clarity and mental wellness."
          ];
          const randomTranscript = simulatedTranscripts[Math.floor(Math.random() * simulatedTranscripts.length)];

          const newVoiceNote = {
            id: 'voice-' + Date.now(),
            audioUrl: base64Audio,
            transcription: randomTranscript,
            createdAt: new Date().toISOString()
          };

          setEntryVoiceNotes(prev => [...prev, newVoiceNote]);
          onToast('Journal voice memo recorded & saved!', 'success');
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
      setEntryImages(prev => [...prev, base64]);
      onToast('Image attached to reflection!', 'success');
    };
    reader.readAsDataURL(file);
  };

  const removeAttachedImage = (indexToRemove: number) => {
    setEntryImages(prev => prev.filter((_, idx) => idx !== indexToRemove));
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
        const editor = reflectionBodyRef.current;
        if (editor && editor.contains(range.commonAncestorContainer)) {
          setSelectionRange({ start: 0, end: text.length, text });
          savedRangeRef.current = range.cloneRange();
          return;
        }
      }
    }
    // Only clear if the selection actually collapses and we are not touching styling buttons
    const activeEl = document.activeElement;
    if (activeEl && (activeEl.closest('#journal-editor-touch-deck') || activeEl.closest('#selection-style-deck-top') || activeEl.closest('#font-family-dropdown-panel'))) {
      return;
    }
    setSelectionRange(null);
  };

  const applySelectedTextStyle = (styleType: 'color' | 'highlight' | 'font', value: string) => {
    const selection = window.getSelection();
    const editor = reflectionBodyRef.current;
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
      setEntryBody(newHtml);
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
    const editor = reflectionBodyRef.current;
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
      setEntryBody(newHtml);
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
    const editor = reflectionBodyRef.current;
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
    setEntryBody(newHtml);
    pushHistory(newHtml);
  };

  const insertCheckboxElement = () => {
    const editor = reflectionBodyRef.current;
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
    setEntryBody(newHtml);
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
      setEntryBody(newHtml);
      pushHistory(newHtml);
    }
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

          const editor = reflectionBodyRef.current;
          if (editor) {
            const inner = editor.innerHTML;
            setEntryBody(inner);
            pushHistory(inner);
          }
        }
      }
    }
  };

  const applyFormatCommand = (tag: string, placeholderText: string) => {
    const selection = window.getSelection();
    const editor = reflectionBodyRef.current;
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

          setEntryBody(editor.innerHTML);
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
        setEntryBody(editor.innerHTML);
        return;
      }
    }
    
    editor.innerHTML += htmlToInsert;
    setEntryBody(editor.innerHTML);
  };

  const handleEditorInput = (e: React.FormEvent<HTMLDivElement>) => {
    const html = e.currentTarget.innerHTML;
    setEntryBody(html);
    handleEditorInputWithHistory(html);
  };

  // Speech to Text Dictator fallback/simulation
  const toggleSpeechRecording = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      // Simulate speech to text transcription
      setIsRecordingSpeech(true);
      onToast('Speech dictation simulated (browser compatibility mode)...', 'info');
      setTimeout(() => {
        let simulatedText = ' [Hinglish: Journal entry update ho gayi hai with high focus levels.]';
        if (speechLanguage === 'en-US') {
          simulatedText = ' [English: Journal entry updated with high focus levels.]';
        } else if (speechLanguage === 'hi-IN') {
          simulatedText = ' [Hindi: जर्नल प्रविष्टि पूर्ण रूप से अपडेट हो गई है।]';
        }

        if (reflectionBodyRef.current) {
          const currentHTML = reflectionBodyRef.current.innerHTML.trim();
          const separator = currentHTML && !currentHTML.endsWith('<br>') && !currentHTML.endsWith('&nbsp;') ? ' ' : '';
          reflectionBodyRef.current.innerHTML = currentHTML + separator + simulatedText;
          setEntryBody(reflectionBodyRef.current.innerHTML);
        } else {
          setEntryBody(prev => {
            const separator = prev.trim() ? ' ' : '';
            return prev.trim() + separator + simulatedText;
          });
        }
        setIsRecordingSpeech(false);
        onToast('Simulated transcription merged!', 'success');
      }, 2500);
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
        if (reflectionBodyRef.current) {
          const currentHTML = reflectionBodyRef.current.innerHTML.trim();
          const separator = currentHTML && !currentHTML.endsWith('<br>') && !currentHTML.endsWith('&nbsp;') ? ' ' : '';
          reflectionBodyRef.current.innerHTML = currentHTML + separator + textToAppend;
          setEntryBody(reflectionBodyRef.current.innerHTML);
        } else {
          setEntryBody(prev => {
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

  // --- Drawing sketch pad callbacks ---
  useEffect(() => {
    if (activeEditorTool === 'sketch' && canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = brushColor;
        ctx.lineWidth = brushSize;
        
        // Load existing sketch if present
        if (entrySketch) {
          const img = new Image();
          img.onload = () => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0);
          };
          img.src = entrySketch;
        } else {
          ctx.fillStyle = '#0D1117';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
      }
    }
  }, [activeEditorTool, entrySketch, brushColor, brushSize]);

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const ctx = canvasRef.current.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
      setIsDrawing(true);
    }
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const ctx = canvasRef.current.getContext('2d');
    if (ctx) {
      ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
      ctx.stroke();
    }
  };

  const stopDrawing = () => {
    if (isDrawing && canvasRef.current) {
      setIsDrawing(false);
      const dataUrl = canvasRef.current.toDataURL();
      setEntrySketch(dataUrl);
    }
  };

  const clearCanvas = () => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0D1117';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      setEntrySketch('');
      onToast('Sketch pad cleared!', 'info');
    }
  };

  // --- Mind Map Helpers ---
  const addMindNode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMindNodeText.trim()) return;

    const newNode = {
      id: 'node-' + Date.now(),
      label: newMindNodeText.trim(),
      parentId: selectedMindNodeId || undefined
    };

    setEntryMindMap(prev => ({
      nodes: [...prev.nodes, newNode]
    }));
    setNewMindNodeText('');
    onToast('Mind Map connected Node added!', 'success');
  };

  const removeMindNode = (id: string) => {
    setEntryMindMap(prev => ({
      nodes: prev.nodes.filter(n => n.id !== id && n.parentId !== id)
    }));
    if (selectedMindNodeId === id) {
      setSelectedMindNodeId(null);
    }
    onToast('Mind Map Node severed.', 'info');
  };

  // --- Inline Chart Metrics Helpers ---
  const initChart = () => {
    setEntryChart({
      type: 'bar',
      title: newMetricTitle,
      data: []
    });
    onToast('Reflection chart telemetry active!', 'success');
  };

  const addMetric = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMetricLabel.trim() || !newMetricValue || !entryChart) return;

    const numVal = parseFloat(newMetricValue);
    if (isNaN(numVal)) {
      onToast('Metric value must be numerical!', 'warning');
      return;
    }

    setEntryChart(prev => {
      if (!prev) return undefined;
      return {
        ...prev,
        title: newMetricTitle,
        data: [...prev.data, { label: newMetricLabel.trim(), value: numVal }]
      };
    });
    setNewMetricLabel('');
    setNewMetricValue('');
  };

  // --- Sub-thoughts nested lists ---
  const addSubNoteItem = () => {
    const newItem = {
      id: 'sub-' + Date.now(),
      title: 'Structural Sub-Note',
      body: ''
    };
    setEntrySubnotes(prev => [...prev, newItem]);
    onToast('Recursive sub-thought added.', 'success');
  };

  // Add key point bullet line
  const handleAddKeyPoint = () => {
    setEntryKeyPoints(prev => [...prev, '']);
  };

  // Change individual key point
  const handleKeyPointChange = (val: string, idx: number) => {
    setEntryKeyPoints(prev => prev.map((item, i) => i === idx ? val : item));
  };

  // Date shifting
  const shiftDate = (days: number) => {
    const cur = new Date(journalDate);
    cur.setDate(cur.getDate() + days);
    handleDateSelection(cur.toISOString().split('T')[0]);
  };

  // Metrics calculating
  const streakCalc = () => {
    const dates = db.journals.map(j => j.date).sort();
    if (dates.length === 0) return { current: 0, longest: 0 };
    
    let current = 0;
    let longest = 0;
    let running = 0;
    
    const todayStr = new Date().toISOString().split('T')[0];
    const yesterdayStr = new Date(Date.now() - 86400000).toISOString().split('T')[0];
    
    // Sort ascending
    const sorted = Array.from(new Set(dates)).sort();
    
    if (!sorted.includes(todayStr) && !sorted.includes(yesterdayStr)) {
      current = 0;
    } else {
      let checkStr = sorted.includes(todayStr) ? todayStr : yesterdayStr;
      let checkIdx = sorted.indexOf(checkStr);
      while (checkIdx !== -1) {
        current++;
        const prev = new Date(new Date(checkStr).getTime() - 86400000).toISOString().split('T')[0];
        checkStr = prev;
        checkIdx = sorted.indexOf(checkStr);
      }
    }

    // Longest streak
    for (let i = 0; i < sorted.length; i++) {
      if (i === 0) {
        running = 1;
      } else {
        const d1 = new Date(sorted[i - 1]);
        const d2 = new Date(sorted[i]);
        const diff = d2.getTime() - d1.getTime();
        if (diff <= 86400000 + 1000) { // accounting for leap seconds / DST
          running++;
        } else {
          running = 1;
        }
      }
      longest = Math.max(longest, running);
    }

    return { current, longest: Math.max(longest, current) };
  };

  const streaks = streakCalc();

  // Completion stats
  const totalLogs = db.journals.length;
  const currentMonthNum = new Date().getMonth();
  const currentYear = new Date().getFullYear();
  
  const currentMonthLogs = db.journals.filter(j => {
    const d = new Date(j.date);
    return d.getMonth() === currentMonthNum && d.getFullYear() === currentYear;
  }).length;

  const daysInMonth = new Date(currentYear, currentMonthNum + 1, 0).getDate();
  const completionPercentage = Math.round((currentMonthLogs / daysInMonth) * 100);

  // Mood Stats counts
  const moodCounts = db.journals.reduce((acc, curr) => {
    acc[curr.mood] = (acc[curr.mood] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <div className="space-y-6 pb-24 animate-fade-in" id="journal-tab-container">
      
      {/* Top Selector Panel */}
      <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-4 flex flex-col sm:flex-row justify-between items-center gap-4">
        <div className="flex items-center space-x-1">
          <button 
            onClick={() => setViewMode('editor')}
            className={`px-4 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer ${viewMode === 'editor' ? 'bg-[#242212] text-[#FFD60A] border border-[#FFD60A]/30' : 'text-[#8B949E] hover:text-slate-100'}`}
          >
            Daily Log Writer
          </button>
          <button 
            onClick={() => setViewMode('reports')}
            className={`px-4 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer ${viewMode === 'reports' ? 'bg-[#242212] text-[#FFD60A] border border-[#FFD60A]/30' : 'text-[#8B949E] hover:text-slate-100'}`}
          >
            Cognitive Report Dashboard
          </button>
        </div>

        {/* Date Selector Navigation */}
        {viewMode === 'editor' && (
          <div className="flex items-center space-x-2 bg-[#1C2128] border border-[#30363D] rounded-xl px-2.5 py-1">
            <button onClick={() => shiftDate(-1)} className="text-[#8B949E] hover:text-slate-100 p-1">
              <ChevronLeft size={16} />
            </button>
            <input
              type="date"
              value={journalDate}
              onChange={(e) => handleDateSelection(e.target.value)}
              className="bg-transparent border-none text-xs text-slate-200 font-mono focus:outline-none focus:ring-0 select-none"
            />
            <button onClick={() => shiftDate(1)} className="text-[#8B949E] hover:text-slate-100 p-1">
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>

      {viewMode === 'editor' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* Main Log Entry Fields (8/12 width) */}
          <div className="lg:col-span-8 bg-[#161B22] border border-[#30363D] rounded-2xl p-5 space-y-5">
            <div className="flex justify-between items-center border-b border-[#30363D] pb-3">
              <div className="flex items-center space-x-2">
                <BookOpen size={18} className="text-[#FFD60A]" />
                <span className="font-bold text-slate-200 text-sm">Mental Journal Entry</span>
              </div>
              
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setIsDeletingEntry(prev => !prev)}
                  className={`p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                    isDeletingEntry
                      ? 'bg-[#2D1618] border-[#F85149]/50 text-[#F85149]'
                      : 'border-[#30363D] text-[#8B949E] hover:text-[#F85149] hover:border-[#F85149]'
                  }`}
                  title="Delete reflection"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            {isDeletingEntry && (
              <div className="bg-[#2D1618] border border-[#F85149]/30 text-slate-100 p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in shrink-0" id="journal-delete-confirm-banner">
                <div className="flex items-start space-x-2.5">
                  <span className="text-sm mt-0.5 select-none">⚠️</span>
                  <div className="flex flex-col">
                    <span className="text-xs font-mono font-bold text-rose-400 uppercase tracking-wide">Delete reflection entry?</span>
                    <span className="text-[10px] text-[#8B949E] mt-0.5 leading-normal font-sans">This will clear today's written and media reflections.</span>
                  </div>
                </div>
                <div className="flex items-center space-x-2 self-end sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={deleteJournalEntry}
                    className="px-3 py-1.5 bg-[#F85149] hover:bg-rose-600 text-[#0D1117] text-xs font-mono font-bold rounded-lg cursor-pointer transition-all active:scale-[0.97]"
                  >
                    Yes, Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsDeletingEntry(false)}
                    className="px-3 py-1.5 bg-transparent border border-[#30363D] text-[#8B949E] hover:text-slate-200 text-xs font-mono rounded-lg cursor-pointer transition-all active:scale-[0.97]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Optional Title */}
            <input
              type="text"
              value={entryTitle}
              onChange={(e) => setEntryTitle(e.target.value)}
              placeholder="Give today's reflection a focal title... (optional)"
              className="w-full bg-transparent border-b border-[#30363D] hover:border-[#8B949E] focus:border-[#FFD60A] text-base font-bold text-slate-100 focus:outline-none py-1.5 transition-all placeholder-[#8B949E]"
            />

            {/* Mood selector */}
            <div className="space-y-2">
              <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block">Today's Mood Vector</span>
              <div className="grid grid-cols-5 gap-2">
                {MOODS.map(m => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setEntryMood(m.key)}
                    className={`rounded-xl p-2.5 border flex flex-col items-center justify-center transition-all cursor-pointer ${
                      entryMood === m.key
                        ? 'bg-[#242212] border-[#FFD60A] text-slate-100 scale-[1.03]'
                        : 'bg-[#1C2128] border-[#30363D] text-[#8B949E] hover:border-[#8B949E]'
                    }`}
                  >
                    <span className="text-xl">{m.emoji}</span>
                    <span className="text-[10px] font-mono mt-1">{m.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Cognitive Tool Tabs Switcher */}
            <div className="flex items-center space-x-1 border-b border-[#30363D]/60 pb-2 overflow-x-auto no-scrollbar" id="journal-editor-tool-tabs">
              {[
                { id: 'text', label: 'Reflection', icon: Edit3 },
                { id: 'sketch', label: 'Sketch Canvas', icon: Paintbrush },
                { id: 'mindmap', label: 'Cognitive Mind Map', icon: Map },
                { id: 'chart', label: 'Telemetry Chart', icon: BarChart },
                { id: 'subnotes', label: 'Sub-notes', icon: Layout },
                { id: 'preview', label: 'View Page', icon: Eye }
              ].map(tool => {
                const Icon = tool.icon;
                const active = activeEditorTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => setActiveEditorTool(tool.id as any)}
                    className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all shrink-0 cursor-pointer border ${
                      active 
                        ? 'bg-[#242212] border-[#FFD60A]/40 text-[#FFD60A]' 
                        : 'bg-[#1C2128]/30 border-transparent text-[#8B949E] hover:text-slate-100'
                    }`}
                  >
                    <Icon size={12} />
                    <span>{tool.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Cognitive Tool Editor Workspace */}
            <div className="min-h-[220px]">
              {/* Tool 1: Reflection Text Editor */}
              {activeEditorTool === 'text' && (
                <div className="space-y-4">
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

                  {/* Rich Text Format Touch Deck */}
                  <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-[#30363D]/80" id="journal-editor-touch-deck">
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
                      className="w-11 h-11 flex flex-col items-center justify-center text-xs font-mono rounded-xl bg-[#161B22] border border-[#30363D] hover:bg-[#242212] hover:border-[#FFD60A] text-slate-300 active:scale-95 transition-all cursor-pointer"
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
                          if (reflectionBodyRef.current) {
                            setEntryBody(reflectionBodyRef.current.innerHTML);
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
                      onClick={() => applyFormatCommand('hr', '')}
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
                    <div className="flex items-center space-x-1 border border-[#FFD60A]/20 bg-[#1C1A10] rounded-xl px-1.5 h-11" id="journal-dictation-control">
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

                  {/* Attached Images Horizontal Row */}
                  {entryImages && entryImages.length > 0 && (
                    <div className="space-y-1.5 border-b border-[#30363D]/40 pb-2.5">
                      <span className="text-[9px] font-mono text-[#8B949E] uppercase tracking-wider block">Attached Image Canvas ({entryImages.length})</span>
                      <div className="flex space-x-3.5 overflow-x-auto no-scrollbar py-1">
                        {entryImages.map((img, idx) => (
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
                  {entryVoiceNotes && entryVoiceNotes.length > 0 && (
                    <div className="space-y-2 border-b border-[#30363D]/40 pb-3">
                      <span className="text-[9px] font-mono text-[#8B949E] uppercase tracking-wider block">Recorded Audio Nodes ({entryVoiceNotes.length})</span>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        {entryVoiceNotes.map((v) => (
                          <div key={v.id} className="bg-[#1C2128] border border-[#30363D] rounded-xl p-2.5 space-y-2 relative">
                            <div className="flex justify-between items-center text-[8px] font-mono text-[#8B949E]">
                              <span>🎙️ Memo {new Date(v.createdAt).toLocaleTimeString()}</span>
                              <button
                                type="button"
                                onClick={() => setEntryVoiceNotes(prev => prev.filter(note => note.id !== v.id))}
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

                  <div className="space-y-1.5 flex-1 flex flex-col">
                    <label className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block">Today's Reflection Body</label>
                    <div
                      ref={reflectionBodyRef}
                      contentEditable
                      suppressContentEditableWarning
                      onInput={handleEditorInput}
                      onClick={handleEditorClick}
                      onMouseUp={handleSelectionChange}
                      onKeyUp={handleSelectionChange}
                      onKeyDown={handleEditorKeyDown}
                      data-placeholder="Input daily mind logs or stream reflection thoughts freely here. Standard HTML tags are supported inline. Select text to highlight or apply color styles!"
                      className="w-full bg-[#1C2128]/50 border border-[#30363D] rounded-xl p-4 text-sm text-slate-200 focus:outline-none focus:border-[#FFD60A] placeholder-[#8B949E] leading-relaxed min-h-[200px] overflow-y-auto"
                      style={{ outline: 'none' }}
                    />
                  </div>
                </div>
              )}

              {/* Tool 2: Sketch Drawing Canvas */}
              {activeEditorTool === 'sketch' && (
                <div className="flex flex-col space-y-3 items-center">
                  <div className="flex space-x-3 items-center self-stretch justify-between bg-[#161B22] p-2 border border-[#30363D] rounded-xl text-xs font-mono">
                    <div className="flex items-center space-x-2">
                      <Paintbrush size={14} className="text-[#FFD60A]" />
                      <span>Canvas sketching reflection</span>
                    </div>
                    <div className="flex items-center space-x-2">
                      <input 
                        type="color" 
                        value={brushColor} 
                        onChange={(e) => setBrushColor(e.target.value)}
                        className="w-5 h-5 bg-transparent border-none rounded cursor-pointer"
                      />
                      <select 
                        value={brushSize} 
                        onChange={(e) => setBrushSize(parseInt(e.target.value))}
                        className="bg-[#1C2128] border border-[#30363D] text-slate-100 rounded px-1 text-xs"
                      >
                        {[2, 3, 5, 8, 12].map(sz => (
                          <option key={sz} value={sz}>{sz}px</option>
                        ))}
                      </select>
                      <button 
                        type="button"
                        onClick={clearCanvas}
                        className="px-2 py-0.5 bg-[#F85149]/20 text-[#F85149] hover:bg-[#F85149]/30 rounded text-xs border border-[#F85149]/30 font-mono cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="relative border border-[#30363D] rounded-2xl overflow-hidden bg-[#0D1117] w-full max-w-full aspect-[4/3] sm:aspect-[16/10]">
                    <canvas
                      ref={canvasRef}
                      width={640}
                      height={400}
                      onMouseDown={startDrawing}
                      onMouseMove={draw}
                      onMouseUp={stopDrawing}
                      onMouseLeave={stopDrawing}
                      className="w-full h-full cursor-crosshair"
                    />
                  </div>
                </div>
              )}

              {/* Tool 3: Cognitive Mind Map connected nodes */}
              {activeEditorTool === 'mindmap' && (
                <div className="space-y-4">
                  <div className="flex justify-between items-center pb-2 border-b border-[#30363D]">
                    <span className="text-xs font-mono text-[#8B949E]">Interactive Cognitive Map</span>
                    {entryMindMap.nodes.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setEntryMindMap({ nodes: [{ id: 'node-root', label: entryTitle || 'Daily Concept', color: '#FFD60A', size: 'large' }] })}
                        className="text-xs text-[#FFD60A] hover:underline font-mono"
                      >
                        Initialize Root Node
                      </button>
                    )}
                  </div>
                  
                  <div className="min-h-0">
                    <MindMapCanvas 
                      nodes={entryMindMap.nodes}
                      onChange={(newNodes) => setEntryMindMap({ nodes: newNodes })}
                      onToast={onToast}
                    />
                  </div>
                </div>
              )}

              {/* Tool 4: Reflection Telemetry Metric Log Charts */}
              {activeEditorTool === 'chart' && (
                <div className="space-y-4">
                  {!entryChart ? (
                    <div className="border border-dashed border-[#30363D] rounded-2xl p-8 text-center space-y-3">
                      <p className="text-xs text-[#8B949E] font-mono">Telemetry chart is inactive for today's snapshot.</p>
                      <div className="flex max-w-sm mx-auto gap-2">
                        <input
                          type="text"
                          value={newMetricTitle}
                          onChange={(e) => setNewMetricTitle(e.target.value)}
                          className="bg-[#1C2128] border border-[#30363D] text-xs text-slate-100 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#FFD60A] flex-1"
                        />
                        <button
                          type="button"
                          onClick={initChart}
                          className="px-3.5 py-1.5 bg-[#FFD60A] text-[#0D1117] font-mono text-xs font-bold rounded-lg cursor-pointer"
                        >
                          Initialize Telemetry
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-[#161B22] border border-[#30363D] p-4 rounded-xl space-y-4">
                      <div className="flex justify-between items-center border-b border-[#30363D]/60 pb-2">
                        <input
                          type="text"
                          value={entryChart.title}
                          onChange={(e) => setEntryChart(prev => prev ? { ...prev, title: e.target.value } : undefined)}
                          className="bg-transparent border-none text-xs font-bold font-mono text-[#FFD60A] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setEntryChart(undefined)}
                          className="text-[10px] text-[#F85149] hover:underline font-mono"
                        >
                          Deactivate
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Builder form */}
                        <form onSubmit={addMetric} className="space-y-3 bg-[#1C2128]/50 p-3 rounded-xl border border-[#30363D]/80">
                          <span className="text-[9px] font-mono text-[#8B949E] uppercase tracking-wider block">Log Metric Point</span>
                          <div className="space-y-2">
                            <input
                              type="text"
                              placeholder="Metric label (e.g., Focus, Energy, Output)"
                              value={newMetricLabel}
                              onChange={(e) => setNewMetricLabel(e.target.value)}
                              className="w-full bg-[#161B22] border border-[#30363D] text-xs text-slate-100 rounded-lg p-2 focus:outline-none focus:border-[#FFD60A] font-sans"
                            />
                            <input
                              type="number"
                              step="any"
                              placeholder="Numerical Value (e.g., 85, 4.2, 10)"
                              value={newMetricValue}
                              onChange={(e) => setNewMetricValue(e.target.value)}
                              className="w-full bg-[#161B22] border border-[#30363D] text-xs text-slate-100 rounded-lg p-2 focus:outline-none focus:border-[#FFD60A] font-sans"
                            />
                          </div>
                          <button
                            type="submit"
                            className="w-full py-1.5 bg-[#FFD60A]/20 hover:bg-[#FFD60A]/30 border border-[#FFD60A]/30 text-[#FFD60A] font-mono text-xs font-bold rounded-lg cursor-pointer"
                          >
                            + Log point
                          </button>
                        </form>

                        {/* Chart representation */}
                        <div className="bg-[#0D1117] border border-[#30363D] rounded-xl p-3 flex flex-col justify-end min-h-[160px]">
                          {entryChart.data.length === 0 ? (
                            <span className="text-[10px] text-[#8B949E] font-mono text-center block my-auto">Log points to generate chart</span>
                          ) : (
                            <CognitiveChart data={entryChart.data} type="area" color="#FFD60A" />
                          )}
                        </div>
                      </div>

                      {/* Logged items */}
                      <div className="space-y-1.5">
                        {entryChart.data.map((dp, idx) => (
                          <div key={idx} className="flex justify-between items-center bg-[#1C2128] border border-[#30363D] rounded-lg p-2 text-[11px] font-mono">
                            <span className="text-slate-300">{dp.label} : <strong>{dp.value}</strong></span>
                            <button
                              type="button"
                              onClick={() => setEntryChart(prev => prev ? {
                                ...prev,
                                data: prev.data.filter((_, i) => i !== idx)
                              } : undefined)}
                              className="text-[10px] text-[#F85149] hover:underline"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Tool 5: Sub-notes recursive journaling */}
              {activeEditorTool === 'subnotes' && (
                <div className="space-y-4">
                  <div className="flex justify-between items-center pb-2 border-b border-[#30363D]">
                    <span className="text-xs font-mono text-[#8B949E]">Structured Journal Sub-notes</span>
                    <button
                      type="button"
                      onClick={addSubNoteItem}
                      className="px-2.5 py-1 bg-[#FFD60A]/20 text-[#FFD60A] font-mono text-xs hover:bg-[#FFD60A]/30 rounded-lg border border-[#FFD60A]/30 cursor-pointer"
                    >
                      + Add Sub-note
                    </button>
                  </div>

                  <div className="space-y-3 max-h-[250px] overflow-y-auto pr-1">
                    {entrySubnotes.length === 0 ? (
                      <p className="text-center text-xs font-mono text-[#8B949E] py-8">
                        No nested sub-thoughts logged.
                      </p>
                    ) : (
                      entrySubnotes.map((sub) => (
                        <div key={sub.id} className="bg-[#161B22] border border-[#30363D] p-3 rounded-xl space-y-2">
                          <div className="flex justify-between items-center">
                            <input
                              type="text"
                              value={sub.title}
                              onChange={(e) => {
                                const newSubTitle = e.target.value;
                                setEntrySubnotes(prev => prev.map(s => s.id === sub.id ? { ...s, title: newSubTitle } : s));
                              }}
                              className="bg-transparent border-b border-transparent focus:border-[#30363D] text-xs font-bold text-slate-200 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setEntrySubnotes(prev => prev.filter(s => s.id !== sub.id))}
                              className="text-[10px] text-[#F85149] hover:underline font-mono"
                            >
                              Cut
                            </button>
                          </div>
                          <textarea
                            value={sub.body}
                            onChange={(e) => {
                              const newSubBody = e.target.value;
                              setEntrySubnotes(prev => prev.map(s => s.id === sub.id ? { ...s, body: newSubBody } : s));
                            }}
                            className="w-full bg-[#1C2128] border border-[#30363D] rounded-lg p-2 text-xs text-slate-300 focus:outline-none focus:border-[#FFD60A] h-12 resize-none"
                            placeholder="Detail this sub-thought context..."
                          />
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Tool 6: Comprehensive Daily View/Preview Page */}
              {activeEditorTool === 'preview' && (
                <div className="space-y-4 animate-fade-in text-slate-200">
                  <div className="border-b border-[#30363D] pb-3">
                    <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-widest block mb-1">
                      Reflection Page Preview
                    </span>
                    <h2 className="text-lg font-bold text-slate-100">{entryTitle || 'Daily Reflection Log'}</h2>
                    <span className="text-[10px] font-mono text-[#FFD60A] block mt-0.5">🗓️ Date Ref: {journalDate}</span>
                  </div>

                  {/* Body Reflection HTML */}
                  <div 
                    className="prose prose-invert max-w-none text-sm text-slate-300 leading-relaxed space-y-3"
                    dangerouslySetInnerHTML={{ __html: entryBody || '<p class="italic text-[#8B949E]">Reflection body is empty.</p>' }}
                    onClick={(e) => {
                      const target = e.target as HTMLElement;
                      if (target && target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'checkbox') {
                        const checkbox = target as HTMLInputElement;
                        if (checkbox.checked) {
                          checkbox.setAttribute('checked', 'checked');
                        } else {
                          checkbox.removeAttribute('checked');
                        }
                        
                        const newHtml = e.currentTarget.innerHTML;
                        setEntryBody(newHtml);
                        pushHistory(newHtml);
                      }
                    }}
                  />

                  {/* Attached Images */}
                  {entryImages && entryImages.length > 0 && (
                    <div className="bg-[#161B22] border border-[#30363D] rounded-xl p-4 space-y-2.5">
                      <span className="text-[10px] font-mono text-[#8B949E] block uppercase tracking-wider">Reflection Images ({entryImages.length})</span>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {entryImages.map((img, i) => (
                          <div key={i} className="aspect-video rounded-lg overflow-hidden border border-[#30363D] shadow-md">
                            <img src={img} alt="Reflection asset" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Recorded Voice Notes */}
                  {entryVoiceNotes && entryVoiceNotes.length > 0 && (
                    <div className="bg-[#161B22] border border-[#30363D] rounded-xl p-4 space-y-2.5">
                      <span className="text-[10px] font-mono text-[#8B949E] block uppercase tracking-wider">Daily Audio Journals ({entryVoiceNotes.length})</span>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        {entryVoiceNotes.map((v) => (
                          <div key={v.id} className="bg-[#1C2128] border border-[#30363D] rounded-xl p-2.5 space-y-2">
                            <div className="text-[8px] font-mono text-[#8B949E]">
                              🎙️ Audio Log {new Date(v.createdAt).toLocaleTimeString()}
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

                  {/* Sketch Drawing */}
                  {entrySketch && (
                    <div className="bg-[#161B22] border border-[#30363D] rounded-xl p-4 space-y-2.5">
                      <span className="text-[10px] font-mono text-[#8B949E] block uppercase tracking-wider">Canvas Sketching Reflection</span>
                      <img src={entrySketch} alt="Canvas sketch" className="max-h-[220px] rounded-lg bg-black" />
                    </div>
                  )}

                  {/* Chart Telemetry */}
                  {entryChart && entryChart.data.length > 0 && (
                    <div className="bg-[#161B22] border border-[#30363D] rounded-xl p-4 space-y-3">
                      <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block">
                        {entryChart.title}
                      </span>
                      <CognitiveChart data={entryChart.data} type="area" color="#FFD60A" />
                    </div>
                  )}

                  {/* Mind Map Tree */}
                  {entryMindMap.nodes.length > 0 && (
                    <div className="bg-[#161B22] border border-[#30363D] rounded-xl p-4 space-y-3">
                      <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block">Mind Map Connections</span>
                      <MindMapCanvas 
                        nodes={entryMindMap.nodes}
                        onChange={(newNodes) => setEntryMindMap({ nodes: newNodes })}
                        onToast={onToast}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Key takeaway boxes */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
              {/* Key points bullet lists */}
              <div className="bg-[#1C2128]/50 border border-[#30363D] rounded-xl p-4 space-y-3">
                <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block">Key Highlights</span>
                <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
                  {entryKeyPoints.map((kp, idx) => (
                    <input
                      key={idx}
                      type="text"
                      value={kp}
                      onChange={(e) => handleKeyPointChange(e.target.value, idx)}
                      placeholder="• Landmark event or task completion"
                      className="w-full bg-transparent border-b border-[#30363D] focus:border-[#FFD60A] text-xs text-slate-200 focus:outline-none py-1"
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleAddKeyPoint}
                  className="text-[10px] font-mono text-[#FFD60A] hover:underline cursor-pointer"
                >
                  + Add point
                </button>
              </div>

              {/* Highlight learnings */}
              <div className="bg-[#1C2D21]/30 border border-[#3FB950]/30 rounded-xl p-4 space-y-3">
                <span className="text-[10px] font-mono text-[#3FB950] uppercase tracking-wider block">Today's Core Lesson</span>
                <textarea
                  value={entryLearning}
                  onChange={(e) => setEntryLearning(e.target.value)}
                  placeholder="Capture crystallized wisdom or knowledge discovered today. Transmits automatically to memory review queue."
                  rows={4}
                  className="w-full bg-transparent border-none text-xs text-slate-200 focus:outline-none placeholder-[#8B949E]/70 resize-none leading-relaxed"
                />
              </div>
            </div>

          </div>

          {/* Quick Stats & Logs List (4/12 width) */}
          <div className="lg:col-span-4 space-y-5">
            {/* Journal Streaks Card */}
            <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5">
              <span className="text-xs font-mono text-[#8B949E] uppercase block mb-3">Sync & Streak Metrics</span>
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-3">
                  <span className="text-[10px] text-[#8B949E] font-mono">Current Streak</span>
                  <p className="text-xl font-bold text-slate-100 mt-1 flex items-center gap-1">
                    {streaks.current} <Zap size={14} className="text-[#D29922] fill-[#D29922]" />
                  </p>
                </div>
                <div className="bg-[#1C2128] border border-[#30363D] rounded-xl p-3">
                  <span className="text-[10px] text-[#8B949E] font-mono">All-Time Peak</span>
                  <p className="text-xl font-bold text-slate-100 mt-1 flex items-center gap-1">
                    {streaks.longest} <Award size={14} className="text-[#3FB950]" />
                  </p>
                </div>
              </div>
            </div>

            {/* Historical Entries */}
            <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5">
              <span className="text-xs font-mono text-[#8B949E] uppercase block mb-3">Chronological Reflections</span>
              <div className="space-y-3 max-h-[350px] overflow-y-auto pr-1">
                {db.journals.length === 0 ? (
                  <p className="text-xs font-mono text-[#8B949E] py-6 text-center">Your brain history is blank.</p>
                ) : (
                  [...db.journals]
                    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                    .map(entry => {
                      const moodObj = MOODS.find(m => m.key === entry.mood);
                      return (
                        <button
                          key={entry.id}
                          onClick={() => setJournalDate(entry.date)}
                          className={`w-full text-left bg-[#1C2128] border rounded-xl p-3 flex justify-between items-center transition-all cursor-pointer ${
                            journalDate === entry.date ? 'border-[#FFD60A] bg-[#242212]' : 'border-[#30363D] hover:border-[#8B949E]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <span className="text-[10px] font-mono text-[#8B949E]">
                              {new Date(entry.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                            </span>
                            <h4 className="font-semibold text-xs text-slate-200 mt-0.5 truncate">{entry.title}</h4>
                          </div>
                          <span className="text-xl ml-2">{moodObj?.emoji}</span>
                        </button>
                      );
                    })
                )}
              </div>
            </div>
          </div>

        </div>
      ) : (
        /* Visual Reports Dashboard */
        <div className="space-y-6 animate-fade-in">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Completion metrics */}
            <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 flex flex-col justify-between">
              <div>
                <span className="text-xs font-mono text-[#8B949E] uppercase tracking-wider">Month Completion Metric</span>
                <p className="text-3xl font-bold text-slate-100 mt-2">{completionPercentage}%</p>
                <p className="text-xs text-[#8B949E] mt-1">Preserved {currentMonthLogs} logs in {new Date().toLocaleDateString('en-US', { month: 'long' })}.</p>
              </div>
              <div className="w-full bg-[#1C2128] h-2 rounded-full overflow-hidden mt-4">
                <div className="bg-[#FFD60A] h-full transition-all duration-500" style={{ width: `${completionPercentage}%` }} />
              </div>
            </div>

            {/* Active Streaks summary */}
            <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5 flex flex-col justify-between">
              <div>
                <span className="text-xs font-mono text-[#8B949E] uppercase tracking-wider">Active Reflection Streak</span>
                <p className="text-3xl font-bold text-slate-100 mt-2 flex items-center gap-1">
                  {streaks.current} <span className="text-xs font-mono text-[#D29922]">days 🔥</span>
                </p>
                <p className="text-xs text-[#8B949E] mt-1">Your record peak: {streaks.longest} consecutive days.</p>
              </div>
              <span className="text-[10px] font-mono text-[#3FB950] bg-[#3FB950]/15 px-2 py-1 rounded border border-[#3FB950]/30 self-start mt-4">
                Keep the momentum alive!
              </span>
            </div>

            {/* Mood trends distribution */}
            <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5">
              <span className="text-xs font-mono text-[#8B949E] uppercase tracking-wider block mb-3">Overall Mood Balance</span>
              <div className="space-y-2">
                {MOODS.map(m => {
                  const count = moodCounts[m.key] || 0;
                  const maxCount = Math.max(...Object.values(moodCounts), 1);
                  const pct = Math.round((count / maxCount) * 100);
                  return (
                    <div key={m.key} className="flex items-center text-xs">
                      <span className="w-6 text-base">{m.emoji}</span>
                      <span className="w-16 font-mono text-[#8B949E]">{m.label}</span>
                      <div className="flex-1 bg-[#1C2128] h-1.5 rounded-full overflow-hidden mx-3">
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: m.color }} />
                      </div>
                      <span className="font-mono text-slate-300 w-4 text-right">{count}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* GitHub contributions style Heatmap Grid */}
          <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-5">
            <span className="text-xs font-mono text-[#8B949E] uppercase tracking-wider block mb-3">Yearly Cognitive Contribution Heatmap</span>
            <div className="overflow-x-auto">
              <div className="flex space-x-2.5 min-w-[700px]">
                {Array.from({ length: 12 }).map((_, mIdx) => {
                  const monthName = new Date(currentYear, mIdx, 1).toLocaleDateString('en-US', { month: 'short' });
                  const totalDays = new Date(currentYear, mIdx + 1, 0).getDate();
                  
                  return (
                    <div key={mIdx} className="flex-1 space-y-1.5 min-w-[45px]">
                      <span className="text-[10px] font-mono text-[#8B949E] block text-center uppercase">{monthName}</span>
                      <div className="grid grid-cols-4 gap-1.5 p-1 bg-[#1C2128] rounded-xl border border-[#30363D]">
                        {Array.from({ length: totalDays }).map((_, dIdx) => {
                          const dateObj = new Date(currentYear, mIdx, dIdx + 1);
                          const dStr = dateObj.toISOString().split('T')[0];
                          const log = db.journals.find(j => j.date === dStr);
                          
                          let colorClass = 'bg-[#161B22] border-[#30363D]/40';
                          if (log) {
                            if (log.mood === 'amazing') colorClass = 'bg-[#2ea043] border-[#3FB950]';
                            else if (log.mood === 'happy') colorClass = 'bg-[#238636] border-[#3FB950]/80';
                            else if (log.mood === 'good') colorClass = 'bg-[#0e4429] border-[#3FB950]/60';
                            else colorClass = 'bg-[#FFD60A]/40 border-[#FFD60A]';
                          }

                          return (
                            <div
                              key={dIdx}
                              className={`w-2.5 h-2.5 rounded-xs border ${colorClass}`}
                              title={`${dStr}: ${log ? `Reflected (${log.mood})` : 'No log recorded'}`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center space-x-3 mt-4 text-[10px] font-mono text-[#8B949E] justify-end">
              <span>Less</span>
              <div className="w-2.5 h-2.5 rounded-xs bg-[#161B22] border border-[#30363D]/40" />
              <div className="w-2.5 h-2.5 rounded-xs bg-[#0e4429] border border-[#3FB950]/60" />
              <div className="w-2.5 h-2.5 rounded-xs bg-[#238636] border border-[#3FB950]/80" />
              <div className="w-2.5 h-2.5 rounded-xs bg-[#2ea043] border border-[#3FB950]" />
              <span>More Insights</span>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
