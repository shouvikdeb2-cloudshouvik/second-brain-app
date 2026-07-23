import React, { useState } from 'react';
import { ChartDataPoint } from '../types';

interface CognitiveChartProps {
  data: ChartDataPoint[];
  type?: 'bar' | 'line' | 'area';
  color?: string;
  height?: number;
}

export default function CognitiveChart({
  data,
  type = 'area',
  color = '#FFD60A',
  height = 160
}: CognitiveChartProps) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="flex items-center justify-center h-[160px] border border-dashed border-[#30363D] rounded-xl text-xs font-mono text-[#8B949E]">
        No metric telemetry registered.
      </div>
    );
  }

  const width = 500;
  const paddingLeft = 40;
  const paddingRight = 20;
  const paddingTop = 25;
  const paddingBottom = 30;

  const chartWidth = width - paddingLeft - paddingRight;
  const chartHeight = height - paddingTop - paddingBottom;

  const values = data.map(d => d.value);
  const maxVal = Math.max(...values, 1);
  const minVal = Math.min(...values, 0);
  const valRange = maxVal - minVal;

  // Convert points to SVG coordinates
  const points = data.map((dp, idx) => {
    const x = paddingLeft + (data.length > 1 ? (idx / (data.length - 1)) * chartWidth : chartWidth / 2);
    const y = height - paddingBottom - ((dp.value - minVal) / valRange) * chartHeight;
    return { x, y, label: dp.label, value: dp.value };
  });

  // Create path strings for Line & Area
  let linePath = '';
  let areaPath = '';
  if (points.length > 0) {
    linePath = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      linePath += ` L ${points[i].x} ${points[i].y}`;
    }
    areaPath = `${linePath} L ${points[points.length - 1].x} ${height - paddingBottom} L ${points[0].x} ${height - paddingBottom} Z`;
  }

  // Draw helper grid lines
  const gridLines = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="bg-[#161B22]/60 border border-[#30363D]/60 rounded-2xl p-4 space-y-3.5 relative" id="cognitive-premium-graph">
      <div className="flex justify-between items-center">
        <span className="text-[10px] font-mono text-[#8B949E] uppercase tracking-wider block">📈 Advanced Metric Telemetry</span>
        {activeIdx !== null && (
          <span className="text-[10px] font-mono bg-[#242212] border border-[#FFD60A]/40 text-[#FFD60A] px-2.5 py-0.5 rounded animate-fade-in">
            {data[activeIdx].label}: <strong className="text-slate-100">{data[activeIdx].value}</strong>
          </span>
        )}
      </div>

      <div className="relative overflow-visible w-full" style={{ height: `${height}px` }}>
        <svg 
          viewBox={`0 0 ${width} ${height}`} 
          className="w-full h-full overflow-visible"
        >
          <defs>
            {/* Area gradient */}
            <linearGradient id="chartAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={color} stopOpacity={0.4} />
              <stop offset="100%" stopColor={color} stopOpacity={0.0} />
            </linearGradient>
            {/* Glowing filter */}
            <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor={color} floodOpacity="0.25" />
            </filter>
          </defs>

          {/* Grid lines */}
          {gridLines.map((gl, idx) => {
            const y = paddingTop + gl * chartHeight;
            const gridVal = Math.round(maxVal - gl * valRange);
            return (
              <g key={idx}>
                <line 
                  x1={paddingLeft} 
                  y1={y} 
                  x2={width - paddingRight} 
                  y2={y} 
                  stroke="#30363D" 
                  strokeWidth={0.5} 
                  strokeDasharray="4 4" 
                />
                <text 
                  x={paddingLeft - 8} 
                  y={y + 3} 
                  fill="#8B949E" 
                  fontSize={8} 
                  fontFamily="JetBrains Mono, monospace" 
                  textAnchor="end"
                >
                  {gridVal}
                </text>
              </g>
            );
          })}

          {/* Line & Area Chart */}
          {(type === 'line' || type === 'area') && points.length > 0 && (
            <>
              {type === 'area' && (
                <path 
                  d={areaPath} 
                  fill="url(#chartAreaGrad)" 
                />
              )}
              {/* Outer line */}
              <path 
                d={linePath} 
                stroke={color} 
                strokeWidth={2} 
                strokeLinecap="round" 
                strokeLinejoin="round" 
                filter="url(#glow)"
                fill="none" 
              />
            </>
          )}

          {/* Bar Chart rendering */}
          {type === 'bar' && points.map((p, idx) => {
            const barWidth = Math.min(chartWidth / (data.length * 1.5), 32);
            const barHeight = height - paddingBottom - p.y;
            const x = p.x - barWidth / 2;
            const isHovered = activeIdx === idx;

            return (
              <g key={idx}>
                <rect
                  x={x}
                  y={p.y}
                  width={barWidth}
                  height={Math.max(barHeight, 2)}
                  fill={isHovered ? '#FFF' : color}
                  fillOpacity={isHovered ? 0.95 : 0.75}
                  rx={2}
                  className="transition-all duration-200 cursor-pointer"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onMouseLeave={() => setActiveIdx(null)}
                />
              </g>
            );
          })}

          {/* Interactive circles/nodes (for Line/Area chart tooltips) */}
          {(type === 'line' || type === 'area') && points.map((p, idx) => {
            const isHovered = activeIdx === idx;
            return (
              <g key={idx} className="cursor-pointer">
                {/* Large transparent hover trigger circle */}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={12}
                  fill="transparent"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onMouseLeave={() => setActiveIdx(null)}
                />
                {/* Visual node circle */}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isHovered ? 5 : 3.5}
                  fill={isHovered ? '#FFFFFF' : '#0D1117'}
                  stroke={isHovered ? color : color}
                  strokeWidth={2}
                  className="transition-all duration-150"
                />
              </g>
            );
          })}

          {/* Bottom horizontal X-axis labels */}
          {points.map((p, idx) => (
            <text
              key={idx}
              x={p.x}
              y={height - 10}
              fill="#8B949E"
              fontSize={8}
              fontFamily="JetBrains Mono, monospace"
              textAnchor="middle"
            >
              {p.label}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}
