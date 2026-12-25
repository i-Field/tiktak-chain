import React, { useState } from 'react';
import { Send, ShieldAlert, CopyCheck, CheckCircle2, XCircle, KeyRound } from 'lucide-react';
import { NODE_IDS, NetworkSnapshot, NodeId, Transaction } from '../core/network';
import { Rfc8032CheckResult, runRfc8032SelfTest, shortHex } from '../core/crypto';

interface LabViewProps {
  snapshot: NetworkSnapshot;
  onSubmitTx: (from: NodeId, to: NodeId, amount: number, fee: number) => {
    ok: boolean;
    message: string;
    tx?: Transaction;
  };
  onDoubleSpend: (attacker: NodeId) => void;
  onDoubleVote: (offender: NodeId) => void;
}

export const LabView: React.FC<LabViewProps> = ({
  snapshot,
  onSubmitTx,
  onDoubleSpend,
  onDoubleVote,
}) => {
  const [from, setFrom] = useState<NodeId>('A');
  const [to, setTo] = useState<NodeId>('C');
  const [amount, setAmount] = useState<string>('10');
  const [fee, setFee] = useState<string>('1');
  const [txResult, setTxResult] = useState<{ ok: boolean; message: string; tx?: Transaction } | null>(
    null,
  );
  const [attacker, setAttacker] = useState<NodeId>('A');
  const [slashTarget, setSlashTarget] = useState<NodeId>('D');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [rfcResult, setRfcResult] = useState<Rfc8032CheckResult | null>(null);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onSubmitTx(from, to, Number(amount), Math.max(0, Number(fee) || 1));
    setTxResult(res);
  };

  const handleRfcTest = () => {
    setRfcResult(runRfc8032SelfTest());
  };

  const handleDoubleSpend = () => {
    onDoubleSpend(attacker);
    setFeedback(
      `Два конфликтующих перевода от узла ${attacker} с одинаковым nonce разосланы по сети. Откройте вкладку «Сеть», чтобы увидеть блокировку.`,
    );
  };

  const handleDoubleVote = () => {
    onDoubleVote(slashTarget);
    setFeedback(
      `Узел ${slashTarget} подписал два разных голоса за текущий слот. Другие узлы сформируют доказательство штрафа и урежут его залог в следующем блоке.`,
    );
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Send Ed25519 Signed Transaction */}
        <section className="lg:col-span-6 surface-card rounded-2xl p-6 space-y-5">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">Отправить перевод (Ed25519)</h1>
            <p className="text-xs text-slate-500 mt-1">
              Транзакция подписывается приватным ключом отправителя, получает следующий nonce и
              рассылается всем доступным узлам.
            </p>
          </div>

          <form onSubmit={handleSend} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="tx-from" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Отправитель
                </label>
                <select
                  id="tx-from"
                  value={from}
                  onChange={(e) => setFrom(e.target.value as NodeId)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                >
                  {NODE_IDS.map((id) => (
                    <option key={id} value={id}>
                      Узел {id} ({snapshot.nodes[id].balances[id]} TC)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="tx-to" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Получатель
                </label>
                <select
                  id="tx-to"
                  value={to}
                  onChange={(e) => setTo(e.target.value as NodeId)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                >
                  {NODE_IDS.map((id) => (
                    <option key={id} value={id}>
                      Узел {id} ({snapshot.nodes[id].balances[id]} TC)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="tx-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Сумма (TC)
                </label>
                <input
                  id="tx-amount"
                  type="number"
                  min={1}
                  max={500}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
              </div>
              <div>
                <label htmlFor="tx-fee" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Комиссия (TC)
                </label>
                <input
                  id="tx-fee"
                  type="number"
                  min={0}
                  max={50}
                  value={fee}
                  onChange={(e) => setFee(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              Подписать и разослать по сети
            </button>
          </form>

          {txResult && (
            <div
              className={`rounded-lg px-4 py-3 text-xs border ${
                txResult.ok
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                  : 'bg-red-50/70 border-red-200 text-red-900'
              }`}
            >
              <div className="font-medium">{txResult.message}</div>
              {txResult.tx && (
                <div className="font-mono text-[11px] text-emerald-800 mt-1 break-all">
                  sig: {shortHex(txResult.tx.signature, 22, 16)}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Attacks Lab: Double Spend & Double Vote */}
        <section className="lg:col-span-6 surface-card rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Испытание защит протокола</h2>
            <p className="text-xs text-slate-500 mt-1">
              Проверьте на живых подписях, как сеть отражает двойную трату и наказывает за двойное
              голосование.
            </p>
          </div>

          <div className="space-y-4">
            <div className="border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Атака двойной траты</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Создаёт два разных перевода с одним и тем же nonce от выбранного узла.
                  </p>
                </div>
                <select
                  aria-label="Атакующий узел"
                  value={attacker}
                  onChange={(e) => setAttacker(e.target.value as NodeId)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                >
                  {NODE_IDS.map((id) => (
                    <option key={id} value={id}>
                      Узел {id}
                    </option>
                  ))}
                </select>
              </div>
              <button
                onClick={handleDoubleSpend}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors cursor-pointer"
              >
                <CopyCheck className="w-3.5 h-3.5" />
                Запустить двойную трату
              </button>
            </div>

            <div className="border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Штраф за двойное голосование
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Валидатор подписывает два конфликтующих блока в одном слоте — сеть списывает 50%
                    его залога.
                  </p>
                </div>
                <select
                  aria-label="Нарушающий узел"
                  value={slashTarget}
                  onChange={(e) => setSlashTarget(e.target.value as NodeId)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                >
                  {NODE_IDS.map((id) => (
                    <option key={id} value={id}>
                      Узел {id} ({snapshot.nodes[id].stakes[id]} TC)
                    </option>
                  ))}
                </select>
              </div>
              <button
                onClick={handleDoubleVote}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors cursor-pointer"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Подписать два разных голоса
              </button>
            </div>
          </div>

          {feedback && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-700">
              {feedback}
            </div>
          )}
        </section>
      </div>

      {/* RFC 8032 Ed25519 Standard Self-Test */}
      <section className="surface-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Самопроверка Ed25519 по стандарту RFC 8032 (Test Vector #1)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Подтверждает, что реализация в браузере совпадает байт-в-байт с эталоном IETF и
              версией на Python.
            </p>
          </div>
          <button
            onClick={handleRfcTest}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Проверить эталонный вектор
          </button>
        </div>

        {rfcResult && (
          <div
            className={`rounded-lg border p-4 text-xs space-y-2 ${
              rfcResult.passed
                ? 'bg-emerald-50/60 border-emerald-200'
                : 'bg-red-50/60 border-red-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                {rfcResult.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-700" />
                )}
                {rfcResult.passed
                  ? 'Совпадение полное: публичный ключ и подпись равны RFC 8032'
                  : 'Несовпадение с эталоном'}
              </span>
              <span className="font-mono text-slate-600 tabular-nums">
                {rfcResult.elapsedMs} мс · подмена отклонена:{' '}
                {rfcResult.tamperedRejected ? 'да' : 'нет'}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-[11px] text-slate-700">
              <div>
                <div className="text-slate-500 mb-0.5">Публичный ключ (32 байта):</div>
                <div className="break-all bg-white/80 rounded px-2.5 py-1.5 border border-slate-200/60">
                  {rfcResult.actualPub}
                </div>
              </div>
              <div>
                <div className="text-slate-500 mb-0.5">Подпись пустого сообщения (64 байта):</div>
                <div className="break-all bg-white/80 rounded px-2.5 py-1.5 border border-slate-200/60">
                  {rfcResult.actualSig}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
