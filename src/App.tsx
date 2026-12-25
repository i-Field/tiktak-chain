/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { NetworkSnapshot, TimechainNetworkEngine } from './core/network';
import { NetworkStage } from './components/NetworkStage';
import { BlocksExplorer } from './components/BlocksExplorer';
import { LabView } from './components/LabView';
import { PythonCodeView } from './components/PythonCodeView';

type TabKey = 'network' | 'blocks' | 'lab' | 'code';

const NAV_ITEMS: Array<{ key: TabKey; label: string }> = [
  { key: 'network', label: 'Сеть' },
  { key: 'blocks', label: 'Блоки' },
  { key: 'lab', label: 'Операции' },
  { key: 'code', label: 'Python-код' },
];

export default function App() {
  const engineRef = useRef<TimechainNetworkEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new TimechainNetworkEngine();
  }

  const [snapshot, setSnapshot] = useState<NetworkSnapshot>(() =>
    engineRef.current!.getSnapshot(),
  );
  const [tab, setTab] = useState<TabKey>('network');

  useEffect(() => {
    const engine = engineRef.current!;
    const unsubscribe = engine.subscribe((snap) => setSnapshot(snap));
    engine.start();
    return () => {
      unsubscribe();
      engine.destroy();
    };
  }, []);

  const engine = engineRef.current!;

  return (
    <div className="min-h-screen text-slate-100 flex flex-col">
      {/* Top Bar Contract: exactly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-20 bg-[#0b1026]/85 backdrop-blur-md border-b border-[#253061]/80">
        <div className="max-w-[1260px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark matching user SVG */}
          <button
            onClick={() => setTab('network')}
            className="font-mono text-[17px] font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            timechain<span className="text-[#35e0c2]">-lab</span>
          </button>

          {/* Zone 2: 4 clean single-line text navigation links */}
          <nav
            className="flex items-center gap-7 overflow-x-auto no-scrollbar h-full"
            aria-label="Разделы"
          >
            {NAV_ITEMS.map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => setTab(item.key)}
                  className={`relative h-full inline-flex items-center text-[13.5px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'text-white' : 'text-[#aab4d6] hover:text-white'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#35e0c2] rounded-t-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action button */}
          <button
            onClick={() => engine.setRunning(!snapshot.running)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              snapshot.running
                ? 'text-[#ffb547] bg-[#ffb547]/10 border border-[#ffb547]/45 hover:bg-[#ffb547]/20'
                : 'text-[#0b1026] bg-[#35e0c2] hover:bg-[#2ecdb1]'
            }`}
          >
            {snapshot.running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {snapshot.running ? 'Пауза' : 'Запустить'}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1260px] w-full mx-auto px-6 py-7">
        {tab === 'network' && (
          <NetworkStage
            snapshot={snapshot}
            onToggleRunning={() => engine.setRunning(!snapshot.running)}
            onStepSlot={() => engine.stepSlotNow()}
            onReset={() => engine.reset()}
            onToggleLink={(a, b) => engine.toggleLink(a, b)}
            onToggleNode={(id) => engine.toggleNodeOnline(id)}
            onSplit2v2={() => engine.applyScenarioSplit2v2()}
            onIsolateD={() => engine.applyScenarioIsolateD()}
            onHeal={() => engine.healNetwork()}
            onDoubleVote={(id) => engine.triggerDoubleVoteDemo(id)}
            onDoubleSpend={() => engine.triggerDoubleSpendDemo('A')}
            onUpdateConfig={(partial) => engine.updateConfig(partial)}
            onOpenBlocks={() => setTab('blocks')}
          />
        )}

        {tab === 'blocks' && (
          <BlocksExplorer
            snapshot={snapshot}
            onVerifyNode={(id) => engine.verifyNodeChain(id)}
            onExportJson={(id) => engine.exportLedgerJson(id)}
          />
        )}

        {tab === 'lab' && (
          <LabView
            snapshot={snapshot}
            onSubmitTx={(from, to, amount, fee) => engine.submitTransaction(from, to, amount, fee)}
            onDoubleSpend={(attacker) => engine.triggerDoubleSpendDemo(attacker)}
            onDoubleVote={(offender) => engine.triggerDoubleVoteDemo(offender)}
          />
        )}

        {tab === 'code' && <PythonCodeView />}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#253061]/70 bg-[#0b1026]/65">
        <div className="max-w-[1260px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#aab4d6]">
          <span className="font-mono">
            timechain<span className="text-[#35e0c2]">-lab</span> · учебный прототип сети из 4 узлов (Ed25519 · PoS · кворум &gt; ⅔)
          </span>
          <button
            onClick={() => setTab('code')}
            className="text-[#35e0c2] hover:text-white underline underline-offset-4 cursor-pointer transition-colors"
          >
            Скачать timechain_net.py (asyncio)
          </button>
        </div>
      </footer>
    </div>
  );
}
