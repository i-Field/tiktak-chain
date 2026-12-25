import React, { useEffect, useState } from 'react';
import {
  SkipForward,
  RotateCcw,
  Wifi,
  WifiOff,
  Scissors,
  ShieldAlert,
  CopyCheck,
  RefreshCw,
} from 'lucide-react';
import {
  NODE_IDS,
  NetworkSnapshot,
  NodeId,
  PacketKind,
  linkKey,
  quorumThreshold,
  totalActiveStake,
} from '../core/network';
import { shortHex } from '../core/crypto';

interface NetworkStageProps {
  snapshot: NetworkSnapshot;
  onToggleRunning: () => void;
  onStepSlot: () => void;
  onReset: () => void;
  onToggleLink: (a: NodeId, b: NodeId) => void;
  onToggleNode: (id: NodeId) => void;
  onSplit2v2: () => void;
  onIsolateD: () => void;
  onHeal: () => void;
  onDoubleVote: (id: NodeId) => void;
  onDoubleSpend: () => void;
  onUpdateConfig: (partial: Partial<NetworkSnapshot['config']>) => void;
}

const PACKET_COLOR: Record<PacketKind, string> = {
  TX: '#0284c7',
  PROPOSE: '#0f172a',
  VOTE: '#059669',
  SYNC_REQ: '#d97706',
  SYNC_RESP: '#d97706',
  SLASH: '#dc2626',
};

const PACKET_LABEL: Record<PacketKind, string> = {
  TX: 'TX',
  PROPOSE: 'BLK',
  VOTE: 'VOTE',
  SYNC_REQ: 'SYNC?',
  SYNC_RESP: 'SYNC!',
  SLASH: 'SLASH',
};

const LOG_KIND_STYLE: Record<string, string> = {
  TX: 'text-sky-700',
  PROPOSE: 'text-slate-900',
  VOTE: 'text-emerald-700',
  FINALIZE: 'text-emerald-700 font-semibold',
  SYNC_REQ: 'text-amber-700',
  SYNC_RESP: 'text-amber-700',
  SLASH: 'text-red-700 font-semibold',
  REJECT: 'text-red-700',
  SYSTEM: 'text-slate-600',
};

