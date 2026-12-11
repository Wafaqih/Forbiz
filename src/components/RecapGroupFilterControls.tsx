import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  FileText,
  Filter,
  ListChecks,
  RotateCcw,
  Search,
  Tag,
  User,
  Users,
} from 'lucide-react';
import { extractSubmissionTeamName } from '@/src/services/recapService';
import type { RecapSubmissionItem } from '@/src/types/recap';
import { CUSTOM_CONDITION_UNASSIGNED_KEY } from '@/src/utils/customCondition';

export interface RecapFilterOption {
  key: string;
  label: string;
}

export interface RecapFilterState {
  forms: string[] | null;
  teams: string[] | null;
  users: string[] | null;
  stageTiers: string[] | null;
  conditions: string[] | null;
}

export const INITIAL_RECAP_FILTER_STATE: RecapFilterState = {
  forms: null,
  teams: null,
  users: null,
  stageTiers: null,
  conditions: null,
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

export function getSubmissionCustomConditionFilterKey(
  sub: RecapSubmissionItem,
): string {
  const condId = (sub.customConditionId ?? '').trim();
  return condId || CUSTOM_CONDITION_UNASSIGNED_KEY;
}

export function useRecapFilterData(
  submissions: RecapSubmissionItem[],
  submissionsByForm:
    | Record<string, { formTitle: string; count: number; quota?: number | null }>
    | undefined,
  _activeGroupBy: string,
  filterState: RecapFilterState,
  options?: { includeCustomConditions?: boolean },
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

  const includeCustomConditions = options?.includeCustomConditions !== false;

  const conditionOptions = useMemo<RecapFilterOption[]>(() => {
    if (!includeCustomConditions) return [];
    const map = new Map<string, string>();
    let hasUnassigned = false;
    for (const sub of submissions) {
      const condId = (sub.customConditionId ?? '').trim();
      const condLabel = (sub.customConditionLabel ?? '').trim();
      if (!condId || !condLabel) {
        hasUnassigned = true;
      } else if (!map.has(condId)) {
        map.set(condId, condLabel);
      }
    }
    if (map.size === 0) return [];
    const items: RecapFilterOption[] = Array.from(map.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'id'));
    if (hasUnassigned) {
      items.push({
        key: CUSTOM_CONDITION_UNASSIGNED_KEY,
        label: 'Tanpa Kondisi',
      });
    }
    return items;
  }, [includeCustomConditions, submissions]);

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
  const validConditionKeys = useMemo(
    () => new Set(conditionOptions.map((o) => o.key)),
    [conditionOptions],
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
      forms: normalizeList(filterState.forms, validFormKeys),
      teams: normalizeList(filterState.teams, validTeamKeys),
      users: normalizeList(filterState.users, validUserKeys),
      stageTiers: normalizeList(filterState.stageTiers, validStageTierKeys),
      conditions: normalizeList(filterState.conditions, validConditionKeys),
    };
  }, [
    filterState,
    validConditionKeys,
    validFormKeys,
    validStageTierKeys,
    validTeamKeys,
    validUserKeys,
  ]);

  const hasActiveFilter = useMemo(
    () =>
      normalizedFilter.forms !== null ||
      normalizedFilter.teams !== null ||
      normalizedFilter.users !== null ||
      normalizedFilter.stageTiers !== null ||
      normalizedFilter.conditions !== null,
    [normalizedFilter],
  );

  const filteredSubmissions = useMemo(() => {
    if (!hasActiveFilter) return submissions;

    const formSet = normalizedFilter.forms
      ? new Set(normalizedFilter.forms)
      : null;
    const teamSet = normalizedFilter.teams
      ? new Set(normalizedFilter.teams)
      : null;
    const userSet = normalizedFilter.users
      ? new Set(normalizedFilter.users)
      : null;
    const stageSet = normalizedFilter.stageTiers
      ? new Set(normalizedFilter.stageTiers)
      : null;
    const conditionSet = normalizedFilter.conditions
      ? new Set(normalizedFilter.conditions)
      : null;

    return submissions.filter((sub) => {
      if (formSet && !formSet.has(sub.formId)) return false;
      if (teamSet && !teamSet.has(getSubmissionTeamFilterKey(sub))) return false;
      if (userSet && !userSet.has(getSubmissionUserFilterKey(sub))) return false;
      if (stageSet && !stageSet.has(getSubmissionStageTierKey(sub))) return false;
      if (
        conditionSet &&
        !conditionSet.has(getSubmissionCustomConditionFilterKey(sub))
      ) {
        return false;
      }
      return true;
    });
  }, [hasActiveFilter, normalizedFilter, submissions]);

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

    const parts = [
      summarizeSelection(normalizedFilter.forms, formOptions, 'Formulir'),
      summarizeSelection(normalizedFilter.teams, teamOptions, 'Tim'),
      summarizeSelection(normalizedFilter.users, userOptions, 'Pengguna'),
      summarizeSelection(normalizedFilter.stageTiers, stageTierOptions, 'Progres'),
      summarizeSelection(normalizedFilter.conditions, conditionOptions, 'Kondisi'),
    ].filter((p): p is string => Boolean(p));

    return parts.length > 0 ? parts.join(' · ') : undefined;
  }, [
    conditionOptions,
    formOptions,
    normalizedFilter,
    stageTierOptions,
    teamOptions,
    userOptions,
  ]);

  const filterScopeKey = useMemo(() => {
    const f = normalizedFilter.forms
      ? normalizedFilter.forms.slice().sort().join(',')
      : 'all';
    const t = normalizedFilter.teams
      ? normalizedFilter.teams.slice().sort().join(',')
      : 'all';
    const u = normalizedFilter.users
      ? normalizedFilter.users.slice().sort().join(',')
      : 'all';
    const s = normalizedFilter.stageTiers
      ? normalizedFilter.stageTiers.slice().sort().join(',')
      : 'all';
    const c = normalizedFilter.conditions
      ? normalizedFilter.conditions.slice().sort().join(',')
      : 'all';
    return `f:${f}|t:${t}|u:${u}|s:${s}|c:${c}`;
  }, [normalizedFilter]);

  return {
    teamOptions,
    userOptions,
    formOptions,
    stageTierOptions,
    conditionOptions,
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
  hasCustomConditions?: boolean;
  onChangeGroupBy: (nextGroupBy: string) => void;
  filterState: RecapFilterState;
  onChangeFilterState: (next: RecapFilterState) => void;
  teamOptions: RecapFilterOption[];
  userOptions: RecapFilterOption[];
  formOptions: RecapFilterOption[];
  stageTierOptions?: RecapFilterOption[];
  conditionOptions?: RecapFilterOption[];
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
  hasCustomConditions = false,
  onChangeGroupBy,
  filterState,
  onChangeFilterState,
  teamOptions,
  userOptions,
  formOptions,
  stageTierOptions = [],
  conditionOptions = [],
  hasActiveFilter,
  filterLabel,
  showTabLabels = false,
}: RecapGroupFilterControlsProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [optionSearch, setOptionSearch] = useState('');
  const triggerButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setDropdownOpen(false);
  }, [activeGroupBy]);

  useEffect(() => {
    if (!dropdownOpen) {
      setOptionSearch('');
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
        triggerButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dropdownOpen]);

  const showStageTierFilter = stageTierOptions.length > 1;
  const showConditionFilter = conditionOptions.length > 0;
  const showFilterDropdown =
    formOptions.length > 0 ||
    teamOptions.length > 0 ||
    userOptions.length > 0 ||
    showStageTierFilter ||
    showConditionFilter;

  const buttonText = filterLabel || 'Filter';

  const teamKeys = useMemo(() => teamOptions.map((o) => o.key), [teamOptions]);
  const userKeys = useMemo(() => userOptions.map((o) => o.key), [userOptions]);
  const formKeys = useMemo(() => formOptions.map((o) => o.key), [formOptions]);
  const stageTierKeys = useMemo(
    () => stageTierOptions.map((o) => o.key),
    [stageTierOptions],
  );
  const conditionKeys = useMemo(
    () => conditionOptions.map((o) => o.key),
    [conditionOptions],
  );

  const totalOptionsCount =
    formOptions.length +
    teamOptions.length +
    userOptions.length +
    (showStageTierFilter ? stageTierOptions.length : 0) +
    (showConditionFilter ? conditionOptions.length : 0);
  const normalizedSearch = optionSearch.trim().toLowerCase();

  const renderChecklistSection = (params: {
    title: string;
    options: RecapFilterOption[];
    allKeys: string[];
    selected: string[] | null;
    allLabel: string;
    onChange: (next: string[] | null) => void;
  }) => {
    if (params.options.length === 0) return null;

    const visibleOptions = normalizedSearch
      ? params.options.filter((opt) =>
          opt.label.toLowerCase().includes(normalizedSearch),
        )
      : params.options;

    if (normalizedSearch && visibleOptions.length === 0) {
      return null;
    }

    const isAll =
      params.selected === null || params.selected.length >= params.allKeys.length;
    const selectedSet = isAll ? null : new Set(params.selected);

    return (
      <div className="py-2">
        <div className="px-3.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {params.title}
        </div>
        {!normalizedSearch && (
          <label className="flex items-center gap-2.5 px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isAll}
              onChange={() =>
                params.onChange(
                  toggleAllChecklistSelection(params.selected, params.allKeys),
                )
              }
              className="w-3.5 h-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer shrink-0"
            />
            <span className="truncate">{params.allLabel}</span>
          </label>
        )}
        <div className={normalizedSearch ? '' : 'mt-0.5'}>
          {visibleOptions.map((opt) => {
            const checked = selectedSet ? selectedSet.has(opt.key) : true;
            return (
              <label
                key={opt.key}
                className="flex items-center gap-2.5 px-3.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer select-none"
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

  const hasSearchMatches =
    !normalizedSearch ||
    formOptions.some((o) => o.label.toLowerCase().includes(normalizedSearch)) ||
    teamOptions.some((o) => o.label.toLowerCase().includes(normalizedSearch)) ||
    userOptions.some((o) => o.label.toLowerCase().includes(normalizedSearch)) ||
    (showStageTierFilter &&
      stageTierOptions.some((o) =>
        o.label.toLowerCase().includes(normalizedSearch),
      )) ||
    (showConditionFilter &&
      conditionOptions.some((o) =>
        o.label.toLowerCase().includes(normalizedSearch),
      ));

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

        {hasCustomConditions && (
          <button
            type="button"
            role="tab"
            aria-selected={activeGroupBy === '__customCondition__'}
            aria-label="Kondisi Kustom"
            title="Kondisi Kustom"
            onClick={() => onChangeGroupBy('__customCondition__')}
            className={`inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 rounded-lg ${
              showTabLabels
                ? 'px-2.5 min-h-10 sm:min-h-8 text-xs font-medium'
                : 'min-w-10 min-h-10 sm:min-w-8 sm:min-h-8 p-1.5'
            } ${
              activeGroupBy === '__customCondition__'
                ? 'bg-white text-brand-700 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Tag className="w-4 h-4 shrink-0" />
            {showTabLabels && <span>Kondisi</span>}
          </button>
        )}
      </div>

      {/* Multi-Dimension Checklist Filter Dropdown */}
      {showFilterDropdown && (
        <div className="relative">
          <button
            ref={triggerButtonRef}
            type="button"
            aria-expanded={dropdownOpen}
            aria-haspopup="true"
            title={buttonText}
            onClick={() => setDropdownOpen((prev) => !prev)}
            className={`px-3 min-h-10 sm:min-h-9 text-xs font-medium rounded-xl border transition-colors flex items-center gap-2 cursor-pointer max-w-[240px] sm:max-w-[280px] ${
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
              <div className="absolute left-0 lg:left-auto lg:right-0 mt-1.5 w-72 max-w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-lg border border-slate-200 z-30 overflow-hidden fb-modal-panel">
                <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Filter Data
                  </span>
                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={() => onChangeFilterState(INITIAL_RECAP_FILTER_STATE)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:text-brand-700 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Filter</span>
                    </button>
                  )}
                </div>

                {totalOptionsCount > 12 && (
                  <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/50">
                    <div className="relative">
                      <Search
                        className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={optionSearch}
                        onChange={(e) => setOptionSearch(e.target.value)}
                        placeholder="Cari formulir, tim, pengguna..."
                        aria-label="Cari opsi filter"
                        className="w-full min-h-8 pl-8 pr-2.5 py-1 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500"
                      />
                    </div>
                  </div>
                )}

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {!hasSearchMatches ? (
                    <p className="px-3.5 py-6 text-center text-xs text-slate-500">
                      Tidak ada opsi yang cocok.
                    </p>
                  ) : (
                    <>
                      {renderChecklistSection({
                        title: 'Formulir',
                        options: formOptions,
                        allKeys: formKeys,
                        selected: filterState.forms,
                        allLabel: 'Semua Formulir',
                        onChange: (next) =>
                          onChangeFilterState({
                            ...filterState,
                            forms: next,
                          }),
                      })}
                      {renderChecklistSection({
                        title: 'Partner / Tim',
                        options: teamOptions,
                        allKeys: teamKeys,
                        selected: filterState.teams,
                        allLabel: 'Semua Tim',
                        onChange: (next) =>
                          onChangeFilterState({
                            ...filterState,
                            teams: next,
                          }),
                      })}
                      {renderChecklistSection({
                        title: 'Pengguna',
                        options: userOptions,
                        allKeys: userKeys,
                        selected: filterState.users,
                        allLabel: 'Semua Pengguna',
                        onChange: (next) =>
                          onChangeFilterState({
                            ...filterState,
                            users: next,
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
                      {showConditionFilter &&
                        renderChecklistSection({
                          title: 'Kondisi Kustom',
                          options: conditionOptions,
                          allKeys: conditionKeys,
                          selected: filterState.conditions,
                          allLabel: 'Semua Kondisi',
                          onChange: (next) =>
                            onChangeFilterState({
                              ...filterState,
                              conditions: next,
                            }),
                        })}
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
