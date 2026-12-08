import { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  FileText,
  Filter,
  ListChecks,
  User,
  Users,
} from 'lucide-react';
import { extractSubmissionTeamName } from '@/src/services/recapService';
import type { RecapSubmissionItem } from '@/src/types/recap';

export interface RecapFilterOption {
  key: string;
  label: string;
}

export interface RecapFilterState {
  formulirTeams: string[] | null;
  formulirUsers: string[] | null;
  partnerTeams: string[] | null;
  penggunaForms: string[] | null;
  stageTiers: string[] | null;
}

export const INITIAL_RECAP_FILTER_STATE: RecapFilterState = {
  formulirTeams: null,
  formulirUsers: null,
  partnerTeams: null,
  penggunaForms: null,
  stageTiers: null,
};

const GROUP_TABS = [
  {
    value: '__formTitle__',
    label: 'Formulir',
    icon: FileText,
  },
  {
    value: '__teamName__',
    label: 'Partner / Tim',
    icon: Users,
  },
  {
    value: '__userName__',
    label: 'Pengguna',
    icon: User,
  },
] as const;

export function getSubmissionTeamFilterKey(sub: RecapSubmissionItem): string {
  const team = extractSubmissionTeamName(sub);
  return team ? team.trim().toLowerCase() : '__no_team__';
}

export function getSubmissionUserFilterKey(sub: RecapSubmissionItem): string {
  const name = (sub.userName ?? '').trim();
  return name ? name.toLowerCase() : '__empty__';
}

export function getSubmissionStageTierKey(sub: RecapSubmissionItem): string {
  const sp = sub.stageProgress;
  if (sp && sp.totalStages > 1) {
    return `${sp.submittedCount}/${sp.totalStages}`;
  }
  return '__non_staged__';
}

