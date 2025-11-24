import React, { useMemo } from "react";

const NODE_WIDTH = 420;
const NODE_HEIGHT = 56;
const NODE_GAP = 24;
const START_X = 24;

const isBranch = (text) => /^if\b|\bif\s*\(/i.test(text);
const isReturn = (text) => /^return\b/i.test(text);

function parseCFG(source) {
  if (!source) return { nodes: [], edges: [] };
  const rawLines = source.split("\n");
  const nodes = [];

  rawLines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    nodes.push({
      id: index + 1,
      label: trimmed,
      lineNumber: index + 1,
      type: isBranch(trimmed) ? "branch" : isReturn(trimmed) ? "return" : "statement",
    });
  });

  const edges = [];
  nodes.forEach((node, idx) => {
    if (node.type === "return") return;
    const next = nodes[idx + 1];
    if (isBranch(node.label)) {
      if (next) edges.push({ from: node.id, to: next.id, label: "true" });
      if (nodes[idx + 2]) {
        edges.push({ from: node.id, to: nodes[idx + 2].id, label: "false" });
      }
    } else if (next) {
      edges.push({ from: node.id, to: next.id });
    }
  });

  return { nodes, edges };
}

const CFGViewer = ({ source }) => {
  const { nodes, edges } = useMemo(() => parseCFG(source), [source]);
  const nodeY = (i) => 20 + i * (NODE_HEIGHT + NODE_GAP);
  const svgHeight = nodes.length
    ? nodeY(nodes.length - 1) + NODE_HEIGHT + 40
    : 180;
  const svgWidth = NODE_WIDTH + START_X * 2;

  return (
    <div className="bg-slate-900 p-4 rounded-lg border border-slate-700 overflow-auto">
      <h3 className="text-lg font-bold text-yellow-400 mb-3">
        CFG (structured)
      </h3>
      {nodes.length === 0 ? (
        <p className="text-sm text-slate-400">No source loaded.</p>
      ) : (
        <svg
          width="100%"
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        >
          <defs>
            <marker
              id="arrow"
              markerWidth="10"
              markerHeight="10"
              refX="6"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L0,6 L6,3 z" fill="#94a3b8" />
            </marker>
          </defs>

          {edges.map((edge, i) => {
            const fromIndex = nodes.findIndex((n) => n.id === edge.from);
            const toIndex = nodes.findIndex((n) => n.id === edge.to);
            if (fromIndex === -1 || toIndex === -1) return null;

            const startX = START_X + NODE_WIDTH / 2;
            const startY = nodeY(fromIndex) + NODE_HEIGHT;
            const endX = START_X + NODE_WIDTH / 2;
            const endY = nodeY(toIndex);
            const isBackward = endY < startY;
            const controlX = START_X + NODE_WIDTH + 80;
            const pathD = isBackward
              ? `M${startX} ${startY} C ${controlX} ${startY}, ${controlX} ${endY}, ${endX} ${endY}`
              : `M${startX} ${startY} C ${startX} ${startY + 30}, ${endX} ${endY - 30}, ${endX} ${endY}`;

            const midX = isBackward ? controlX : startX;
            const midY = (startY + endY) / 2 - 8;

            return (
              <g key={`${edge.from}-${edge.to}-${i}`}>
                <path
                  d={pathD}
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth="1.5"
                  markerEnd="url(#arrow)"
                />
                {edge.label && (
                  <text
                    x={midX}
                    y={midY}
                    fill="#fbbf24"
                    fontSize="10"
                    textAnchor="middle"
                  >
                    {edge.label}
                  </text>
                )}
              </g>
            );
          })}

          {nodes.map((node, idx) => (
            <g key={node.id} transform={`translate(${START_X}, ${nodeY(idx)})`}>
              <rect
                width={NODE_WIDTH}
                height={NODE_HEIGHT}
                rx={12}
                fill="#0b1220"
                stroke="#374151"
                strokeWidth="1"
              />
              <text
                x={16}
                y={24}
                fill="#38bdf8"
                fontSize="11"
                fontFamily="monospace"
              >
                {`L${node.lineNumber}`}
              </text>
              <text
                x={16}
                y={NODE_HEIGHT - 16}
                fill="#cbd5e1"
                fontSize="12"
                fontFamily="monospace"
              >
                {node.label.slice(0, 90)}
              </text>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
};

export default CFGViewer;
