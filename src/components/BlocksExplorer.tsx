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
          <h1 className="text-lg font-semibold text-slate-900">Реестр блоков и проверка истории</h1>
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg">
            {NODE_IDS.map((id) => (
              <button
                key={id}
                onClick={() => {
                  setNodeId(id);
                  setReport(null);
                }}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  nodeId === id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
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
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Проверить всю историю
          </button>
          <button
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Сохранить JSON
          </button>
        </div>
      </div>

      {/* Verification Report */}
      {report && (
        <section
          className={`border rounded-xl p-5 ${
            report.passed ? 'bg-emerald-50/60 border-emerald-200' : 'bg-red-50/60 border-red-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              {report.passed ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-700" />
              ) : (
                <XCircle className="w-5 h-5 text-red-700" />
              )}
              <h2 className="text-sm font-semibold text-slate-900">
                {report.passed
                  ? `История узла ${nodeId} полностью подтверждена`
                  : `Обнаружено нарушение в истории узла ${nodeId}`}
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-600 tabular-nums">
              {report.blocksChecked} бл. · {report.txsChecked} tx · {report.votesChecked} голосов ·{' '}
              {report.elapsedMs} мс
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {report.checks.map((c) => (
              <div
                key={c.name}
                className="bg-white/90 border border-slate-200/80 rounded-lg px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-1.5 font-medium text-slate-900">
                  {c.passed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                  )}
                  <span>{c.name}</span>
                </div>
                <p className="text-slate-600 mt-1">{c.detail}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Block List + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Block List */}
        <aside className="lg:col-span-4 surface-card rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Цепь блоков</h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {chain.length} шт.
            </span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto thin-scroll">
            {[...chain].reverse().map((b) => {
              const active = b.height === block.height;
              return (
                <button
                  key={b.hash}
                  onClick={() => setSelectedHeight(b.height)}
                  className={`w-full text-left px-5 py-3.5 transition-colors cursor-pointer ${
                    active ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                      Блок #{b.height}
                    </span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      слот {b.slot}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-600 flex items-center gap-2 font-mono">
                    <span>автор {b.proposer}</span>
                    <span className="text-slate-300">·</span>
                    <span>{b.txs.length} tx</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-emerald-700">
                      {b.stakeVoted}/{b.totalStakeAtSlot} TC
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] font-mono text-slate-400">
                    {shortHex(b.hash, 12, 8)}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right: Block Detail & Merkle Tree */}
        <section className="lg:col-span-8 surface-card rounded-2xl p-6 space-y-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-xl font-semibold text-slate-900 font-mono tabular-nums">
                Блок #{block.height}
              </h2>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                Слот #{block.slot} · Автор: Узел {block.proposer} · Голосов по залогу:{' '}
                {block.stakeVoted}/{block.totalStakeAtSlot} TC (порог{' '}
                {quorumThreshold(block.totalStakeAtSlot)} TC)
              </p>
            </div>
            <span className="text-xs font-medium text-emerald-700">Финализирован</span>
          </div>

          {/* Cryptographic Hashes */}
          <dl className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <dt className="text-slate-500 mb-1">Хеш блока (SHA-256)</dt>
              <dd className="font-mono text-slate-900 break-all bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
                {block.hash}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 mb-1">Хеш родителя</dt>
              <dd className="font-mono text-slate-700 break-all bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
                {block.prevHash}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 mb-1">Корень дерева Меркла</dt>
              <dd className="font-mono text-slate-900 break-all bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
                {block.merkleRoot}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 mb-1">Подпись автора (Ed25519)</dt>
              <dd className="font-mono text-slate-700 break-all bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
                {shortHex(block.proposerSig, 26, 18)}
              </dd>
            </div>
          </dl>

          {/* Visual Merkle Tree */}
          <div className="pt-4 border-t border-slate-100">
            <h3 className="text-sm font-semibold text-[#0b1220] mb-3.5">Дерево Меркла блока</h3>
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
                              ? 'bg-sky-50/80 border-sky-200 text-sky-900 font-medium'
                              : 'bg-slate-50/90 border-slate-200/80 text-slate-600'
                          }`}
                        >
                          {isRoot ? 'Root · ' : isLast ? `L${i} · ` : `N${i} · `}
                          {shortHex(h, 6, 4)}
                        </div>
                      ))}
                    </div>
                    {!isLast && (
                      <div className="w-px h-4 bg-slate-200" aria-hidden="true" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* Transactions */}
          <div className="pt-4 border-t border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900 mb-2">
              Транзакции ({block.txs.length})
            </h3>
            {block.txs.length === 0 ? (
              <p className="text-xs text-slate-500">Пустой блок консенсуса (без переводов).</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg">
                {block.txs.map((tx) => (
                  <div
                    key={tx.id}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">
                        {tx.from} → {tx.to}
                      </span>
                      <span className="mx-2 text-slate-300">·</span>
                      <span className="font-mono text-slate-900 tabular-nums">{tx.amount} TC</span>
                      <span className="mx-2 text-slate-300">·</span>
                      <span className="text-slate-500 font-mono">
                        fee {tx.fee} · nonce {tx.nonce}
                      </span>
                    </div>
                    <span className="font-mono text-slate-400">
                      sig {shortHex(tx.signature, 8, 6)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Slashing Evidence if present */}
          {block.evidence.length > 0 && (
            <div className="pt-4 border-t border-slate-100">
              <h3 className="text-sm font-semibold text-red-700 mb-2">
                Доказательства штрафа ({block.evidence.length})
              </h3>
              <div className="space-y-2">
                {block.evidence.map((ev) => (
                  <div
                    key={ev.id}
                    className="bg-red-50/70 border border-red-200 rounded-lg px-4 py-3 text-xs space-y-1"
                  >
                    <div className="font-semibold text-red-800">
                      Двойное голосование узла {ev.offender} в слоте #{ev.slot} · штраф −{ev.penalty} TC
                    </div>
                    <div className="font-mono text-[11px] text-red-700">
                      Голос 1: {shortHex(ev.vote1.blockHash, 8, 6)} (sig {shortHex(ev.vote1.signature, 6, 4)})
                    </div>
                    <div className="font-mono text-[11px] text-red-700">
                      Голос 2: {shortHex(ev.vote2.blockHash, 8, 6)} (sig {shortHex(ev.vote2.signature, 6, 4)})
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quorum Votes */}
          <div className="pt-4 border-t border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900 mb-2">
              Подписи кворума Ed25519 ({block.votes.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {block.votes.map((v) => (
                <div
                  key={v.voter}
                  className="flex items-center justify-between px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-100 text-xs"
                >
                  <span className="font-medium text-slate-900">Узел {v.voter}</span>
                  <span className="font-mono text-slate-500">{shortHex(v.signature, 10, 6)}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