export const NetworkStage: React.FC<NetworkStageProps> = ({
  snapshot,
  onToggleRunning,
  onStepSlot,
  onReset,
  onToggleLink,
  onToggleNode,
  onSplit2v2,
  onIsolateD,
  onHeal,
  onDoubleVote,
  onDoubleSpend,
  onUpdateConfig,
}) => {
  const [nowMs, setNowMs] = useState(() => performance.now());
  const [selectedNode, setSelectedNode] = useState<NodeId>('A');

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      setNowMs(performance.now());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const edges: Array<[NodeId, NodeId]> = [
    ['A', 'B'],
    ['A', 'C'],
    ['A', 'D'],
    ['B', 'C'],
    ['B', 'D'],
    ['C', 'D'],
  ];

  const refNode =
    NODE_IDS.map((id) => snapshot.nodes[id])
      .filter((n) => n.online)
      .sort((a, b) => b.chain.length - a.chain.length)[0] ?? snapshot.nodes.A;

  const totalStake = totalActiveStake(refNode.stakes);
  const threshold = quorumThreshold(totalStake);
  const slotPct = Math.min(100, (snapshot.slotElapsedMs / snapshot.slotDurationMs) * 100);
  const slotRemainingSec = Math.max(
    0,
    ((snapshot.slotDurationMs - snapshot.slotElapsedMs) * snapshot.config.speedMultiplier) / 1000,
  );
  const activeLinksCount = edges.filter(([a, b]) => snapshot.links[linkKey(a, b)]).length;

  // Check if network is currently partitioned / lacks quorum
  const onlineStake = NODE_IDS.reduce(
    (sum, id) => sum + (snapshot.nodes[id].online ? refNode.stakes[id] : 0),
    0,
  );
  const activeNodeInfo = snapshot.nodes[selectedNode];
  const activeValCfg = snapshot.validators[selectedNode];

  return (
    <div className="space-y-6">
      {/* Main 2-Zone Sandbox */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Zone: Interactive 4-Node Mesh Stage */}
        <section className="lg:col-span-8 surface-card rounded-2xl overflow-hidden flex flex-col">
          {/* Stage Toolbar */}
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
                Топология asyncio TCP-сети
              </h1>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                4 узла · 127.0.0.1:9001–9004 · Активных связей: {activeLinksCount}/6 · Клик по линии рвёт TCP-канал
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg" role="group" aria-label="Скорость слота">
                {([1, 2, 5] as const).map((spd) => (
                  <button
                    key={spd}
                    onClick={() => onUpdateConfig({ speedMultiplier: spd })}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                      snapshot.config.speedMultiplier === spd
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {spd}×
                  </button>
                ))}
              </div>
              <button
                onClick={onStepSlot}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
                Шаг слота
              </button>
              <button
                onClick={onReset}
                title="Сбросить сеть к генезис-блоку"
                aria-label="Сбросить сеть"
                className="inline-flex items-center justify-center w-8 h-8 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Slot progress strip */}
          <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 mb-2 tabular-nums">
              <span>
                Слот <strong className="font-mono text-slate-900">#{snapshot.currentSlot}</strong>
                <span className="mx-2 text-slate-300">·</span>
                Автор блока:{' '}
                <strong className="text-slate-900">
                  Узел {snapshot.currentProposer} (:{snapshot.validators[snapshot.currentProposer].port})
                </strong>
              </span>
              <span className="font-mono text-slate-600">
                {onlineStake >= threshold
                  ? `Кворум достижим: ${onlineStake}/${totalStake} TC`
                  : `Внимание: залог в сети ${onlineStake}/${totalStake} TC (< ${threshold})`}
                <span className="mx-2 text-slate-300">·</span>
                {slotRemainingSec.toFixed(1)} с
              </span>
            </div>
            <div className="h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-600 transition-[width] duration-100 ease-linear"
                style={{ width: `${slotPct}%` }}
              />
            </div>
          </div>

          {/* Interactive SVG Mesh Canvas */}
          <div className="relative flex-1 min-h-[390px] bg-white px-2 py-2 flex items-center justify-center">
            <svg
              viewBox="0 0 640 420"
              className="w-full h-full max-h-[430px] select-none"
              role="img"
              aria-label="Схема сети из четырёх узлов Timechain"
            >
              {/* Subtle technical dot grid + delicate node elevation */}
              <defs>
                <pattern id="tc-grid" width="26" height="26" patternUnits="userSpaceOnUse">
                  <circle cx="1.2" cy="1.2" r="0.85" fill="#e2e8f0" />
                </pattern>
                <filter id="tc-node-shadow" x="-12%" y="-12%" width="124%" height="132%">
                  <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#0b1220" floodOpacity="0.06" />
                </filter>
              </defs>
              <rect x="0" y="0" width="640" height="420" fill="url(#tc-grid)" />

              {/* TCP Mesh Links */}
              {edges.map(([a, b]) => {
                const va = snapshot.validators[a];
                const vb = snapshot.validators[b];
                const key = linkKey(a, b);
                const linked = snapshot.links[key];
                const bothOnline = snapshot.nodes[a].online && snapshot.nodes[b].online;
                const active = linked && bothOnline;
                const mx = (va.x + vb.x) / 2;
                const my = (va.y + vb.y) / 2;
                // Offset label slightly for diagonal cross-over so A-C and B-D don't collide
                const isAC = a === 'A' && b === 'C';
                const isBD = a === 'B' && b === 'D';
                const lx = isAC ? mx - 58 : isBD ? mx + 58 : mx;
                const ly = isAC ? my - 38 : isBD ? my - 38 : my;

                return (
                  <g
                    key={key}
                    onClick={() => onToggleLink(a, b)}
                    className="cursor-pointer group"
                    role="button"
                    aria-label={`${linked ? 'Разорвать' : 'Восстановить'} связь ${a} и ${b}`}
                  >
                    {/* Wide invisible hit target for easy clicking */}
                    <line
                      x1={va.x}
                      y1={va.y}
                      x2={vb.x}
                      y2={vb.y}
                      stroke="transparent"
                      strokeWidth="18"
                    />
                    <line
                      x1={va.x}
                      y1={va.y}
                      x2={vb.x}
                      y2={vb.y}
                      stroke={active ? '#cbd5e1' : '#fca5a5'}
                      strokeWidth={active ? 1.75 : 1.5}
                      strokeDasharray={active ? undefined : '6 5'}
                      className="transition-colors group-hover:stroke-sky-500"
                    />
                    <g transform={`translate(${lx}, ${ly})`}>
                      <rect
                        x="-19"
                        y="-9.5"
                        width="38"
                        height="19"
                        rx="5"
                        fill={active ? '#f8fafc' : '#fef2f2'}
                        stroke={active ? '#e2e8f0' : '#fecaca'}
                        strokeWidth="1"
                      />
                      <text
                        x="0"
                        y="3.5"
                        textAnchor="middle"
                        fontSize="9.5"
                        fontFamily="IBM Plex Mono, monospace"
                        fill={active ? '#64748b' : '#b91c1c'}
                      >
                        {active ? `${a}↔${b}` : '✕'}
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* Animated In-Flight JSON-Line Packets */}
              {snapshot.packets.map((pkt) => {
                const vf = snapshot.validators[pkt.from];
                const vt = snapshot.validators[pkt.to];
                const rawT = (nowMs - pkt.startedAt) / pkt.durationMs;
                if (rawT < 0 || rawT > 1) return null;
                // Dropped packets stop midway and fade out
                const t = pkt.dropped ? Math.min(rawT * 0.55, 0.45) : rawT;
                const opacity = pkt.dropped ? Math.max(0, 1 - rawT * 1.4) : 1;
                const x = vf.x + (vt.x - vf.x) * t;
                const y = vf.y + (vt.y - vf.y) * t;
                const color = pkt.dropped ? '#dc2626' : PACKET_COLOR[pkt.kind];

                return (
                  <g key={pkt.id} transform={`translate(${x}, ${y})`} style={{ opacity }}>
                    <circle r="4.5" fill={color} />
                    <rect
                      x="-20"
                      y="-21"
                      width="40"
                      height="14"
                      rx="3"
                      fill="#ffffff"
                      stroke={color}
                      strokeWidth="0.9"
                    />
                    <text
                      x="0"
                      y="-11.5"
                      textAnchor="middle"
                      fontSize="8.5"
                      fontWeight="600"
                      fontFamily="IBM Plex Mono, monospace"
                      fill={color}
                    >
                      {pkt.dropped ? 'DROP' : PACKET_LABEL[pkt.kind]}
                    </text>
                  </g>
                );
              })}

              {/* 4 Validator Nodes */}
              {NODE_IDS.map((id) => {
                const v = snapshot.validators[id];
                const n = snapshot.nodes[id];
                const isProposer = snapshot.currentProposer === id && n.online;
                const isSelected = selectedNode === id;
                const stake = n.stakes[id];
                const stakePct = totalStake > 0 ? Math.round((stake / totalStake) * 100) : 0;
                const height = n.chain.length - 1;
                const borderColor = !n.online
                  ? '#cbd5e1'
                  : n.slashedCount[id] > 0 && n.stakes[id] === 0
                    ? '#dc2626'
                    : isSelected
                      ? '#0284c7'
                      : isProposer
                        ? '#0f172a'
                        : '#cbd5e1';

                return (
                  <g
                    key={id}
                    transform={`translate(${v.x}, ${v.y})`}
                    onClick={() => setSelectedNode(id)}
                    className="cursor-pointer"
                    role="button"
                    aria-label={`Выбрать ${v.name}`}
                  >
                    {/* Active proposer subtle outer ring */}
                    {isProposer && (
                      <rect
                        x="-79"
                        y="-51"
                        width="158"
                        height="102"
                        rx="16"
                        fill="none"
                        stroke="#0284c7"
                        strokeWidth="1.25"
                        strokeOpacity="0.65"
                        strokeDasharray="4 4"
                      />
                    )}
                    <rect
                      x="-72"
                      y="-44"
                      width="144"
                      height="88"
                      rx="12"
                      fill={n.online ? '#ffffff' : '#f1f5f9'}
                      stroke={borderColor}
                      strokeWidth={isSelected || isProposer ? 1.8 : 1.1}
                      filter={n.online ? 'url(#tc-node-shadow)' : undefined}
                    />
                    <text
                      x="-56"
                      y="-19"
                      fontSize="14"
                      fontWeight="700"
                      fontFamily="Manrope, sans-serif"
                      fill={n.online ? '#0b1220' : '#64748b'}
                    >
                      {v.name}
                    </text>
                    <text
                      x="56"
                      y="-19"
                      textAnchor="end"
                      fontSize="10.5"
                      fontFamily="IBM Plex Mono, monospace"
                      fill="#94a3b8"
                    >
                      :{v.port}
                    </text>
                    <text
                      x="-56"
                      y="1"
                      fontSize="11"
                      fontWeight="500"
                      fontFamily="Manrope, sans-serif"
                      fill={
                        !n.online
                          ? '#b91c1c'
                          : isProposer
                            ? '#0284c7'
                            : n.slashedCount[id] > 0
                              ? '#b45309'
                              : '#059669'
                      }
                    >
                      {!n.online
                        ? 'Не в сети'
                        : isProposer
                          ? 'Автор слота'
                          : n.slashedCount[id] > 0
                            ? `Штраф (${n.slashedCount[id]})`
                            : 'В сети'}
                    </text>
                    <text
                      x="-56"
                      y="24"
                      fontSize="11"
                      fontFamily="IBM Plex Mono, monospace"
                      fill="#475569"
                    >
                      #{height}
                    </text>
                    <text
                      x="56"
                      y="24"
                      textAnchor="end"
                      fontSize="11"
                      fontFamily="IBM Plex Mono, monospace"
                      fill="#0b1220"
                    >
                      {stake} TC · {stakePct}%
                    </text>
                    {/* Quiet 3px proportional stake-share bar */}
                    <rect x="-56" y="32" width="112" height="3" rx="1.5" fill="#f1f5f9" />
                    <rect
                      x="-56"
                      y="32"
                      width={Math.max(0, Math.round((112 * stakePct) / 100))}
                      height="3"
                      rx="1.5"
                      fill={
                        !n.online
                          ? '#cbd5e1'
                          : isProposer
                            ? '#0284c7'
                            : n.slashedCount[id] > 0
                              ? '#d97706'
                              : '#334155'
                      }
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Packet Legend + Selected Node Inspector */}
          <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-4 text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-600" />
                TX транзакция
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-900" />
                BLK блок
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                VOTE голос
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-600" />
                SYNC догон цепи
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-600" />
                SLASH штраф
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-slate-500 font-mono truncate max-w-[260px]">
                {activeValCfg.name}: {shortHex(activeValCfg.pubKey, 8, 6)}
              </span>
              <button
                onClick={() => onToggleNode(selectedNode)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {activeNodeInfo.online ? (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-red-600" />
                    Отключить {selectedNode}
                  </>
                ) : (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-emerald-600" />
                    Включить {selectedNode}
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Right Zone: Control Deck & Live Packet Stream */}
        <aside className="lg:col-span-4 flex flex-col gap-6">
          {/* Scenarios & Transport Sliders */}
          <div className="surface-card rounded-2xl p-6 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Сценарии проверки сети</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Запустите сбой или атаку и наблюдайте реакцию узлов
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={onSplit2v2}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                Разделить 2+2
              </button>
              <button
                onClick={onIsolateD}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <WifiOff className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                Изолировать D
              </button>
              <button
                onClick={onDoubleSpend}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <CopyCheck className="w-3.5 h-3.5 text-red-600 shrink-0" />
                Двойная трата
              </button>
              <button
                onClick={() => onDoubleVote(selectedNode)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
                Двойной голос {selectedNode}
              </button>
            </div>

            <button
              onClick={onHeal}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Восстановить все 6 связей и синхронизировать
            </button>

            <div className="pt-3 border-t border-slate-100 space-y-3.5">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <label htmlFor="latency-slider" className="text-slate-600 font-medium">
                    Задержка сети
                  </label>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {snapshot.config.latencyMs} мс
                  </span>
                </div>
                <input
                  id="latency-slider"
                  type="range"
                  min={80}
                  max={900}
                  step={20}
                  value={snapshot.config.latencyMs}
                  onChange={(e) => onUpdateConfig({ latencyMs: Number(e.target.value) })}
                  className="w-full accent-sky-600 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <label htmlFor="drop-slider" className="text-slate-600 font-medium">
                    Потеря пакетов
                  </label>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {snapshot.config.dropRatePct}%
                  </span>
                </div>
                <input
                  id="drop-slider"
                  type="range"
                  min={0}
                  max={60}
                  step={5}
                  value={snapshot.config.dropRatePct}
                  onChange={(e) => onUpdateConfig({ dropRatePct: Number(e.target.value) })}
                  className="w-full accent-sky-600 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Live Message Stream */}
          <div className="surface-card rounded-2xl overflow-hidden flex-1 flex flex-col min-h-[260px] max-h-[340px]">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Журнал сообщений</h2>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {snapshot.logs.length} событий
              </span>
            </div>
            <div className="flex-1 overflow-y-auto thin-scroll divide-y divide-slate-100 px-5">
              {snapshot.logs.slice(0, 28).map((entry) => (
                <div key={entry.id} className="py-2.5 text-xs">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`font-mono ${LOG_KIND_STYLE[entry.kind] ?? 'text-slate-700'}`}>
                      {entry.kind}
                      {entry.from ? ` · ${entry.from}${entry.to ? `→${entry.to}` : ''}` : ''}
                    </span>
                    <span className="font-mono text-slate-400 tabular-nums shrink-0">
                      {entry.time}
                    </span>
                  </div>
                  <p className="text-slate-800 mt-0.5 leading-snug">{entry.summary}</p>
                  {entry.detail && (
                    <p className="text-slate-500 mt-0.5 font-mono text-[11px]">{entry.detail}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* Full-Width 4-Column Metric Strip */}
      <div className="surface-card rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
        <div className="px-6 py-4">
          <div className="text-xs text-slate-500">Текущая высота цепи</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              #{refNode.chain.length - 1}
            </span>
            <span className="text-xs text-slate-500">узел {refNode.id}</span>
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-xs text-slate-500">Порог кворума (&gt; ⅔ залога)</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {threshold} / {totalStake}
            </span>
            <span className="text-xs text-slate-500">TC</span>
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-xs text-slate-500">Пакетов доставлено / потеряно</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {snapshot.stats.deliveredPackets}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              / {snapshot.stats.droppedPackets}
            </span>
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-xs text-slate-500">Отклонено трат / штрафов</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {snapshot.stats.rejectedTxs}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              / {snapshot.stats.slashingEvents}
            </span>
          </div>
        </div>
      </div>

      {/* Node Balances & Stakes Compact Table */}
      <section className="surface-card rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#0b1220]">Состояние всех 4 узлов</h2>
          <span className="text-xs text-slate-500">Нажмите на строку, чтобы выбрать узел</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs text-slate-500 text-left">
                <th className="py-3 px-6 font-medium">Узел</th>
                <th className="py-3 px-4 font-medium">Статус</th>
                <th className="py-3 px-4 font-medium text-right">Высота</th>
                <th className="py-3 px-4 font-medium text-right">Залог</th>
                <th className="py-3 px-4 font-medium text-right">Баланс</th>
                <th className="py-3 px-4 font-medium text-right">Мемпул</th>
                <th className="py-3 px-6 font-medium">Последнее действие</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {NODE_IDS.map((id) => {
                const n = snapshot.nodes[id];
                const v = snapshot.validators[id];
                const behind = n.chain.length < refNode.chain.length;
                return (
                  <tr
                    key={id}
                    onClick={() => setSelectedNode(id)}
                    className={`cursor-pointer transition-colors ${
                      selectedNode === id ? 'bg-sky-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3 px-6 whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{v.name}</span>
                      <span className="ml-2 font-mono text-xs text-slate-500">
                        {v.host}:{v.port}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs">
                      <span
                        className={
                          !n.online
                            ? 'text-red-700 font-medium'
                            : behind
                              ? 'text-amber-700 font-medium'
                              : 'text-emerald-700 font-medium'
                        }
                      >
                        {!n.online ? 'Отключён' : behind ? 'Отстаёт' : 'Синхронно'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      #{n.chain.length - 1}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {n.stakes[id]} TC
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {n.balances[id]} TC
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {n.mempool.length}
                    </td>
                    <td className="py-3 px-6 text-xs text-slate-600 max-w-[320px] truncate">
                      {n.lastAction}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
