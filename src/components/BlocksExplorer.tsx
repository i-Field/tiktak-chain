import React, { useMemo, useState } from 'react';
import { CheckCircle2, XCircle, ShieldCheck, Download } from 'lucide-react';
import {
  NODE_IDS,
  NetworkSnapshot,
  NodeId,
  VerificationReport,
  quorumThreshold,
} from '../core/network';
import { buildMerkleLevels, shortHex } from '../core/crypto';

interface BlocksExplorerProps {
  snapshot: NetworkSnapshot;
  onVerifyNode: (id: NodeId) => VerificationReport;
  onExportJson: (id: NodeId) => string;
}

export const BlocksExplorer: React.FC<BlocksExplorerProps> = ({
  snapshot,
  onVerifyNode,
  onExportJson,
}) => {
  const [nodeId, setNodeId] = useState<NodeId>('A');
  const [selectedHeight, setSelectedHeight] = useState<number | null>(null);
  const [report, setReport] = useState<VerificationReport | null>(null);

  const chain = snapshot.nodes[nodeId].chain;
  const effectiveHeight =
    selectedHeight !== null && selectedHeight < chain.length ? selectedHeight : chain.length - 1;
  const block = chain[effectiveHeight] ?? chain[chain.length - 1];

  const merkleLevels = useMemo(
    () => buildMerkleLevels(block.txs.map((t) => t.id)),
    [block.txs],
  );

  const handleVerify = () => {
    setReport(onVerifyNode(nodeId));
  };

  const handleDownloadJson = () => {
    const json = onExportJson(nodeId);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `timechain_node_${nodeId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="surface-card rounded-2xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-semibold text-white">Реестр блоков и проверка истории</h1>
          <div className="flex items-center bg-[#0b1026] border border-[#253061] p-0.5 rounded-lg">
            {NODE_IDS.map((id) => (
              <button
                key={id}
                onClick={() => {
                  setNodeId(id);
                  setReport(null);
                }}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  nodeId === id
                    ? 'bg-[#35e0c2] text-[#0b1026] font-semibold'
                    : 'text-[#aab4d6] hover:text-white'
                }`}
              >
                Узел {id}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleVerify}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0b1026] bg-[#35e0c2] rounded-lg hover:bg-[#2ecdb1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Проверить всю историю
          </button>
          <button
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#141b3d] border border-[#2d3b75] rounded-lg hover:border-[#ffb547] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#ffb547]" />
            Сохранить JSON
          </button>
        </div>
      </div>

      {/* Verification Report */}
      {report && (
        <section
          className={`border rounded-2xl p-5 backdrop-blur-sm ${
            report.passed
              ? 'bg-[#35e0c2]/10 border-[#35e0c2]/45'
              : 'bg-[#ff5c8a]/10 border-[#ff5c8a]/45'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              {report.passed ? (
                <CheckCircle2 className="w-5 h-5 text-[#35e0c2]" />
              ) : (
                <XCircle className="w-5 h-5 text-[#ff5c8a]" />
              )}
              <h2 className="text-sm font-semibold text-white">
                {report.passed
                  ? `История узла ${nodeId} полностью подтверждена`
                  : `Обнаружено нарушение в истории узла ${nodeId}`}
              </h2>
            </div>
            <span className="text-xs font-mono text-[#aab4d6] tabular-nums">
              {report.blocksChecked} бл. · {report.txsChecked} tx · {report.votesChecked} голосов ·{' '}
              {report.elapsedMs} мс
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {report.checks.map((c) => (
              <div
                key={c.name}
                className="bg-[#0e1430]/90 border border-[#253061] rounded-lg px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-1.5 font-medium text-white">
                  {c.passed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#35e0c2] shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-[#ff5c8a] shrink-0" />
                  )}
                  <span>{c.name}</span>
                </div>
                <p className="text-[#aab4d6] mt-1">{c.detail}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Block List + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 surface-card rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#253061]/70 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Цепь блоков</h2>
            <span className="text-xs font-mono text-[#aab4d6] tabular-nums">
              {chain.length} шт.
            </span>
          </div>
          <div className="divide-y divide-[#253061]/50 max-h-[540px] overflow-y-auto thin-scroll">
            {[...chain].reverse().map((b, revIdx) => {
              const active = b.height === block.height;
              const isTip = revIdx === 0;
              return (
                <button
                  key={b.hash}
                  onClick={() => setSelectedHeight(b.height)}
                  className={`w-full text-left px-5 py-3.5 transition-colors cursor-pointer ${
                    active ? 'bg-[#35e0c2]/12' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={`text-sm font-semibold font-mono tabular-nums ${
                        isTip ? 'text-[#ffb547]' : 'text-white'
                      }`}
                    >
                      Блок #{b.height}
                    </span>
                    <span className="text-xs font-mono text-[#aab4d6] tabular-nums">
                      слот {b.slot}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[#aab4d6] flex items-center gap-2 font-mono">
                    <span>автор {b.proposer}</span>
                    <span className="text-[#2d3b75]">·</span>
                    <span>{b.txs.length} tx</span>
                    <span className="text-[#2d3b75]">·</span>
                    <span className="text-[#35e0c2]">
                      {b.stakeVoted}/{b.totalStakeAtSlot} TC
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-[#6c7ab0]">
                    {shortHex(b.hash, 12, 8)}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right: Block Detail & Merkle Tree */}
        <section className="lg:col-span-8 surface-card rounded-2xl p-6 space-y-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#253061]/70">
            <div>
              <h2 className="text-xl font-semibold text-[#ffb547] font-mono tabular-nums">
                Блок #{block.height}
              </h2>
              <p className="text-xs text-[#aab4d6] mt-1 tabular-nums">
                Слот #{block.slot} · Автор: Узел {block.proposer} · Голосов по залогу:{' '}
                {block.stakeVoted}/{block.totalStakeAtSlot} TC (порог{' '}
                {quorumThreshold(block.totalStakeAtSlot)} TC)
              </p>
            </div>
            <span className="text-xs font-semibold text-[#35e0c2]">Финализирован</span>
          </div>

          <dl className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <dt className="text-[#aab4d6] mb-1.5">Хеш блока (SHA-256)</dt>
              <dd className="font-mono text-white break-all bg-[#0e1430] px-3 py-2 rounded-lg border border-[#253061]">
                {block.hash}
              </dd>
            </div>
            <div>
              <dt className="text-[#aab4d6] mb-1.5">Хеш родителя</dt>
              <dd className="font-mono text-[#cbd5f5] break-all bg-[#0e1430] px-3 py-2 rounded-lg border border-[#253061]">
                {block.prevHash}
              </dd>
            </div>
            <div>
              <dt className="text-[#aab4d6] mb-1.5">Корень дерева Меркла</dt>
              <dd className="font-mono text-[#35e0c2] break-all bg-[#0e1430] px-3 py-2 rounded-lg border border-[#253061]">
                {block.merkleRoot}
              </dd>
            </div>
            <div>
              <dt className="text-[#aab4d6] mb-1.5">Подпись автора (Ed25519)</dt>
              <dd className="font-mono text-[#cbd5f5] break-all bg-[#0e1430] px-3 py-2 rounded-lg border border-[#253061]">
                {shortHex(block.proposerSig, 26, 18)}
              </dd>
            </div>
          </dl>

          {/* Visual Merkle Tree */}
          <div className="pt-4 border-t border-[#253061]/70">
            <h3 className="text-sm font-semibold text-white mb-3.5">Дерево Меркла блока</h3>
            <div className="flex flex-col items-center overflow-x-auto pb-1">
              {[...merkleLevels].reverse().map((level, revIdx) => {
                const isRoot = revIdx === 0;
                const isLast = revIdx === merkleLevels.length - 1;
                return (
                  <React.Fragment key={revIdx}>
                    <div className="flex flex-wrap justify-center gap-2.5">
                      {level.map((h, i) => (
                        <div
                          key={`${revIdx}-${i}`}
                          className={`px-3.5 py-1.5 rounded-lg border font-mono text-[11px] whitespace-nowrap ${
                            isRoot
                              ? 'bg-[#35e0c2]/15 border-[#35e0c2] text-[#35e0c2] font-semibold'
                              : 'bg-[#0e1430] border-[#2d3b75] text-[#aab4d6]'
                          }`}
                        >
                          {isRoot ? 'Root · ' : isLast ? `L${i} · ` : `N${i} · `}
                          {shortHex(h, 6, 4)}
                        </div>
                      ))}
                    </div>
                    {!isLast && <div className="w-px h-4 bg-[#35e0c2]/45" aria-hidden="true" />}
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* Transactions */}
          <div className="pt-4 border-t border-[#253061]/70">
            <h3 className="text-sm font-semibold text-white mb-2">
              Транзакции ({block.txs.length})
            </h3>
            {block.txs.length === 0 ? (
              <p className="text-xs text-[#aab4d6]">Пустой блок консенсуса (без переводов).</p>
            ) : (
              <div className="divide-y divide-[#253061]/50 border border-[#253061] rounded-lg bg-[#0e1430]/70">
                {block.txs.map((tx) => (
                  <div
                    key={tx.id}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-white">
                        {tx.from} → {tx.to}
                      </span>
                      <span className="mx-2 text-[#2d3b75]">·</span>
                      <span className="font-mono text-[#ffb547] tabular-nums">{tx.amount} TC</span>
                      <span className="mx-2 text-[#2d3b75]">·</span>
                      <span className="text-[#aab4d6] font-mono">
                        fee {tx.fee} · nonce {tx.nonce}
                      </span>
                    </div>
                    <span className="font-mono text-[#6c7ab0]">
                      sig {shortHex(tx.signature, 8, 6)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {block.evidence.length > 0 && (
            <div className="pt-4 border-t border-[#253061]/70">
              <h3 className="text-sm font-semibold text-[#ff5c8a] mb-2">
                Доказательства штрафа ({block.evidence.length})
              </h3>
              <div className="space-y-2">
                {block.evidence.map((ev) => (
                  <div
                    key={ev.id}
                    className="bg-[#ff5c8a]/10 border border-[#ff5c8a]/40 rounded-lg px-4 py-3 text-xs space-y-1"
                  >
                    <div className="font-semibold text-white">
                      Двойное голосование узла {ev.offender} в слоте #{ev.slot} · штраф −{ev.penalty} TC
                    </div>
                    <div className="font-mono text-[11px] text-[#ffb0c6]">
                      Голос 1: {shortHex(ev.vote1.blockHash, 8, 6)} (sig {shortHex(ev.vote1.signature, 6, 4)})
                    </div>
                    <div className="font-mono text-[11px] text-[#ffb0c6]">
                      Голос 2: {shortHex(ev.vote2.blockHash, 8, 6)} (sig {shortHex(ev.vote2.signature, 6, 4)})
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quorum Votes */}
          <div className="pt-4 border-t border-[#253061]/70">
            <h3 className="text-sm font-semibold text-white mb-2">
              Подписи кворума Ed25519 ({block.votes.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {block.votes.map((v) => (
                <div
                  key={v.voter}
                  className="flex items-center justify-between px-3.5 py-2 rounded-lg bg-[#0e1430] border border-[#253061] text-xs"
                >
                  <span className="font-medium text-white">Узел {v.voter}</span>
                  <span className="font-mono text-[#35e0c2]">{shortHex(v.signature, 10, 6)}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