export function useRecapFilterData(
  submissions: RecapSubmissionItem[],
  submissionsByForm:
    | Record<string, { formTitle: string; count: number; quota?: number | null }>
    | undefined,
  activeGroupBy: string,
  filterState: RecapFilterState,
) {
  const teamOptions = useMemo<RecapFilterOption[]>(() => {
    const map = new Map<string, string>();
    let hasNoTeam = false;
    for (const sub of submissions) {
      const teamName = extractSubmissionTeamName(sub);
      if (!teamName) {
        hasNoTeam = true;
      } else {
        const key = teamName.trim().toLowerCase();
        if (!map.has(key)) {
          map.set(key, teamName.trim());
        }
      }
    }
    const items: RecapFilterOption[] = Array.from(map.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'id'));
    if (hasNoTeam) {
      items.push({ key: '__no_team__', label: 'Tanpa Tim' });
    }
    return items;
  }, [submissions]);

  const userOptions = useMemo<RecapFilterOption[]>(() => {
    const map = new Map<string, string>();
    let hasEmpty = false;
    for (const sub of submissions) {
      const name = (sub.userName ?? '').trim();
      if (!name) {
        hasEmpty = true;
      } else {
        const key = name.toLowerCase();
        if (!map.has(key)) {
          map.set(key, name);
        }
      }
    }
    const items: RecapFilterOption[] = Array.from(map.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'id'));
    if (hasEmpty) {
      items.push({ key: '__empty__', label: '(Kosong)' });
    }
    return items;
  }, [submissions]);

  const formOptions = useMemo<RecapFilterOption[]>(() => {
    const map = new Map<string, string>();
    for (const [fId, entry] of Object.entries(submissionsByForm ?? {})) {
      const title = (entry?.formTitle ?? '').trim() || 'Formulir';
      if (fId && !map.has(fId)) {
        map.set(fId, title);
      }
    }
    for (const sub of submissions) {
      if (sub.formId && !map.has(sub.formId)) {
        map.set(sub.formId, (sub.formTitle ?? '').trim() || 'Formulir');
      }
    }
    return Array.from(map.entries()).map(([key, label]) => ({ key, label }));
  }, [submissions, submissionsByForm]);

  const stageTierOptions = useMemo<RecapFilterOption[]>(() => {
    const map = new Map<
      string,
      { label: string; sortRank: number }
    >();
    let hasStaged = false;
    for (const sub of submissions) {
      const sp = sub.stageProgress;
      if (sp && sp.totalStages > 1) {
        hasStaged = true;
        const key = `${sp.submittedCount}/${sp.totalStages}`;
        if (!map.has(key)) {
          const label = sp.isFullySubmitted
            ? `${sp.submittedCount}/${sp.totalStages} halaman (Selesai)`
            : `${sp.submittedCount}/${sp.totalStages} halaman`;
          const sortRank = (sp.submittedCount / sp.totalStages) * 10000 + sp.totalStages;
          map.set(key, { label, sortRank });
        }
      } else if (!map.has('__non_staged__')) {
        map.set('__non_staged__', {
          label: 'Formulir Standar (1 Halaman)',
          sortRank: -1,
        });
      }
    }
    if (!hasStaged) return [];
    return Array.from(map.entries())
      .sort((a, b) => b[1].sortRank - a[1].sortRank)
      .map(([key, item]) => ({ key, label: item.label }));
  }, [submissions]);

  const validTeamKeys = useMemo(
    () => new Set(teamOptions.map((o) => o.key)),
    [teamOptions],
  );
  const validUserKeys = useMemo(
    () => new Set(userOptions.map((o) => o.key)),
    [userOptions],
  );
  const validFormKeys = useMemo(
    () => new Set(formOptions.map((o) => o.key)),
    [formOptions],
  );
  const validStageTierKeys = useMemo(
    () => new Set(stageTierOptions.map((o) => o.key)),
    [stageTierOptions],
  );

  const normalizedFilter = useMemo<RecapFilterState>(() => {
    const normalizeList = (
      list: string[] | null,
      validSet: Set<string>,
    ): string[] | null => {
      if (list === null || validSet.size === 0) return null;
      const valid = list.filter((k) => validSet.has(k));
      if (valid.length >= validSet.size) return null;
      return valid;
    };

    return {
      formulirTeams: normalizeList(filterState.formulirTeams, validTeamKeys),
      formulirUsers: normalizeList(filterState.formulirUsers, validUserKeys),
      partnerTeams: normalizeList(filterState.partnerTeams, validTeamKeys),
      penggunaForms: normalizeList(filterState.penggunaForms, validFormKeys),
      stageTiers: normalizeList(filterState.stageTiers, validStageTierKeys),
    };
  }, [filterState, validFormKeys, validStageTierKeys, validTeamKeys, validUserKeys]);

  const hasStageFilter = normalizedFilter.stageTiers !== null;

  const hasActiveFilter = useMemo(() => {
    if (hasStageFilter) return true;
    if (activeGroupBy === '__formTitle__') {
      return (
        normalizedFilter.formulirTeams !== null ||
        normalizedFilter.formulirUsers !== null
      );
    }
    if (activeGroupBy === '__teamName__') {
      return normalizedFilter.partnerTeams !== null;
    }
    if (activeGroupBy === '__userName__') {
      return normalizedFilter.penggunaForms !== null;
    }
    return false;
  }, [activeGroupBy, hasStageFilter, normalizedFilter]);

  const filteredSubmissions = useMemo(() => {
    if (!hasActiveFilter) return submissions;

    const stageSet = normalizedFilter.stageTiers
      ? new Set(normalizedFilter.stageTiers)
      : null;

    const matchStage = (sub: RecapSubmissionItem) =>
      !stageSet || stageSet.has(getSubmissionStageTierKey(sub));

    if (activeGroupBy === '__formTitle__') {
      const teamSet = normalizedFilter.formulirTeams
        ? new Set(normalizedFilter.formulirTeams)
        : null;
      const userSet = normalizedFilter.formulirUsers
        ? new Set(normalizedFilter.formulirUsers)
        : null;
      return submissions.filter((sub) => {
        if (!matchStage(sub)) return false;
        if (teamSet && !teamSet.has(getSubmissionTeamFilterKey(sub))) {
          return false;
        }
        if (userSet && !userSet.has(getSubmissionUserFilterKey(sub))) {
          return false;
        }
        return true;
      });
    }

    if (activeGroupBy === '__teamName__') {
      const teamSet =
        normalizedFilter.partnerTeams !== null
          ? new Set(normalizedFilter.partnerTeams)
          : null;
      return submissions.filter((sub) => {
        if (!matchStage(sub)) return false;
        if (teamSet && !teamSet.has(getSubmissionTeamFilterKey(sub))) {
          return false;
        }
        return true;
      });
    }

    if (activeGroupBy === '__userName__') {
      const formSet =
        normalizedFilter.penggunaForms !== null
          ? new Set(normalizedFilter.penggunaForms)
          : null;
      return submissions.filter((sub) => {
        if (!matchStage(sub)) return false;
        if (formSet && !formSet.has(sub.formId)) {
          return false;
        }
        return true;
      });
    }

    return submissions.filter(matchStage);
  }, [activeGroupBy, hasActiveFilter, normalizedFilter, submissions]);

  const filterLabel = useMemo(() => {
    const summarizeSelection = (
      selected: string[] | null,
      options: RecapFilterOption[],
      pluralNoun: string,
    ): string | undefined => {
      if (selected === null) return undefined;
      if (selected.length === 0) return `0 ${pluralNoun}`;
      if (selected.length === 1) {
        return options.find((o) => o.key === selected[0])?.label ?? `1 ${pluralNoun}`;
      }
      return `${selected.length} ${pluralNoun}`;
    };

    const stagePart = summarizeSelection(
      normalizedFilter.stageTiers,
      stageTierOptions,
      'Progres',
    );

    if (activeGroupBy === '__formTitle__') {
      const parts = [
        summarizeSelection(normalizedFilter.formulirTeams, teamOptions, 'Tim'),
        summarizeSelection(normalizedFilter.formulirUsers, userOptions, 'Pengguna'),
        stagePart,
      ].filter((p): p is string => Boolean(p));
      return parts.length > 0 ? parts.join(' · ') : undefined;
    }
    if (activeGroupBy === '__teamName__') {
      const parts = [
        summarizeSelection(normalizedFilter.partnerTeams, teamOptions, 'Tim'),
        stagePart,
      ].filter((p): p is string => Boolean(p));
      return parts.length > 0 ? parts.join(' · ') : undefined;
    }
    if (activeGroupBy === '__userName__') {
      const parts = [
        summarizeSelection(
          normalizedFilter.penggunaForms,
          formOptions,
          'Formulir',
        ),
        stagePart,
      ].filter((p): p is string => Boolean(p));
      return parts.length > 0 ? parts.join(' · ') : undefined;
    }
    return stagePart;
  }, [activeGroupBy, formOptions, normalizedFilter, stageTierOptions, teamOptions, userOptions]);

  const filterScopeKey = useMemo(() => {
    const s = normalizedFilter.stageTiers
      ? `s:${normalizedFilter.stageTiers.slice().sort().join(',')}`
      : 's:all';
    if (activeGroupBy === '__formTitle__') {
      const t = normalizedFilter.formulirTeams
        ? normalizedFilter.formulirTeams.slice().sort().join(',')
        : 'all';
      const u = normalizedFilter.formulirUsers
        ? normalizedFilter.formulirUsers.slice().sort().join(',')
        : 'all';
      return `t:${t}|u:${u}|${s}`;
    }
    if (activeGroupBy === '__teamName__') {
      return `${
        normalizedFilter.partnerTeams
          ? `pt:${normalizedFilter.partnerTeams.slice().sort().join(',')}`
          : 'pt:all'
      }|${s}`;
    }
    if (activeGroupBy === '__userName__') {
      return `${
        normalizedFilter.penggunaForms
          ? `pf:${normalizedFilter.penggunaForms.slice().sort().join(',')}`
          : 'pf:all'
      }|${s}`;
    }
    return s;
  }, [activeGroupBy, normalizedFilter]);

  return {
    teamOptions,
    userOptions,
    formOptions,
    stageTierOptions,
    hasStagedForms: stageTierOptions.length > 0,
    normalizedFilter,
    hasActiveFilter,
    filteredSubmissions,
    filterLabel,
    filterScopeKey,
  };
}

