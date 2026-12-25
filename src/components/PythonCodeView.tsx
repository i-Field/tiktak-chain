import React, { useState } from 'react';
import { Copy, Check, Download } from 'lucide-react';
import { PYTHON_FILENAME, PYTHON_SOURCE } from '../core/pythonSource';

export const PythonCodeView: React.FC = () => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(PYTHON_SOURCE);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([PYTHON_SOURCE], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = PYTHON_FILENAME;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <section className="surface-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-lg font-semibold text-slate-900">
              Готовый скрипт для запуска 4 узлов на Python (asyncio)
            </h1>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              Без сторонних библиотек — только стандартная библиотека Python 3.9+. Содержит
              подписи Ed25519 (RFC 8032), дерево Меркла, Proof-of-Stake, слоты по 10 секунд, кворум
              более ⅔, штраф за двойное голосование, обмен JSON Lines по TCP и синхронизацию
              отстающих узлов.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Скопировано' : 'Копировать код'}
            </button>
            <button
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Скачать {PYTHON_FILENAME}
            </button>
          </div>
        </div>

        {/* Run commands */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100 text-xs">
          <div className="space-y-1.5">
            <div className="font-medium text-slate-900">1. Самопроверка Ed25519</div>
            <pre className="font-mono bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 text-slate-800 overflow-x-auto">
              python3 timechain_net.py --selftest
            </pre>
          </div>
          <div className="space-y-1.5">
            <div className="font-medium text-slate-900">2. Все 4 узла локально</div>
            <pre className="font-mono bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 text-slate-800 overflow-x-auto">
              python3 timechain_net.py --cluster
            </pre>
          </div>
          <div className="space-y-1.5">
            <div className="font-medium text-slate-900">3. Разные окна или устройства</div>
            <pre className="font-mono bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 text-slate-800 overflow-x-auto">
              python3 timechain_net.py --node A
            </pre>
          </div>
        </div>

        <p className="text-xs text-slate-500">
          На iPhone файл открывается в a-Shell или Pythonista. Учебный прототип — реальные средства
          хранить нельзя.
        </p>
      </section>

      {/* Code Viewer */}
      <section className="bg-slate-950 text-slate-100 rounded-xl overflow-hidden border border-slate-800">
        <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between text-xs">
          <span className="font-mono text-slate-300">{PYTHON_FILENAME}</span>
          <span className="font-mono text-slate-400 tabular-nums">
            {PYTHON_SOURCE.split('\n').length} строк · Python 3.9+ stdlib
          </span>
        </div>
        <pre className="p-5 overflow-auto max-h-[620px] thin-scroll text-[12px] leading-relaxed font-mono text-slate-200">
          <code>{PYTHON_SOURCE}</code>
        </pre>
      </section>
    </div>
  );
};
