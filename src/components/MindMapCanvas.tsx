import React, { useState, useRef, useEffect } from 'react';
import { MindMapNode } from '../types';
import { Edit2, Trash2, Plus, Type, Palette, Move } from 'lucide-react';

interface MindMapCanvasProps {
  nodes: MindMapNode[];
  onChange: (newNodes: MindMapNode[]) => void;
  onToast: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

const PALETTE_COLORS = [
  { name: 'Yellow', value: '#FFD60A' },
  { name: 'Green', value: '#3FB950' },
  { name: 'Blue', value: '#58A6FF' },
  { name: 'Red', value: '#F85149' },
  { name: 'Grey', value: '#8B949E' }
];

export default function MindMapCanvas({ nodes, onChange, onToast }: MindMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  
  // Editor mode states
  const [isEditingLabel, setIsEditingLabel] = useState(false);
  const [editingText, setEditingText] = useState('');
  const [canvasSize, setCanvasSize] = useState({ width: 600, height: 350 });

  // Update canvas size from container element
  useEffect(() => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setCanvasSize({
        width: Math.max(rect.width, 400),
        height: 350
      });
    }
  }, []);

  // Compute active node positions combining stored coordinates and radiating defaults
  const getPositions = (): Record<string, { x: number; y: number }> => {
    const positions: Record<string, { x: number; y: number }> = {};
    const width = canvasSize.width;
    const height = canvasSize.height;

    const rootNodes = nodes.filter(n => !n.parentId);
    
    // Position root nodes
    rootNodes.forEach((root, idx) => {
      if (root.x !== undefined && root.y !== undefined) {
        positions[root.id] = { x: root.x, y: root.y };
      } else {
        const count = rootNodes.length;
        positions[root.id] = {
          x: width / 2 + (idx - (count - 1) / 2) * 140,
          y: height / 2
        };
      }
    });

    // Recursively position children in arcs
    const positionChildren = (parentId: string, parentX: number, parentY: number, level: number) => {
      const children = nodes.filter(n => n.parentId === parentId);
      children.forEach((child, idx) => {
        if (child.x !== undefined && child.y !== undefined) {
          positions[child.id] = { x: child.x, y: child.y };
        } else {
          const count = children.length;
          // Radiate around the parent node
          const angleStep = Math.PI / (count + 1);
          const startAngle = -Math.PI / 2 - (angleStep * (count - 1)) / 2;
          const angle = startAngle + idx * angleStep;
          const radius = Math.max(100 - level * 10, 70);
          
          positions[child.id] = {
            x: parentX + Math.cos(angle) * radius,
            y: parentY + Math.sin(angle) * radius
          };
        }
        positionChildren(child.id, positions[child.id].x, positions[child.id].y, level + 1);
      });
    };

    rootNodes.forEach(root => {
      const pos = positions[root.id];
      if (pos) {
        positionChildren(root.id, pos.x, pos.y, 1);
      }
    });

    return positions;
  };

  const positions = getPositions();

  // Mouse & Touch Drag Handlers
  const handleNodeStartDrag = (e: React.MouseEvent | React.TouchEvent, nodeId: string) => {
    e.stopPropagation();
    setSelectedNodeId(nodeId);
    
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    
    const nodePos = positions[nodeId] || { x: 300, y: 175 };
    
    setDraggedNodeId(nodeId);
    setDragOffset({
      x: clientX - nodePos.x,
      y: clientY - nodePos.y
    });
  };

  const handleCanvasMove = (e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
    if (!draggedNodeId) return;
    
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    
    let newX = clientX - dragOffset.x;
    let newY = clientY - dragOffset.y;
    
    // Constrain to container boundaries
    newX = Math.max(30, Math.min(canvasSize.width - 30, newX));
    newY = Math.max(30, Math.min(canvasSize.height - 30, newY));

    // Update coordinates for the dragged node
    const updated = nodes.map(n => {
      if (n.id === draggedNodeId) {
        return { ...n, x: newX, y: newY };
      }
      return n;
    });
    
    onChange(updated);
  };

  const handleDragEnd = () => {
    setDraggedNodeId(null);
  };

  // Node operations
  const addChildNode = (parentId: string) => {
    const parentPos = positions[parentId] || { x: 300, y: 175 };
    const newId = `node-${Date.now()}`;
    const newNode: MindMapNode = {
      id: newId,
      label: 'New Concept',
      parentId,
      x: parentPos.x + 80,
      y: parentPos.y + (Math.random() * 60 - 30),
      color: '#FFD60A',
      size: 'medium'
    };
    
    onChange([...nodes, newNode]);
    setSelectedNodeId(newId);
    setEditingText('New Concept');
    setIsEditingLabel(true);
    onToast('Sub-branch node created. Double click to rename!', 'success');
  };

  const deleteNodeRecursive = (nodeId: string) => {
    // Gather all recursive children IDs
    const toDelete = new Set<string>([nodeId]);
    let prevSize = 0;
    
    while (toDelete.size > prevSize) {
      prevSize = toDelete.size;
      nodes.forEach(n => {
        if (n.parentId && toDelete.has(n.parentId)) {
          toDelete.add(n.id);
        }
      });
    }

    const remaining = nodes.filter(n => !toDelete.has(n.id));
    onChange(remaining);
    setSelectedNodeId(null);
    setIsEditingLabel(false);
    onToast(`Severed node and ${toDelete.size - 1} connected sub-branches.`, 'info');
  };

  const updateSelectedNode = (fields: Partial<MindMapNode>) => {
    if (!selectedNodeId) return;
    const updated = nodes.map(n => {
      if (n.id === selectedNodeId) {
        return { ...n, ...fields };
      }
      return n;
    });
    onChange(updated);
  };

  const selectedNode = nodes.find(n => n.id === selectedNodeId);

  return (
    <div className="space-y-4 animate-fade-in" id="mindmap-premium-interactive-workspace">
      {/* Visual Workspace Canvas */}
      <div 
        ref={containerRef}
        onMouseMove={handleCanvasMove}
        onMouseUp={handleDragEnd}
        onMouseLeave={handleDragEnd}
        onTouchMove={handleCanvasMove}
        onTouchEnd={handleDragEnd}
        className="relative w-full h-[350px] bg-[#090D13]/90 border border-[#30363D]/80 rounded-2xl overflow-hidden cursor-grab active:cursor-grabbing select-none"
        id="mindmap-vector-canvas"
      >
        <span className="absolute top-2.5 left-3 text-[9px] font-mono text-[#8B949E] uppercase tracking-wider bg-black/60 px-2 py-0.5 rounded border border-[#30363D]/40">
          📍 Interactive Hand-Placed Map
        </span>

        {/* SVG connection lines (drawn behind HTML nodes) */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none">
          <defs>
            {PALETTE_COLORS.map(c => (
              <linearGradient key={c.value} id={`grad-${c.value.replace('#', '')}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#1C2128" stopOpacity={0.1} />
                <stop offset="100%" stopColor={c.value} stopOpacity={0.4} />
              </linearGradient>
            ))}
          </defs>
          {nodes.map(node => {
            if (!node.parentId) return null;
            const parentPos = positions[node.parentId];
            const nodePos = positions[node.id];
            if (!parentPos || !nodePos) return null;

            // Compute smooth Bezier paths between nodes
            const dx = nodePos.x - parentPos.x;
            const dy = nodePos.y - parentPos.y;
            const cx1 = parentPos.x + dx * 0.4;
            const cy1 = parentPos.y;
            const cx2 = parentPos.x + dx * 0.6;
            const cy2 = nodePos.y;
            const pathData = `M ${parentPos.x} ${parentPos.y} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${nodePos.x} ${nodePos.y}`;

            const lineColor = node.color || '#FFD60A';

            return (
              <g key={`link-${node.id}`}>
                {/* Glow layer */}
                <path 
                  d={pathData} 
                  stroke={lineColor} 
                  strokeWidth={4} 
                  strokeOpacity={0.15} 
                  fill="none" 
                />
                {/* Solid branch layer */}
                <path 
                  d={pathData} 
                  stroke={lineColor} 
                  strokeWidth={1.5} 
                  strokeOpacity={0.65} 
                  strokeDasharray={draggedNodeId === node.id ? '4 4' : 'none'}
                  fill="none" 
                />
              </g>
            );
          })}
        </svg>

        {/* Interactive nodes */}
        {nodes.map(node => {
          const pos = positions[node.id] || { x: 300, y: 175 };
          const active = selectedNodeId === node.id;
          const nodeColor = node.color || '#FFD60A';
          
          // Size mappings
          const sizeClasses = 
            node.size === 'large' ? 'px-4 py-2.5 text-xs font-bold' : 
            node.size === 'small' ? 'px-2 py-1 text-[10px]' : 
            'px-3 py-1.5 text-xs font-medium';

          return (
            <div
              key={node.id}
              onMouseDown={(e) => handleNodeStartDrag(e, node.id)}
              onTouchStart={(e) => handleNodeStartDrag(e, node.id)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setSelectedNodeId(node.id);
                setEditingText(node.label);
                setIsEditingLabel(true);
              }}
              style={{ 
                left: `${pos.x}px`, 
                top: `${pos.y}px`,
                borderColor: active ? '#FFF' : `${nodeColor}40`,
                boxShadow: active ? `0 0 14px ${nodeColor}50` : `0 4px 10px rgba(0,0,0,0.4)`
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-[#161B22]/95 hover:bg-[#1C2128] transition-all duration-75 text-center cursor-pointer select-none max-w-[150px] truncate ${sizeClasses} ${
                active ? 'ring-2 ring-white scale-105 z-30' : 'z-20 hover:scale-102'
              }`}
            >
              <div className="flex items-center justify-center space-x-1">
                <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: nodeColor }} />
                <span className="text-slate-100 font-sans truncate">{node.label}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Mindmap Context control deck */}
      {selectedNode ? (
        <div className="bg-[#161B22] border border-[#30363D] rounded-2xl p-4 space-y-3.5 animate-fade-in" id="mindmap-editor-node-deck">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#30363D]/60 pb-3">
            <div className="flex items-center space-x-2">
              <Move size={14} className="text-[#FFD60A]" />
              <span className="text-xs font-mono text-[#8B949E]">
                Editing Node: <strong className="text-slate-200">"{selectedNode.label}"</strong>
              </span>
            </div>
            
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => addChildNode(selectedNode.id)}
                className="px-2.5 py-1.5 bg-[#FFD60A]/10 hover:bg-[#FFD60A]/20 border border-[#FFD60A]/30 hover:border-[#FFD60A] text-[#FFD60A] text-[10px] font-mono font-bold rounded-lg flex items-center gap-1 cursor-pointer transition-all active:scale-95"
              >
                <Plus size={12} />
                <span>Branch Out</span>
              </button>

              <button
                type="button"
                onClick={() => deleteNodeRecursive(selectedNode.id)}
                className="px-2.5 py-1.5 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 text-[10px] font-mono font-bold rounded-lg flex items-center gap-1 cursor-pointer transition-all active:scale-95"
              >
                <Trash2 size={12} />
                <span>Sever Node</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Customize label */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block flex items-center gap-1">
                <Type size={11} /> Label Name
              </span>
              {isEditingLabel ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={editingText}
                    onChange={(e) => setEditingText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        updateSelectedNode({ label: editingText.trim() || selectedNode.label });
                        setIsEditingLabel(false);
                      }
                    }}
                    className="bg-[#1C2128] border border-[#30363D] text-xs text-slate-100 rounded-lg px-2 py-1.5 focus:outline-none focus:border-[#FFD60A] flex-1 font-sans"
                    autoFocus
                  />
                  <button
                    onClick={() => {
                      updateSelectedNode({ label: editingText.trim() || selectedNode.label });
                      setIsEditingLabel(false);
                    }}
                    className="px-2 py-1.5 bg-[#30363D] text-xs rounded hover:bg-[#8B949E]/20 text-slate-200 cursor-pointer"
                  >
                    OK
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => {
                    setEditingText(selectedNode.label);
                    setIsEditingLabel(true);
                  }}
                  className="w-full text-left bg-[#1C2128] border border-[#30363D] hover:border-[#8B949E] rounded-lg px-2.5 py-1.5 text-xs text-slate-200 flex justify-between items-center cursor-pointer"
                >
                  <span className="truncate">{selectedNode.label}</span>
                  <Edit2 size={11} className="text-[#8B949E]" />
                </button>
              )}
            </div>

            {/* Customize Color */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block flex items-center gap-1">
                <Palette size={11} /> Node Color
              </span>
              <div className="flex items-center gap-2 bg-[#1C2128] p-1.5 rounded-lg border border-[#30363D]">
                {PALETTE_COLORS.map(c => (
                  <button
                    key={c.value}
                    onClick={() => updateSelectedNode({ color: c.value })}
                    style={{ backgroundColor: c.value }}
                    className={`w-5 h-5 rounded-full border cursor-pointer hover:scale-110 active:scale-90 transition-transform ${
                      selectedNode.color === c.value ? 'border-white scale-105 shadow-md' : 'border-transparent'
                    }`}
                    title={c.name}
                  />
                ))}
              </div>
            </div>

            {/* Customize Size */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block">
                📏 Node Mass Size
              </span>
              <div className="flex bg-[#1C2128] rounded-lg p-1 border border-[#30363D] text-xs font-mono">
                {(['small', 'medium', 'large'] as const).map(sz => (
                  <button
                    key={sz}
                    onClick={() => updateSelectedNode({ size: sz })}
                    className={`flex-1 py-1 text-[10px] rounded capitalize transition-all cursor-pointer ${
                      (selectedNode.size ?? 'medium') === sz 
                        ? 'bg-[#FFD60A] text-[#0D1117] font-bold' 
                        : 'text-[#8B949E] hover:text-slate-200'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="border border-dashed border-[#30363D]/60 rounded-2xl p-6 text-center text-xs font-mono text-[#8B949E] bg-[#1C2128]/30">
          💡 Click a node on the hand-placed canvas above to edit branches, customize colors, resize mass, or branch out!
          <p className="text-[10px] text-[#8B949E]/70 mt-1.5 italic">Double click any node to quickly rename its title.</p>
        </div>
      )}
    </div>
  );
}