interface RecapGroupFilterControlsProps {
  activeGroupBy: string;
  hasApprovement: boolean;
  hasStagedForms?: boolean;
  onChangeGroupBy: (nextGroupBy: string) => void;
  filterState: RecapFilterState;
  onChangeFilterState: (next: RecapFilterState) => void;
  teamOptions: RecapFilterOption[];
  userOptions: RecapFilterOption[];
  formOptions: RecapFilterOption[];
  stageTierOptions?: RecapFilterOption[];
  hasActiveFilter: boolean;
  filterLabel?: string;
  showTabLabels?: boolean;
}

function toggleChecklistSelection(
  current: string[] | null,
  itemKey: string,
  allKeys: string[],
): string[] | null {
  const currentSet = new Set(current === null ? allKeys : current);
  if (currentSet.has(itemKey)) {
    currentSet.delete(itemKey);
  } else {
    currentSet.add(itemKey);
  }
  if (currentSet.size >= allKeys.length) {
    return null;
  }
  return Array.from(currentSet);
}

function toggleAllChecklistSelection(
  current: string[] | null,
  allKeys: string[],
): string[] | null {
  const isAllSelected = current === null || current.length >= allKeys.length;
  return isAllSelected ? [] : null;
}

export function RecapGroupFilterControls({
  activeGroupBy,
  hasApprovement,
  hasStagedForms = false,
  onChangeGroupBy,
  filterState,
  onChangeFilterState,
  teamOptions,
  userOptions,
  formOptions,
  stageTierOptions = [],
  hasActiveFilter,
  filterLabel,
  showTabLabels = false,
}: RecapGroupFilterControlsProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);

  useEffect(() => {
    setDropdownOpen(false);
  }, [activeGroupBy]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dropdownOpen]);

  const showStageTierFilter = stageTierOptions.length > 1;
  const showFilterDropdown =
    showStageTierFilter ||
    (activeGroupBy === '__formTitle__' &&
      (teamOptions.length > 0 || userOptions.length > 0)) ||
    (activeGroupBy === '__teamName__' && teamOptions.length > 0) ||
    (activeGroupBy === '__userName__' && formOptions.length > 0);

  const defaultButtonText =
    activeGroupBy === '__formTitle__'
      ? 'Semua Tim & Pengguna'
      : activeGroupBy === '__teamName__'
        ? 'Semua Tim'
        : activeGroupBy === '__userName__'
          ? 'Semua Formulir'
          : 'Semua Progres';

  const buttonText = filterLabel || defaultButtonText;

  const teamKeys = useMemo(() => teamOptions.map((o) => o.key), [teamOptions]);
  const userKeys = useMemo(() => userOptions.map((o) => o.key), [userOptions]);
  const formKeys = useMemo(() => formOptions.map((o) => o.key), [formOptions]);
  const stageTierKeys = useMemo(
    () => stageTierOptions.map((o) => o.key),
    [stageTierOptions],
  );

  const renderChecklistSection = (params: {
    title?: string;
    options: RecapFilterOption[];
    allKeys: string[];
    selected: string[] | null;
    allLabel: string;
    onChange: (next: string[] | null) => void;
  }) => {
    const isAll =
      params.selected === null || params.selected.length >= params.allKeys.length;
    const selectedSet = isAll ? null : new Set(params.selected);

    return (
      <div className="py-1.5">
        {params.title && (
          <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {params.title}
          </div>
        )}
        <label className="flex items-center gap-2.5 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={isAll}
            onChange={() =>
              params.onChange(
                toggleAllChecklistSelection(params.selected, params.allKeys),
              )
            }
            className="w-3.5 h-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
          />
          <span className="truncate">{params.allLabel}</span>
        </label>
        <div className="mt-0.5">
          {params.options.map((opt) => {
            const checked = selectedSet ? selectedSet.has(opt.key) : true;
            return (
              <label
                key={opt.key}
                className="flex items-center gap-2.5 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer select-none"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    params.onChange(
                      toggleChecklistSelection(
                        params.selected,
                        opt.key,
                        params.allKeys,
                      ),
                    )
                  }
                  className="w-3.5 h-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer shrink-0"
                />
                <span className="truncate">{opt.label}</span>
              </label>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Group Tab Select */}
      <div
        role="tablist"
        aria-label="Kelompokkan berdasarkan"
        className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-xl max-w-full overflow-x-auto"
      >
        {GROUP_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeGroupBy === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={tab.label}
              title={tab.label}
              onClick={() => onChangeGroupBy(tab.value)}
              className={`inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 rounded-lg ${
                showTabLabels
                  ? 'px-2.5 min-h-10 sm:min-h-8 text-xs font-medium'
                  : 'min-w-10 min-h-10 sm:min-w-8 sm:min-h-8 p-1.5'
              } ${
                active
                  ? 'bg-white text-brand-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {showTabLabels && <span>{tab.label}</span>}
            </button>
          );
        })}

        {hasApprovement && (
          <button
            type="button"
            role="tab"
            aria-selected={activeGroupBy === '__approvalStatus__'}
            aria-label="Status Review & Approval"
            title="Status Review & Approval"
            onClick={() => onChangeGroupBy('__approvalStatus__')}
            className={`inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 rounded-lg ${
              showTabLabels
                ? 'px-2.5 min-h-10 sm:min-h-8 text-xs font-medium'
                : 'min-w-10 min-h-10 sm:min-w-8 sm:min-h-8 p-1.5'
            } ${
              activeGroupBy === '__approvalStatus__'
                ? 'bg-white text-brand-700 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CheckSquare className="w-4 h-4 shrink-0" />
            {showTabLabels && <span>Approval</span>}
          </button>
        )}

        {hasStagedForms && (
          <button
            type="button"
            role="tab"
            aria-selected={activeGroupBy === '__stageProgress__'}
            aria-label="Progres Halaman"
            title="Progres Halaman"
            onClick={() => onChangeGroupBy('__stageProgress__')}
            className={`inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 rounded-lg ${
              showTabLabels
                ? 'px-2.5 min-h-10 sm:min-h-8 text-xs font-medium'
                : 'min-w-10 min-h-10 sm:min-w-8 sm:min-h-8 p-1.5'
            } ${
              activeGroupBy === '__stageProgress__'
                ? 'bg-white text-brand-700 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ListChecks className="w-4 h-4 shrink-0" />
            {showTabLabels && <span>Halaman</span>}
          </button>
        )}
      </div>

      {/* Checklist Filter Dropdown */}
      {showFilterDropdown && (
        <div className="relative">
          <button
            type="button"
            aria-expanded={dropdownOpen}
            aria-haspopup="listbox"
            onClick={() => setDropdownOpen((prev) => !prev)}
            className={`px-3 min-h-10 sm:min-h-9 text-xs font-medium rounded-xl border transition-colors flex items-center gap-2 cursor-pointer max-w-[240px] ${
              hasActiveFilter
                ? 'border-brand-300 bg-brand-50/60 text-brand-700 hover:bg-brand-50'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-white'
            }`}
          >
            <Filter className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{buttonText}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </button>

          {dropdownOpen && (
            <>
              <div
                className="fixed inset-0 z-20"
                onClick={() => setDropdownOpen(false)}
                aria-hidden="true"
              />
              <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl shadow-lg border border-slate-200 z-30 overflow-hidden">
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {activeGroupBy === '__formTitle__' && (
                    <>
                      {teamOptions.length > 0 &&
                        renderChecklistSection({
                          title: 'Partner / Tim',
                          options: teamOptions,
                          allKeys: teamKeys,
                          selected: filterState.formulirTeams,
                          allLabel: 'Semua Tim',
                          onChange: (next) =>
                            onChangeFilterState({
                              ...filterState,
                              formulirTeams: next,
                            }),
                        })}
                      {userOptions.length > 0 &&
                        renderChecklistSection({
                          title: 'Pengguna',
                          options: userOptions,
                          allKeys: userKeys,
                          selected: filterState.formulirUsers,
                          allLabel: 'Semua Pengguna',
                          onChange: (next) =>
                            onChangeFilterState({
                              ...filterState,
                              formulirUsers: next,
                            }),
                        })}
                    </>
                  )}

                  {activeGroupBy === '__teamName__' &&
                    renderChecklistSection({
                      options: teamOptions,
                      allKeys: teamKeys,
                      selected: filterState.partnerTeams,
                      allLabel: 'Pilih Semua',
                      onChange: (next) =>
                        onChangeFilterState({
                          ...filterState,
                          partnerTeams: next,
                        }),
                    })}

                  {activeGroupBy === '__userName__' &&
                    renderChecklistSection({
                      options: formOptions,
                      allKeys: formKeys,
                      selected: filterState.penggunaForms,
                      allLabel: 'Pilih Semua',
                      onChange: (next) =>
                        onChangeFilterState({
                          ...filterState,
                          penggunaForms: next,
                        }),
                    })}

                  {showStageTierFilter &&
                    renderChecklistSection({
                      title: 'Progres Halaman',
                      options: stageTierOptions,
                      allKeys: stageTierKeys,
                      selected: filterState.stageTiers,
                      allLabel: 'Semua Progres Halaman',
                      onChange: (next) =>
                        onChangeFilterState({
                          ...filterState,
                          stageTiers: next,
                        }),
                    })}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
