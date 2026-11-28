import { useEffect, useMemo, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import {
  isTakeItemAvailableAt,
  subscribeTakeItemList,
  subscribeTakeItems,
} from '@/src/services/takeItemService';
import type { TakeItem, TakeItemList } from '@/src/types/form';

interface TakeItemStatusViewProps {
  listId: string;
  shareToken?: string;
}

type StatusFilter = 'all' | 'available' | 'taken';

export function TakeItemStatusView({ listId, shareToken }: TakeItemStatusViewProps) {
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

  const enrichedItems = useMemo(
    () =>
      items.map((item, idx) => {
        const available = isTakeItemAvailableAt(item, nowMs);
        const effectiveStatus: 'available' | 'taken' = available
          ? 'available'
          : 'taken';
        return {
          ...item,
          number: idx + 1,
          effectiveStatus,
        };
      }),
    [items, nowMs],
  );

  const counts = useMemo(() => {
    let available = 0;
    let taken = 0;
    for (const item of enrichedItems) {
      if (item.effectiveStatus === 'available') available += 1;
      else taken += 1;
    }
    return {
      total: enrichedItems.length,
      available,
      taken,
    };
  }, [enrichedItems]);

  const userSummary = useMemo(() => {
    const map = new Map<string, { key: string; name: string; total: number }>();

    for (const item of enrichedItems) {
      if (item.effectiveStatus === 'available') continue;
      const userName = (item.takenByName ?? 'Pengguna').trim() || 'Pengguna';
      const key = item.takenBy ?? userName.toLowerCase();
      const existing = map.get(key) ?? {
        key,
        name: userName,
        total: 0,
      };
      existing.total += 1;
      map.set(key, existing);
    }

    return Array.from(map.values()).sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      return a.name.localeCompare(b.name, 'id');
    });
  }, [enrichedItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedItems.filter((item) => {
      if (statusFilter !== 'all' && item.effectiveStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const labelMatch = item.label.toLowerCase().includes(q);
      const userMatch = (item.takenByName ?? '').toLowerCase().includes(q);
      return labelMatch || userMatch;
    });
  }, [enrichedItems, searchQuery, statusFilter]);

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl py-14 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-5 h-5 text-brand-600 animate-spin" />
        <p className="text-sm text-slate-600">Memuat status item...</p>
      </div>
    );
  }

  if (!list) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        Daftar item yang terhubung tidak ditemukan atau sudah dihapus.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Compact Metrics */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">Daftar Item</p>
          <p className="text-base font-semibold text-slate-900 mt-0.5">
            {list.title}
          </p>
        </div>

        <div className="grid grid-cols-3 sm:flex sm:items-center gap-4 sm:gap-6 text-xs">
          <div>
            <p className="text-slate-500">Total Item</p>
            <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
              {counts.total}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Tersedia</p>
            <p className="text-base font-semibold font-mono tabular-nums text-slate-700">
              {counts.available}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Diambil</p>
            <p className="text-base font-semibold font-mono tabular-nums text-brand-600">
              {counts.taken}
            </p>
          </div>
        </div>
      </div>

      {/* Item Status Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari item atau nama pengguna..."
              aria-label="Cari status item"
              className="w-full pl-9 pr-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            aria-label="Filter status item"
            className="px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 cursor-pointer"
          >
            <option value="all">Semua Status ({counts.total})</option>
            <option value="available">Tersedia ({counts.available})</option>
            <option value="taken">Diambil ({counts.taken})</option>
          </select>
        </div>

        {filteredItems.length === 0 ? (
          <div className="py-10 px-6 text-center text-sm text-slate-500">
            Tidak ada item yang cocok dengan filter saat ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4 w-14 text-right">No</th>
                  <th className="py-3 px-4">Item</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap">Pengguna</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-400">
                      {item.number}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {item.label}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap text-xs">
                      {item.effectiveStatus === 'taken' ? (
                        <span className="text-brand-600 font-medium">
                          Diambil
                        </span>
                      ) : (
                        <span className="text-slate-500">Tersedia</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap text-slate-700">
                      {item.effectiveStatus === 'available' ? (
                        <span className="text-slate-400">-</span>
                      ) : (
                        item.takenByName ?? '-'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Per-user Take Item Summary */}
      {userSummary.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Ringkasan Pengambil Item
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">Nama Pengguna</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Total Diambil
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {userSummary.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {row.name}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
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
