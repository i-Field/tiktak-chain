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
import viceBannerImg from '../assets/images/vice_twilight_banner_1798196661358.jpg';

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
  onOpenBlocks: () => void;
}

const PACKET_COLOR: Record<PacketKind, string> = {
  TX: '#35e0c2',
  PROPOSE: '#ffb547',
  VOTE: '#6ee7b7',
  SYNC_REQ: '#93c5fd',
  SYNC_RESP: '#93c5fd',
  SLASH: '#ff5c8a',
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
  TX: 'text-[#35e0c2]',
  PROPOSE: 'text-[#ffb547]',
  VOTE: 'text-emerald-300',
  FINALIZE: 'text-[#35e0c2] font-semibold',
  SYNC_REQ: 'text-sky-300',
  SYNC_RESP: 'text-sky-300',
  SLASH: 'text-[#ff5c8a] font-semibold',
  REJECT: 'text-[#ff5c8a]',
  SYSTEM: 'text-[#aab4d6]',
};

const BANNER_SRC = viceBannerImg;

export const NetworkStage: React.FC<NetworkStageProps> = ({
  snapshot,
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
  onOpenBlocks,
}) => {
  const [nowMs, setNowMs] = useState(() => performance.now());
  const [selectedNode, setSelectedNode] = useState<NodeId>('A');
  const [bannerError, setBannerError] = useState(false);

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

  const onlineStake = NODE_IDS.reduce(
    (sum, id) => sum + (snapshot.nodes[id].online ? refNode.stakes[id] : 0),
    0,
  );
  const activeNodeInfo = snapshot.nodes[selectedNode];
  const activeValCfg = snapshot.validators[selectedNode];

  // Show the latest 4 blocks in the hero banner chain motif (matching user's SVG #0 — #1 — #2 — #3)
  const latestBlocks = refNode.chain.slice(-4);

  return (
    <div className="space-y-6">
      {/* GTA 6 Vice City × timechain-lab Hero Banner */}
      <section className="relative rounded-2xl overflow-hidden border border-[#253061] min-h-[198px] flex flex-col justify-between">
        {/* Background gradient fallback + generated Vice City twilight art */}
        <div
          className="absolute inset-0"
          style={{
            background: 'linear-gradient(125deg, #0b1026 0%, #17123a 55%, #24124a 100%)',
          }}
        />
        {!bannerError && (
          <img
            src={BANNER_SRC}
            alt="Ночной горизонт в стиле Vice City"
            referrerPolicy="no-referrer"
            onError={() => setBannerError(true)}
            className="absolute inset-0 w-full h-full object-cover object-right opacity-85"
          />
        )}
        {/* Measured contrast scrim so white/teal text stays razor sharp */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0b1026]/95 via-[#0b1026]/78 to-[#0b1026]/20" />

        {/* Banner Content */}
        <div className="relative z-10 px-7 py-6 md:px-9 md:py-7 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="max-w-xl">
            <h1 className="font-mono text-3xl sm:text-4xl md:text-[44px] font-bold tracking-tight leading-none text-white">
              timechain<span className="text-[#35e0c2]">-lab</span>
            </h1>
            <p className="font-mono text-xs sm:text-sm text-[#aab4d6] mt-2.5 tracking-wide">
              Proof-of-Stake · time slots · pure Python
            </p>
          </div>

          {/* Live 4-block chain strip echoing the user's SVG motif */}
          <button
            onClick={onOpenBlocks}
            className="group flex items-center gap-0 self-start md:self-center cursor-pointer"
            title="Открыть реестр блоков"
          >
            {latestBlocks.map((b, idx) => {
              const isTip = idx === latestBlocks.length - 1;
              return (
                <React.Fragment key={b.hash}>
                  {idx > 0 && (
                    <span className="w-6 sm:w-9 h-[2.5px] bg-[#35e0c2] shrink-0" aria-hidden="true" />
                  )}
                  <span
                    className={`w-[58px] h-[44px] sm:w-[68px] sm:h-[48px] rounded-[11px] flex items-center justify-center font-mono text-sm font-semibold tabular-nums transition-transform group-hover:scale-[1.03] bg-[#141b3d]/92 border-2 ${
                      isTip
                        ? 'border-[#ffb547] text-[#ffb547] shadow-[0_0_20px_rgba(255,181,71,0.2)]'
                        : 'border-[#35e0c2] text-white'
                    }`}
                  >
                    #{b.height}
                  </span>
                </React.Fragment>
              );
            })}
          </button>
        </div>
      </section>

      {/* Main 2-Zone Sandbox */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Zone: Interactive 4-Node Mesh Stage */}
        <section className="lg:col-span-8 surface-card rounded-2xl overflow-hidden flex flex-col">
          {/* Stage Toolbar */}
          <div className="px-5 py-4 border-b border-[#253061]/70 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold text-white tracking-tight">
                Топология asyncio TCP-сети
              </h2>
              <p className="text-xs text-[#aab4d6] mt-0.5 tabular-nums">
                4 узла · 127.0.0.1:9001–9004 · Активных связей: {activeLinksCount}/6 · Клик по линии рвёт канал
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div
                className="flex items-center bg-[#0b1026] border border-[#253061] p-0.5 rounded-lg"
                role="group"
                aria-label="Скорость слота"
              >
                {([1, 2, 5] as const).map((spd) => (
                  <button
                    key={spd}
                    onClick={() => onUpdateConfig({ speedMultiplier: spd })}
                    className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                      snapshot.config.speedMultiplier === spd
                        ? 'bg-[#35e0c2] text-[#0b1026]'
                        : 'text-[#aab4d6] hover:text-white'
                    }`}
                  >
                    {spd}×
                  </button>
                ))}
              </div>
              <button
                onClick={onStepSlot}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#141b3d] border border-[#2d3b75] rounded-lg hover:border-[#35e0c2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5 text-[#35e0c2]" />
                Шаг слота
              </button>
              <button
                onClick={onReset}
                title="Сбросить сеть к генезис-блоку"
                aria-label="Сбросить сеть"
                className="inline-flex items-center justify-center w-8 h-8 text-[#aab4d6] bg-[#141b3d] border border-[#2d3b75] rounded-lg hover:text-white hover:border-[#ffb547] transition-colors shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Slot progress strip */}
          <div className="px-5 py-3 border-b border-[#253061]/60 bg-[#0d122b]/70">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#aab4d6] mb-2 tabular-nums">
              <span>
                Слот <strong className="font-mono text-white">#{snapshot.currentSlot}</strong>
                <span className="mx-2 text-[#2d3b75]">·</span>
                Автор блока:{' '}
                <strong className="text-[#ffb547]">
                  Узел {snapshot.currentProposer} (:{snapshot.validators[snapshot.currentProposer].port})
                </strong>
              </span>
              <span className="font-mono">
                <span className={onlineStake >= threshold ? 'text-[#35e0c2]' : 'text-[#ff5c8a]'}>
                  {onlineStake >= threshold
                    ? `Кворум достижим: ${onlineStake}/${totalStake} TC`
                    : `Залог в сети ${onlineStake}/${totalStake} TC (< ${threshold})`}
                </span>
                <span className="mx-2 text-[#2d3b75]">·</span>
                <span className="text-white">{slotRemainingSec.toFixed(1)} с</span>
              </span>
            </div>
            <div className="h-1.5 bg-[#1b244d] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#35e0c2] to-[#ffb547] transition-[width] duration-100 ease-linear"
                style={{ width: `${slotPct}%` }}
              />
            </div>
          </div>

          {/* Interactive SVG Mesh Canvas */}
          <div className="relative flex-1 min-h-[390px] bg-[#0e1430] px-2 py-2 flex items-center justify-center">
            <svg
              viewBox="0 0 640 420"
              className="w-full h-full max-h-[430px] select-none"
              role="img"
              aria-label="Схема сети из четырёх узлов timechain-lab"
            >
              <defs>
                <pattern id="tc-grid-dark" width="26" height="26" patternUnits="userSpaceOnUse">
                  <circle cx="1.2" cy="1.2" r="0.9" fill="#253061" />
                </pattern>
                <filter id="tc-glow-teal" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#35e0c2" floodOpacity="0.28" />
                </filter>
                <filter id="tc-glow-amber" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="0" stdDeviation="5" floodColor="#ffb547" floodOpacity="0.32" />
                </filter>
              </defs>
              <rect x="0" y="0" width="640" height="420" fill="url(#tc-grid-dark)" />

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
                      stroke={active ? '#35e0c2' : '#ff5c8a'}
                      strokeOpacity={active ? 0.32 : 0.75}
                      strokeWidth={active ? 1.8 : 1.5}
                      strokeDasharray={active ? undefined : '6 5'}
                      className="transition-all group-hover:stroke-[#ffb547] group-hover:stroke-opacity-100"
                    />
                    <g transform={`translate(${lx}, ${ly})`}>
                      <rect
                        x="-19"
                        y="-9.5"
                        width="38"
                        height="19"
                        rx="5"
                        fill={active ? '#141b3d' : '#2c1229'}
                        stroke={active ? '#2b3973' : '#ff5c8a'}
                        strokeWidth="1"
                      />
                      <text
                        x="0"
                        y="3.5"
                        textAnchor="middle"
                        fontSize="9.5"
                        fontFamily="IBM Plex Mono, monospace"
                        fill={active ? '#aab4d6' : '#ff8fb0'}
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
                const t = pkt.dropped ? Math.min(rawT * 0.55, 0.45) : rawT;
                const opacity = pkt.dropped ? Math.max(0, 1 - rawT * 1.4) : 1;
                const x = vf.x + (vt.x - vf.x) * t;
                const y = vf.y + (vt.y - vf.y) * t;
                const color = pkt.dropped ? '#ff5c8a' : PACKET_COLOR[pkt.kind];

                return (
                  <g key={pkt.id} transform={`translate(${x}, ${y})`} style={{ opacity }}>
                    <circle r="4.5" fill={color} />
                    <rect
                      x="-20"
                      y="-21"
                      width="40"
                      height="14"
                      rx="3.5"
                      fill="#0b1026"
                      stroke={color}
                      strokeWidth="1"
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
                  ? '#3a4678'
                  : n.slashedCount[id] > 0 && n.stakes[id] === 0
                    ? '#ff5c8a'
                    : isProposer
                      ? '#ffb547'
                      : isSelected
                        ? '#35e0c2'
                        : '#2f3d7a';

                return (
                  <g
                    key={id}
                    transform={`translate(${v.x}, ${v.y})`}
                    onClick={() => setSelectedNode(id)}
                    className="cursor-pointer"
                    role="button"
                    aria-label={`Выбрать ${v.name}`}
                  >
                    {isProposer && (
                      <rect
                        x="-80"
                        y="-52"
                        width="160"
                        height="104"
                        rx="16"
                        fill="none"
                        stroke="#ffb547"
                        strokeWidth="1.4"
                        strokeOpacity="0.65"
                        strokeDasharray="5 4"
                      />
                    )}
                    <rect
                      x="-72"
                      y="-44"
                      width="144"
                      height="88"
                      rx="12"
                      fill={n.online ? '#141b3d' : '#10142b'}
                      stroke={borderColor}
                      strokeWidth={isSelected || isProposer ? 2.2 : 1.5}
                      filter={
                        isProposer
                          ? 'url(#tc-glow-amber)'
                          : isSelected && n.online
                            ? 'url(#tc-glow-teal)'
                            : undefined
                      }
                    />
                    <text
                      x="-56"
                      y="-19"
                      fontSize="14"
                      fontWeight="700"
                      fontFamily="Manrope, sans-serif"
                      fill={n.online ? '#ffffff' : '#64748b'}
                    >
                      {v.name}
                    </text>
                    <text
                      x="56"
                      y="-19"
                      textAnchor="end"
                      fontSize="10.5"
                      fontFamily="IBM Plex Mono, monospace"
                      fill="#aab4d6"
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
                          ? '#ff5c8a'
                          : isProposer
                            ? '#ffb547'
                            : n.slashedCount[id] > 0
                              ? '#ffb547'
                              : '#35e0c2'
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
                      fill="#aab4d6"
                    >
                      #{height}
                    </text>
                    <text
                      x="56"
                      y="24"
                      textAnchor="end"
                      fontSize="11"
                      fontFamily="IBM Plex Mono, monospace"
                      fill="#ffffff"
                    >
                      {stake} TC · {stakePct}%
                    </text>
                    <rect x="-56" y="32" width="112" height="3.5" rx="1.75" fill="#232e61" />
                    <rect
                      x="-56"
                      y="32"
                      width={Math.max(0, Math.round((112 * stakePct) / 100))}
                      height="3.5"
                      rx="1.75"
                      fill={
                        !n.online
                          ? '#475569'
                          : isProposer
                            ? '#ffb547'
                            : n.slashedCount[id] > 0
                              ? '#ff5c8a'
                              : '#35e0c2'
                      }
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Packet Legend + Selected Node Control */}
          <div className="px-5 py-3.5 border-t border-[#253061]/70 bg-[#0d122b]/70 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-4 text-[#aab4d6]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#35e0c2]" />
                TX
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#ffb547]" />
                BLK
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-300" />
                VOTE
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-300" />
                SYNC
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#ff5c8a]" />
                SLASH
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[#aab4d6] font-mono truncate max-w-[260px]">
                {activeValCfg.name}: {shortHex(activeValCfg.pubKey, 8, 6)}
              </span>
              <button
                onClick={() => onToggleNode(selectedNode)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-[#2d3b75] bg-[#141b3d] text-white hover:border-[#35e0c2] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {activeNodeInfo.online ? (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-[#ff5c8a]" />
                    Отключить {selectedNode}
                  </>
                ) : (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-[#35e0c2]" />
                    Включить {selectedNode}
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Right Zone: Control Deck & Live Packet Stream */}
        <aside className="lg:col-span-4 flex flex-col gap-6">
          <div className="surface-card rounded-2xl p-6 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-white">Сценарии проверки сети</h2>
              <p className="text-xs text-[#aab4d6] mt-0.5">
                Запустите сбой или атаку и наблюдайте реакцию узлов
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={onSplit2v2}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#141b3d] border border-[#2d3b75] rounded-lg hover:border-[#ffb547] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5 text-[#ffb547] shrink-0" />
                Разделить 2+2
              </button>
              <button
                onClick={onIsolateD}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#141b3d] border border-[#2d3b75] rounded-lg hover:border-[#35e0c2] transition-colors whitespace-nowrap cursor-pointer"
              >
                <WifiOff className="w-3.5 h-3.5 text-[#aab4d6] shrink-0" />
                Изолировать D
              </button>
              <button
                onClick={onDoubleSpend}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#141b3d] border border-[#2d3b75] rounded-lg hover:border-[#ff5c8a] transition-colors whitespace-nowrap cursor-pointer"
              >
                <CopyCheck className="w-3.5 h-3.5 text-[#ff5c8a] shrink-0" />
                Двойная трата
              </button>
              <button
                onClick={() => onDoubleVote(selectedNode)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#141b3d] border border-[#2d3b75] rounded-lg hover:border-[#ff5c8a] transition-colors whitespace-nowrap cursor-pointer"
              >
                <ShieldAlert className="w-3.5 h-3.5 text-[#ff5c8a] shrink-0" />
                Двойной голос {selectedNode}
              </button>
            </div>

            <button
              onClick={onHeal}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0b1026] bg-[#35e0c2] rounded-lg hover:bg-[#2ecdb1] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Восстановить все 6 связей и синхронизировать
            </button>

            <div className="pt-3 border-t border-[#253061]/70 space-y-3.5">
              <div>
                <div className="flex justify-between text-xs mb-2">
                  <label htmlFor="latency-slider" className="text-[#aab4d6] font-medium">
                    Задержка сети
                  </label>
                  <span className="font-mono text-white tabular-nums">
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
                  className="w-full tc-slider cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-2">
                  <label htmlFor="drop-slider" className="text-[#aab4d6] font-medium">
                    Потеря пакетов
                  </label>
                  <span className="font-mono text-white tabular-nums">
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
                  className="w-full tc-slider cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Live Message Stream */}
          <div className="surface-card rounded-2xl overflow-hidden flex-1 flex flex-col min-h-[260px] max-h-[340px]">
            <div className="px-5 py-3.5 border-b border-[#253061]/70 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Журнал сообщений</h2>
              <span className="text-xs font-mono text-[#aab4d6] tabular-nums">
                {snapshot.logs.length} событий
              </span>
            </div>
            <div className="flex-1 overflow-y-auto thin-scroll divide-y divide-[#253061]/50 px-5">
              {snapshot.logs.slice(0, 28).map((entry) => (
                <div key={entry.id} className="py-2.5 text-xs">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`font-mono ${LOG_KIND_STYLE[entry.kind] ?? 'text-[#aab4d6]'}`}>
                      {entry.kind}
                      {entry.from ? ` · ${entry.from}${entry.to ? `→${entry.to}` : ''}` : ''}
                    </span>
                    <span className="font-mono text-[#6c7ab0] tabular-nums shrink-0">
                      {entry.time}
                    </span>
                  </div>
                  <p className="text-slate-100 mt-0.5 leading-snug">{entry.summary}</p>
                  {entry.detail && (
                    <p className="text-[#aab4d6]/85 mt-0.5 font-mono text-[11px]">{entry.detail}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* Full-Width 4-Column Metric Strip */}
      <div className="surface-card rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#253061]/70">
        <div className="px-6 py-4">
          <div className="text-xs text-[#aab4d6]">Текущая высота цепи</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#ffb547] font-mono tabular-nums">
              #{refNode.chain.length - 1}
            </span>
            <span className="text-xs text-[#aab4d6]">узел {refNode.id}</span>
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-xs text-[#aab4d6]">Порог кворума (&gt; ⅔ залога)</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#35e0c2] font-mono tabular-nums">
              {threshold} / {totalStake}
            </span>
            <span className="text-xs text-[#aab4d6]">TC</span>
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-xs text-[#aab4d6]">Пакетов доставлено / потеряно</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-white font-mono tabular-nums">
              {snapshot.stats.deliveredPackets}
            </span>
            <span className="text-xs text-[#aab4d6] font-mono tabular-nums">
              / {snapshot.stats.droppedPackets}
            </span>
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="text-xs text-[#aab4d6]">Отклонено трат / штрафов</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#ff5c8a] font-mono tabular-nums">
              {snapshot.stats.rejectedTxs}
            </span>
            <span className="text-xs text-[#aab4d6] font-mono tabular-nums">
              / {snapshot.stats.slashingEvents}
            </span>
          </div>
        </div>
      </div>

      {/* Node Balances & Stakes Compact Table */}
      <section className="surface-card rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#253061]/70 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white">Состояние всех 4 узлов</h2>
          <span className="text-xs text-[#aab4d6]">Нажмите на строку, чтобы выбрать узел</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#253061]/60 text-xs text-[#aab4d6] text-left">
                <th className="py-3 px-6 font-medium">Узел</th>
                <th className="py-3 px-4 font-medium">Статус</th>
                <th className="py-3 px-4 font-medium text-right">Высота</th>
                <th className="py-3 px-4 font-medium text-right">Залог</th>
                <th className="py-3 px-4 font-medium text-right">Баланс</th>
                <th className="py-3 px-4 font-medium text-right">Мемпул</th>
                <th className="py-3 px-6 font-medium">Последнее действие</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#253061]/50">
              {NODE_IDS.map((id) => {
                const n = snapshot.nodes[id];
                const v = snapshot.validators[id];
                const behind = n.chain.length < refNode.chain.length;
                return (
                  <tr
                    key={id}
                    onClick={() => setSelectedNode(id)}
                    className={`cursor-pointer transition-colors ${
                      selectedNode === id ? 'bg-[#35e0c2]/10' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <td className="py-3 px-6 whitespace-nowrap">
                      <span className="font-semibold text-white">{v.name}</span>
                      <span className="ml-2 font-mono text-xs text-[#aab4d6]">
                        {v.host}:{v.port}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs">
                      <span
                        className={
                          !n.online
                            ? 'text-[#ff5c8a] font-medium'
                            : behind
                              ? 'text-[#ffb547] font-medium'
                              : 'text-[#35e0c2] font-medium'
                        }
                      >
                        {!n.online ? 'Отключён' : behind ? 'Отстаёт' : 'Синхронно'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-white">
                      #{n.chain.length - 1}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-white">
                      {n.stakes[id]} TC
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#aab4d6]">
                      {n.balances[id]} TC
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#aab4d6]">
                      {n.mempool.length}
                    </td>
                    <td className="py-3 px-6 text-xs text-[#aab4d6] max-w-[320px] truncate">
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
