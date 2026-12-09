import { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Search } from 'lucide-react';
import {
  isTakeItemAvailableAt,
  subscribeTakeItemList,
  subscribeTakeItems,
} from '@/src/services/takeItemService';
import type { TakeItem, TakeItemClaim, TakeItemList } from '@/src/types/form';

interface TakeItemStatusViewProps {
  listId: string;
  shareToken?: string;
  allowExport?: boolean;
}

type StatusFilter = 'all' | 'available' | 'taken' | 'full';

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function TakeItemStatusView({
  listId,
  shareToken,
  allowExport = false,
}: TakeItemStatusViewProps) {
  const [list, setList] = useState<TakeItemList | null>(null);
  const [items, setItems] = useState<TakeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let listReady = false;
    let itemsReady = false;
    const check = () => {
      if (listReady && itemsReady) setLoading(false);
    };

    const handleDenied = () => {
      setList(null);
      setItems([]);
      setLoading(false);
    };

    const unsubList = subscribeTakeItemList(
      listId,
      (nextList) => {
        setList(nextList);
        listReady = true;
        check();
      },
      handleDenied,
      shareToken,
    );

    const unsubItems = subscribeTakeItems(
      listId,
      (nextItems) => {
        setItems(nextItems);
        itemsReady = true;
        check();
      },
      handleDenied,
      shareToken,
    );

    return () => {
      unsubList();
      unsubItems();
    };
  }, [listId, shareToken]);

  useEffect(() => {
    const hasTimed = items.some(
      (item) => item.status === 'reserved' && item.takenUntil !== null,
    );
    if (!hasTimed) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 5000);
    return () => window.clearInterval(timer);
  }, [items]);

  const isMulti = list?.listMode === 'multi_claim';

  const enrichedItems = useMemo(
    () =>
      items.map((item, idx) => {
        const claims: TakeItemClaim[] = [...(item.claims ?? [])]
          .filter((c) => c.quantity > 0)
          .sort((a, b) => {
            if (b.quantity !== a.quantity) return b.quantity - a.quantity;
            return a.userName.localeCompare(b.userName, 'id');
          });
        const totalClaimed = claims.reduce((sum, c) => sum + c.quantity, 0);

        if (isMulti) {
          const isFull =
            item.totalStock !== null && totalClaimed >= item.totalStock;
          const remaining =
            item.totalStock !== null
              ? Math.max(0, item.totalStock - totalClaimed)
              : null;
          const effectiveStatus: 'available' | 'taken' = isFull
            ? 'taken'
            : 'available';
          return {
            ...item,
            number: idx + 1,
            claims,
            totalClaimed,
            remaining,
            isFull,
            effectiveStatus,
          };
        }

        const available = isTakeItemAvailableAt(item, nowMs);
        const effectiveStatus: 'available' | 'taken' = available
          ? 'available'
          : 'taken';
        return {
          ...item,
          number: idx + 1,
          claims,
          totalClaimed: available ? 0 : 1,
          remaining: available ? 1 : 0,
          isFull: !available,
          effectiveStatus,
        };
      }),
    [items, nowMs, isMulti],
  );

  const counts = useMemo(() => {
    let available = 0;
    let taken = 0;
    let full = 0;
    let totalUnits = 0;
    for (const item of enrichedItems) {
      if (isMulti) {
        totalUnits += item.totalClaimed;
        if (!item.isFull) available += 1;
        else full += 1;
        if (item.totalClaimed > 0) taken += 1;
      } else {
        if (item.effectiveStatus === 'available') available += 1;
        else taken += 1;
      }
    }
    return {
      total: enrichedItems.length,
      available,
      taken,
      full,
      totalUnits,
    };
  }, [enrichedItems, isMulti]);

  const userSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        total: number;
        items: Array<{ label: string; quantity: number }>;
      }
    >();

    for (const item of enrichedItems) {
      if (isMulti) {
        for (const claim of item.claims) {
          const userName = claim.userName.trim() || 'Pengguna';
          const key = claim.userId || userName.toLowerCase();
          const existing = map.get(key) ?? {
            key,
            name: userName,
            total: 0,
            items: [],
          };
          existing.total += claim.quantity;
          existing.items.push({ label: item.label, quantity: claim.quantity });
          map.set(key, existing);
        }
      } else {
        if (item.effectiveStatus === 'available') continue;
        const userName = (item.takenByName ?? 'Pengguna').trim() || 'Pengguna';
        const key = item.takenBy ?? userName.toLowerCase();
        const existing = map.get(key) ?? {
          key,
          name: userName,
          total: 0,
          items: [],
        };
        existing.total += 1;
        existing.items.push({ label: item.label, quantity: 1 });
        map.set(key, existing);
      }
    }

    return Array.from(map.values())
      .map((entry) => ({
        ...entry,
        items: [...entry.items].sort((a, b) => b.quantity - a.quantity),
      }))
      .sort((a, b) => {
        if (b.total !== a.total) return b.total - a.total;
        return a.name.localeCompare(b.name, 'id');
      });
  }, [enrichedItems, isMulti]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedItems.filter((item) => {
      if (isMulti) {
        if (statusFilter === 'available' && item.isFull) return false;
        if (statusFilter === 'taken' && item.totalClaimed === 0) return false;
        if (statusFilter === 'full' && !item.isFull) return false;
      } else if (
        statusFilter !== 'all' &&
        item.effectiveStatus !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      const labelMatch = item.label.toLowerCase().includes(q);
      const userMatch = isMulti
        ? item.claims.some((c) => c.userName.toLowerCase().includes(q))
        : (item.takenByName ?? '').toLowerCase().includes(q);
      return labelMatch || userMatch;
    });
  }, [enrichedItems, searchQuery, statusFilter, isMulti]);

  const handleExportCsv = () => {
    if (!list) return;
    const lines: string[] = [];

    if (isMulti) {
      lines.push(
        ['No', 'Item', 'Total Terklaim', 'Stok Total', 'Sisa Stok', 'Maks Per User', 'Pengambil & Jumlah']
          .map(escapeCsvCell)
          .join(','),
      );
      for (const item of enrichedItems) {
        const claimersText =
          item.claims.length > 0
            ? item.claims.map((c) => `${c.userName} (${c.quantity})`).join('; ')
            : '-';
        lines.push(
          [
            item.number,
            item.label,
            item.totalClaimed,
            item.totalStock ?? 'Tanpa batas',
            item.remaining ?? 'Tanpa batas',
            item.maxPerUser ?? 'Tanpa batas',
            claimersText,
          ]
            .map(escapeCsvCell)
            .join(','),
        );
      }
    } else {
      lines.push(['No', 'Item', 'Status', 'Pengguna'].map(escapeCsvCell).join(','));
      for (const item of enrichedItems) {
        lines.push(
          [
            item.number,
            item.label,
            item.effectiveStatus === 'taken' ? 'Diambil' : 'Tersedia',
            item.effectiveStatus === 'available' ? '-' : (item.takenByName ?? '-'),
          ]
            .map(escapeCsvCell)
            .join(','),
        );
      }
    }

    if (userSummary.length > 0) {
      lines.push('');
      lines.push(
        ['Ringkasan Pengambil', 'Total Unit', 'Rincian Item']
          .map(escapeCsvCell)
          .join(','),
      );
      for (const row of userSummary) {
        lines.push(
          [
            row.name,
            row.total,
            row.items
              .map((it) => (isMulti ? `${it.label} (${it.quantity})` : it.label))
              .join('; '),
          ]
            .map(escapeCsvCell)
            .join(','),
        );
      }
    }

    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeTitle = (list.title || 'daftar-item')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'daftar-item';
    link.href = url;
    link.download = `${safeTitle}-live-sheet.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="fb-finance-surface border border-slate-200/80 rounded-2xl py-16 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-5 h-5 text-brand-600 animate-spin" />
        <p className="text-sm text-slate-600">Memuat status item...</p>
      </div>
    );
  }

  if (!list) {
    return (
      <div className="fb-finance-surface border border-slate-200/80 rounded-2xl p-8 text-center text-sm text-slate-500">
        Daftar item yang terhubung tidak ditemukan atau sudah dihapus.
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Compact Metrics */}
      <div className="fb-finance-surface border border-slate-200/80 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Daftar Item · {isMulti ? 'Multi-Klaim' : 'Eksklusif'}
          </p>
          <p className="text-base font-semibold text-slate-900 mt-0.5">
            {list.title}
          </p>
        </div>

        <div className="grid grid-cols-3 sm:flex sm:items-center gap-4 sm:gap-7 text-xs">
          <div>
            <p className="text-slate-500">Total Item</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {counts.total}
            </p>
          </div>
          {isMulti ? (
            <>
              <div>
                <p className="text-slate-500">Unit Diklaim</p>
                <p className="text-lg font-bold font-mono tabular-nums text-brand-600 mt-0.5">
                  {counts.totalUnits}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Pengambil</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {userSummary.length}
                </p>
              </div>
            </>
          ) : (
            <>
              <div>
                <p className="text-slate-500">Tersedia</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-700 mt-0.5">
                  {counts.available}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Diambil</p>
                <p className="text-lg font-bold font-mono tabular-nums text-brand-600 mt-0.5">
                  {counts.taken}
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Item Status Table */}
      <div className="fb-finance-surface border border-slate-200/80 rounded-2xl overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari item atau nama pengguna..."
              aria-label="Cari status item"
              className="w-full pl-9 pr-3.5 py-2 text-sm text-slate-900 bg-slate-50/90 border border-slate-200/90 rounded-xl focus:outline-none focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 transition-all"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              aria-label="Filter status item"
              className="px-3.5 py-2 text-sm text-slate-900 bg-slate-50/90 border border-slate-200/90 rounded-xl focus:outline-none focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 transition-all cursor-pointer"
            >
              <option value="all">Semua Item ({counts.total})</option>
              <option value="available">Tersedia ({counts.available})</option>
              <option value="taken">
                {isMulti
                  ? `Sudah Diklaim (${counts.taken})`
                  : `Diambil (${counts.taken})`}
              </option>
              {isMulti && (
                <option value="full">Stok Penuh ({counts.full})</option>
              )}
            </select>

            {allowExport && enrichedItems.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200/90 hover:bg-slate-50 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Ekspor CSV</span>
              </button>
            )}
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-500">
            Tidak ada item yang cocok dengan filter saat ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/80 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 w-14 text-right">No</th>
                    <th className="py-3 px-4">Item</th>
                    {isMulti ? (
                      <>
                        <th className="py-3 px-4 whitespace-nowrap">
                          Terklaim / Stok
                        </th>
                        <th className="py-3 px-4">Pengambil &amp; Jumlah</th>
                      </>
                    ) : (
                      <>
                        <th className="py-3 px-4 whitespace-nowrap">Status</th>
                        <th className="py-3 px-4 whitespace-nowrap">Pengguna</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-400 align-top">
                        {item.number}
                      </td>
                      <td className="py-3 px-4 align-top">
                        <p className="font-medium text-slate-900">{item.label}</p>
                        {isMulti && item.maxPerUser !== null && (
                          <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                            Maks. {item.maxPerUser}/orang
                          </p>
                        )}
                      </td>
                      {isMulti ? (
                        <>
                          <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums text-xs align-top">
                            <span className="font-semibold text-slate-900">
                              {item.totalClaimed}
                            </span>
                            <span className="text-slate-500">
                              {item.totalStock !== null
                                ? ` / ${item.totalStock}`
                                : ' / ∞'}
                            </span>
                            {item.totalStock !== null && (
                              <span
                                className={`block mt-0.5 ${
                                  item.isFull
                                    ? 'text-red-600 font-medium'
                                    : 'text-slate-500'
                                }`}
                              >
                                {item.isFull
                                  ? 'Stok penuh'
                                  : `Sisa ${item.remaining}`}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-700 align-top">
                            {item.claims.length === 0 ? (
                              <span className="text-slate-400">-</span>
                            ) : (
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 leading-relaxed">
                                {item.claims.map((claim, cIdx) => (
                                  <span key={claim.userId} className="inline-flex items-baseline gap-1">
                                    {cIdx > 0 && (
                                      <span aria-hidden="true" className="text-slate-300 mr-1">
                                        ·
                                      </span>
                                    )}
                                    <span className="font-medium text-slate-800">
                                      {claim.userName}
                                    </span>
                                    <span className="font-mono tabular-nums text-brand-600 font-semibold">
                                      ({claim.quantity})
                                    </span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-3 px-4 whitespace-nowrap text-xs">
                            {item.effectiveStatus === 'taken' ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-brand-50 text-brand-700 border border-brand-200 font-medium">
                                Diambil
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-50 text-slate-600 border border-slate-200 font-medium">
                                Tersedia
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                            {item.effectiveStatus === 'available' ? (
                              <span className="text-slate-400">-</span>
                            ) : (
                              item.takenByName ?? '-'
                            )}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
        )}
      </div>

      {/* Per-user Take Item Summary */}
      {userSummary.length > 0 && (
        <section className="fb-finance-surface border border-slate-200/80 rounded-2xl overflow-hidden">
          <div className="p-4 sm:px-5 border-b border-slate-200/80 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Ringkasan Pengambil Item
            </h2>
            <span className="px-2.5 py-0.5 rounded-lg bg-slate-100/80 text-xs font-mono tabular-nums text-slate-600">
              {userSummary.length} pengguna
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Nama Pengguna</th>
                  <th className="py-3 px-4">Rincian Item</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Total {isMulti ? 'Unit' : 'Diambil'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {userSummary.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-medium text-slate-900 align-top whitespace-nowrap">
                      {row.name}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 align-top">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 leading-relaxed">
                        {row.items.map((entry, eIdx) => (
                          <span key={`${row.key}-${entry.label}-${eIdx}`}>
                            {eIdx > 0 && (
                              <span aria-hidden="true" className="text-slate-300 mr-2">
                                ·
                              </span>
                            )}
                            <span>{entry.label}</span>
                            {isMulti && (
                              <span className="ml-1 font-mono tabular-nums font-semibold text-slate-800">
                                ({entry.quantity})
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 align-top">
                      {row.total}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

