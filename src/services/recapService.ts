import type { FormSummary } from '@/src/types/form';
import type {
  EarningsSummaryResponse,
  PartnerOption,
  RecapApprovalFilter,
  RecapBasis,
  RecapConditionFilter,
  RecapFeeConfig,
  RecapPaymentStatus,
  RecapPaymentStatusEntry,
  RecapRecord,
  RecapShareRecord,
  RecapSubmissionItem,
  RecapSummaryRow,
} from '@/src/types/recap';
import { hydrateTimestamps, type Unsubscribe } from '@/src/types/timestamp';
import {
  ApiError,
  apiFetch,
  createPollingSubscription,
  notifyTopic,
} from '@/src/utils/apiClient';
import {
  APPROVAL_STATUS_META,
  normalizeApprovalStatus,
} from '@/src/utils/approvement';
import { CUSTOM_CONDITION_UNASSIGNED_KEY } from '@/src/utils/customCondition';
import {
  formatMetricsRowAsText,
  isConsentAnswer,
  isMetricsRowAnswer,
  isSocialMediaAnswer,
  isUploadedFileAnswerArray,
} from '@/src/utils/formFieldUtils';

export async function getUserForms(_ownerId: string): Promise<FormSummary[]> {
  const res = await apiFetch<{ forms: FormSummary[] }>('/api/forms/mine');
  return hydrateTimestamps(res.forms ?? []);
}

const RECAP_INCLUDE_ALREADY_RECAPPED_KEY_PREFIX =
  'forbiz_recap_include_recapped_';

export function getRecapIncludeAlreadyRecapped(uid?: string | null): boolean {
  if (typeof window === 'undefined' || !uid) return false;
  try {
    return (
      window.localStorage.getItem(
        `${RECAP_INCLUDE_ALREADY_RECAPPED_KEY_PREFIX}${uid}`,
      ) === '1'
    );
  } catch {
    return false;
  }
}

export function setRecapIncludeAlreadyRecapped(
  uid: string | null | undefined,
  include: boolean,
): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(
      `${RECAP_INCLUDE_ALREADY_RECAPPED_KEY_PREFIX}${uid}`,
      include ? '1' : '0',
    );
  } catch {
    // ignore storage quota errors
  }
}

export async function createRecap(input: {
  ownerId: string;
  ownerName?: string;
  title: string;
  selectedFormIds: string[];
  recapBasis?: RecapBasis;
  formQuotas?: Record<string, number>;
  approvalFilter?: RecapApprovalFilter;
  conditionFilter?: RecapConditionFilter;
}): Promise<string> {
  const {
    ownerId,
    ownerName,
    title,
    recapBasis,
    formQuotas,
    approvalFilter,
    conditionFilter,
  } = input;
  const selectedFormIds = input.selectedFormIds.slice(0, 50);

  if (!title.trim()) {
    throw new Error('Judul rekap wajib diisi.');
  }
  if (selectedFormIds.length === 0) {
    throw new Error('Pilih minimal satu formulir untuk direkap.');
  }

  const res = await apiFetch<{ id: string }>('/api/recaps', {
    method: 'POST',
    body: {
      ownerName: (ownerName ?? '').trim().slice(0, 80),
      title: title.trim().slice(0, 150),
      selectedFormIds,
      ...(recapBasis === 'quota'
        ? { recapBasis: 'quota', formQuotas: formQuotas ?? {} }
        : { recapBasis: 'responses' }),
      ...(approvalFilter ? { approvalFilter } : {}),
      ...(conditionFilter ? { conditionFilter } : {}),
    },
  });

  notifyTopic('recaps:mine', `recaps:mine:${ownerId}`);
  return res.id;
}

export function extractSubmissionTeamName(
  sub: RecapSubmissionItem,
): string | null {
  for (const [qId, v] of Object.entries(sub.answers ?? {})) {
    if (v && typeof v === 'object' && 'teamName' in v) {
      const team = String((v as { teamName?: unknown }).teamName || '').trim();
      if (team) return team;
    }
    if (sub.questionSnapshots) {
      const qSnap = sub.questionSnapshots.find((q) => q.id === qId);
      if (
        qSnap &&
        (qSnap.type === 'choice_team' ||
          /tim|team|handle|partner|anggota/i.test(qSnap.title))
      ) {
        const textVal = String(v ?? '').trim();
        if (textVal) return textVal;
      }
    }
  }
  return null;
}

export function extractRecapTeams(submissions: RecapSubmissionItem[]): {
  teams: string[];
  hasNoTeam: boolean;
} {
  const teamMap = new Map<string, string>();
  let hasNoTeam = false;

  for (const sub of submissions) {
    const teamName = extractSubmissionTeamName(sub);
    if (!teamName) {
      hasNoTeam = true;
    } else {
      const key = teamName.toLowerCase();
      if (!teamMap.has(key)) {
        teamMap.set(key, teamName);
      }
    }
  }

  const teams = Array.from(teamMap.values()).sort((a, b) =>
    a.localeCompare(b, 'id'),
  );

  return { teams, hasNoTeam };
}

export function filterSubmissionsByTeam(
  submissions: RecapSubmissionItem[],
  teamFilter: string,
): RecapSubmissionItem[] {
  if (!teamFilter || teamFilter === '__all__') {
    return submissions;
  }
  if (teamFilter === '__no_team__') {
    return submissions.filter((sub) => extractSubmissionTeamName(sub) === null);
  }
  const target = teamFilter.trim().toLowerCase();
  return submissions.filter(
    (sub) => (extractSubmissionTeamName(sub) ?? '').toLowerCase() === target,
  );
}

export function filterSubmissionsForPartnerShare(
  submissions: RecapSubmissionItem[],
  share: RecapShareRecord,
): RecapSubmissionItem[] {
  const partnerId = share.partnerId;
  const connectionId = share.connectionId;
  const partnerName = (share.partnerName ?? '').trim().toLowerCase();

  return submissions.filter((sub) => {
    if (sub.userId === partnerId) return true;

    for (const [, v] of Object.entries(sub.answers ?? {})) {
      if (v && typeof v === 'object') {
        const obj = v as Record<string, unknown>;
        if (obj.connectionId && obj.connectionId === connectionId) return true;
        if (obj.memberId && obj.memberId === partnerId) return true;
        if (
          obj.teamName &&
          String(obj.teamName).trim().toLowerCase() === partnerName
        ) {
          return true;
        }
      }
      if (typeof v === 'string') {
        const text = v.trim().toLowerCase();
        if (connectionId && text === connectionId.toLowerCase()) return true;
        if (partnerName && text === partnerName) return true;
      }
    }

    const subUserName = (sub.userName ?? '').trim().toLowerCase();
    if (subUserName && partnerName && subUserName === partnerName) return true;

    const extractedTeam = extractSubmissionTeamName(sub);
    if (
      extractedTeam &&
      partnerName &&
      extractedTeam.trim().toLowerCase() === partnerName
    ) {
      return true;
    }

    return false;
  });
}

export interface RecapSummaryOptions {
  recapBasis?: RecapBasis;
  submissionsByForm?: Record<
    string,
    { formTitle: string; count: number; quota?: number | null }
  >;
  totalQuota?: number;
  includeRemainingQuota?: boolean;
}

export function buildMultiFormSummary(
  submissions: RecapSubmissionItem[],
  groupBy: string,
  options?: RecapSummaryOptions,
): { rows: RecapSummaryRow[]; totalMatches: number } {
  const isQuotaBasis = options?.recapBasis === 'quota';
  const formEntries = Object.values(options?.submissionsByForm ?? {});
  const computedTotalQuota =
    typeof options?.totalQuota === 'number' && options.totalQuota >= 0
      ? options.totalQuota
      : formEntries.reduce(
          (sum, item) => sum + Math.max(0, Number(item.quota ?? item.count) || 0),
          0,
        );

  if (
    isQuotaBasis &&
    groupBy === '__formTitle__' &&
    formEntries.length > 0 &&
    options?.includeRemainingQuota !== false
  ) {
    const formBuckets = new Map<string, { label: string; count: number }>();
    let totalMatches = 0;

    for (const item of formEntries) {
      const label = (item.formTitle ?? '').trim() || 'Formulir';
      const key = label.toLowerCase();
      const quotaCount = Math.max(0, Math.floor(Number(item.quota ?? item.count) || 0));
      const existing = formBuckets.get(key);
      if (existing) {
        existing.count += quotaCount;
      } else {
        formBuckets.set(key, { label, count: quotaCount });
      }
      totalMatches += quotaCount;
    }

    const rows: RecapSummaryRow[] = Array.from(formBuckets.entries())
      .map(([key, item]) => ({
        key,
        label: item.label,
        count: item.count,
        isEmpty: false,
      }))
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        return a.label.localeCompare(b.label, 'id');
      });

    return { rows, totalMatches };
  }

  const buckets = new Map<
    string,
    {
      label: string;
      count: number;
      isEmpty: boolean;
      sortRank?: number;
      stagedItems: NonNullable<RecapSubmissionItem['stageProgress']>[];
    }
  >();

  const addEntry = (
    rawLabel: string,
    isEmpty = false,
    explicitKey?: string,
    stageProgress?: RecapSubmissionItem['stageProgress'],
    sortRank?: number,
  ) => {
    const cleanLabel = rawLabel.trim();
    const key = explicitKey ?? (isEmpty ? '__empty__' : cleanLabel.toLowerCase());
    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
      if (stageProgress && stageProgress.totalStages > 1) {
        existing.stagedItems.push(stageProgress);
      }
    } else {
      buckets.set(key, {
        label: isEmpty ? '(Kosong)' : cleanLabel,
        count: 1,
        isEmpty,
        sortRank,
        stagedItems:
          stageProgress && stageProgress.totalStages > 1 ? [stageProgress] : [],
      });
    }
  };

  let totalMatches = 0;

  for (const sub of submissions) {
    if (groupBy === '__userName__') {
      const name = (sub.userName ?? '').trim();
      if (!name) {
        addEntry('', true, undefined, sub.stageProgress);
      } else {
        addEntry(name, false, undefined, sub.stageProgress);
      }
      totalMatches += 1;
      continue;
    }

    if (groupBy === '__submittedDate__') {
      const ts = sub.submittedAt;
      if (ts && typeof ts.toDate === 'function') {
        const d = ts.toDate();
        const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const formatted = new Intl.DateTimeFormat('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }).format(d);
        addEntry(formatted, false, dateKey, sub.stageProgress);
      } else {
        addEntry('-', true, '__no_date__', sub.stageProgress);
      }
      totalMatches += 1;
      continue;
    }

    if (groupBy === '__formTitle__') {
      const title = (sub.formTitle ?? '').trim() || 'Formulir';
      addEntry(title, false, undefined, sub.stageProgress);
      totalMatches += 1;
      continue;
    }

    if (groupBy === '__teamName__') {
      const foundTeam = extractSubmissionTeamName(sub);
      if (!foundTeam) {
        addEntry('(Tanpa Tim)', true, undefined, sub.stageProgress);
      } else {
        addEntry(foundTeam, false, undefined, sub.stageProgress);
      }
      totalMatches += 1;
      continue;
    }

    if (groupBy === '__approvalStatus__') {
      const status = normalizeApprovalStatus(sub.approvalStatus);
      addEntry(APPROVAL_STATUS_META[status].label, false, status, sub.stageProgress);
      totalMatches += 1;
      continue;
    }

    if (groupBy === '__customCondition__') {
      const condId = (sub.customConditionId ?? '').trim();
      const condLabel = (sub.customConditionLabel ?? '').trim();
      if (!condId || !condLabel) {
        addEntry(
          'Tanpa Kondisi',
          true,
          CUSTOM_CONDITION_UNASSIGNED_KEY,
          sub.stageProgress,
        );
      } else {
        addEntry(condLabel, false, condId, sub.stageProgress);
      }
      totalMatches += 1;
      continue;
    }

    if (groupBy === '__stageProgress__') {
      const sp = sub.stageProgress;
      if (sp && sp.totalStages > 1) {
        const tierKey = `__stage_${sp.submittedCount}_${sp.totalStages}__`;
        const label = sp.isFullySubmitted
          ? `Selesai Semua (${sp.submittedCount}/${sp.totalStages} halaman)`
          : `${sp.submittedCount}/${sp.totalStages} halaman dikirim`;
        const ratioRank = (sp.submittedCount / sp.totalStages) * 10000 + sp.totalStages;
        addEntry(label, false, tierKey, sp, ratioRank);
      } else {
        addEntry('Formulir Standar (1 Halaman)', true, '__stage_non_staged__', undefined, -1);
      }
      totalMatches += 1;
      continue;
    }

    let val = sub.answers?.[groupBy];
    if (val === undefined && sub.questionSnapshots) {
      const matchSnap = sub.questionSnapshots.find((q) => q.title === groupBy);
      if (matchSnap) {
        val = sub.answers?.[matchSnap.id];
      }
    }

    if (
      val === undefined ||
      val === null ||
      val === '' ||
      (Array.isArray(val) && val.length === 0)
    ) {
      addEntry('', true);
      totalMatches += 1;
    } else if (isUploadedFileAnswerArray(val)) {
      for (const fileItem of val) {
        addEntry(fileItem.fileName || 'File terlampir');
        totalMatches += 1;
      }
    } else if (Array.isArray(val)) {
      let added = 0;
      for (const item of val) {
        const text = String(item ?? '').trim();
        if (text) {
          addEntry(text);
          added += 1;
          totalMatches += 1;
        }
      }
      if (added === 0) {
        addEntry('', true);
        totalMatches += 1;
      }
    } else if (isMetricsRowAnswer(val)) {
      const text = formatMetricsRowAsText(val).trim();
      if (!text) {
        addEntry('', true);
      } else {
        addEntry(text);
      }
      totalMatches += 1;
    } else if (isConsentAnswer(val)) {
      addEntry(val.agreed ? 'Disetujui' : 'Tidak dicentang');
      totalMatches += 1;
    } else if (isSocialMediaAnswer(val)) {
      const text = Object.values(val)
        .map((item) => `${item.platform}: @${item.username}`)
        .join(', ');
      if (!text.trim()) {
        addEntry('', true);
      } else {
        addEntry(text);
      }
      totalMatches += 1;
    } else if (typeof val === 'object' && val !== null) {
      const obj = val as Record<string, unknown>;
      if ('teamName' in obj) {
        addEntry(String(obj.teamName || 'Tim dipilih'));
      } else if ('fileName' in obj) {
        addEntry(String(obj.fileName || 'File terlampir'));
      } else {
        addEntry(JSON.stringify(val));
      }
      totalMatches += 1;
    } else {
      const text = String(val).trim();
      if (!text) {
        addEntry('', true);
      } else {
        addEntry(text);
      }
      totalMatches += 1;
    }
  }

  if (
    isQuotaBasis &&
    options?.includeRemainingQuota !== false &&
    computedTotalQuota > totalMatches
  ) {
    const remaining = computedTotalQuota - totalMatches;
    buckets.set('__remaining_quota__', {
      label: '(Sisa Kuota)',
      count: remaining,
      isEmpty: true,
      stagedItems: [],
    });
    totalMatches = computedTotalQuota;
  }

  const formatBucketSupportingText = (
    stagedItems: NonNullable<RecapSubmissionItem['stageProgress']>[],
  ): string | undefined => {
    if (stagedItems.length === 0) return undefined;
    if (groupBy === '__stageProgress__') {
      const fullyApprovedCount = stagedItems.filter((s) => s.isFullyApproved).length;
      if (fullyApprovedCount === stagedItems.length) {
        return 'Semua halaman disetujui';
      }
      if (fullyApprovedCount > 0) {
        return `${fullyApprovedCount}/${stagedItems.length} disetujui penuh`;
      }
      const totalApproved = stagedItems.reduce((acc, s) => acc + s.approvedCount, 0);
      if (totalApproved > 0) {
        return `${totalApproved} halaman disetujui`;
      }
      return undefined;
    }
    if (stagedItems.length === 1) {
      const sp = stagedItems[0];
      if (sp.isFullySubmitted && sp.isFullyApproved) {
        return `Selesai ${sp.submittedCount}/${sp.totalStages} halaman`;
      }
      if (sp.approvedCount > 0 && sp.approvedCount !== sp.submittedCount) {
        return `${sp.submittedCount}/${sp.totalStages} halaman dikirim · ${sp.approvedCount} disetujui`;
      }
      return `${sp.submittedCount}/${sp.totalStages} halaman dikirim`;
    }
    const fullyCount = stagedItems.filter((s) => s.isFullySubmitted).length;
    const sumSubmitted = stagedItems.reduce((acc, s) => acc + s.submittedCount, 0);
    const sumTotal = stagedItems.reduce((acc, s) => acc + s.totalStages, 0);
    return `${sumSubmitted}/${sumTotal} halaman · ${fullyCount}/${stagedItems.length} selesai penuh`;
  };

  const rows: RecapSummaryRow[] = Array.from(buckets.entries())
    .map(([key, item]) => {
      const supportingText = formatBucketSupportingText(item.stagedItems);
      return {
        key,
        label: item.label,
        count: item.count,
        isEmpty: item.isEmpty,
        ...(supportingText ? { supportingText } : {}),
        _sortRank: item.sortRank,
      };
    })
    .sort((a, b) => {
      if (a.isEmpty !== b.isEmpty) {
        return a.isEmpty ? 1 : -1;
      }
      if (
        groupBy === '__stageProgress__' &&
        typeof a._sortRank === 'number' &&
        typeof b._sortRank === 'number' &&
        b._sortRank !== a._sortRank
      ) {
        return b._sortRank - a._sortRank;
      }
      if (b.count !== a.count) {
        return b.count - a.count;
      }
      return a.label.localeCompare(b.label, 'id');
    })
    .map(({ _sortRank: _ignored, ...row }) => row);

  return { rows, totalMatches };
}

export function subscribeUserRecaps(
  ownerId: string,
  onData: (recaps: RecapRecord[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return createPollingSubscription(
    ['recaps:mine', `recaps:mine:${ownerId}`],
    async () => {
      const res = await apiFetch<{ recaps: RecapRecord[] }>('/api/recaps/mine');
      const items = hydrateTimestamps(res.recaps ?? []);
      items.sort(
        (a, b) =>
          (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
      );
      return items;
    },
    onData,
    onError,
    6000,
  );
}

export async function getRecapById(
  recapId: string,
): Promise<RecapRecord | null> {
  try {
    const res = await apiFetch<{ recap: RecapRecord | null }>(
      `/api/recaps/${encodeURIComponent(recapId)}`,
    );
    return res.recap ? hydrateTimestamps(res.recap) : null;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
      return null;
    }
    throw error;
  }
}

export async function deleteRecapRecord(
  recapId: string,
  ownerId: string,
): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/recaps/${encodeURIComponent(recapId)}`, {
    method: 'DELETE',
  });
  notifyTopic(
    'recaps:mine',
    `recaps:mine:${ownerId}`,
    'recap-shares:owned',
    `recap-shares:owned:${ownerId}`,
    'recap-shares:incoming',
    'earnings:mine',
    `earnings:mine:${ownerId}`,
  );
}

export function getFeesForGroupFromConfig(
  feeCfg: RecapFeeConfig | null | undefined,
  groupKey: string,
  fallbackGroupKey = '__userName__',
): Record<string, number> {
  if (!feeCfg) return {};
  if (feeCfg.feesByGroup && typeof feeCfg.feesByGroup === 'object') {
    const groupMap = feeCfg.feesByGroup[groupKey];
    if (groupMap && typeof groupMap === 'object') {
      return { ...groupMap };
    }
    return {};
  }
  const legacyGroup = feeCfg.groupBy || fallbackGroupKey;
  if (legacyGroup === groupKey && feeCfg.rowFees) {
    return { ...feeCfg.rowFees };
  }
  return {};
}

export function getLockedRowsForGroupFromConfig(
  feeCfg: RecapFeeConfig | null | undefined,
  groupKey: string,
  fallbackGroupKey = '__userName__',
): string[] {
  if (!feeCfg) return [];
  if (feeCfg.lockedRowsByGroup && typeof feeCfg.lockedRowsByGroup === 'object') {
    const arr = feeCfg.lockedRowsByGroup[groupKey];
    if (Array.isArray(arr)) return arr;
    return [];
  }
  const groupFees = getFeesForGroupFromConfig(feeCfg, groupKey, fallbackGroupKey);
  return Object.entries(groupFees)
    .filter(([, val]) => Number(val) > 0)
    .map(([k]) => k);
}

function findFeeInGroupMap(
  groupFees: Record<string, number> | undefined,
  rowKey: string,
  userId?: string,
  groupUserIds?: Record<string, string>,
): number | undefined {
  if (!groupFees) return undefined;
  if (rowKey && groupFees[rowKey] !== undefined && Number(groupFees[rowKey]) > 0) {
    return Math.max(0, Number(groupFees[rowKey]) || 0);
  }
  if (userId && groupUserIds) {
    for (const [k, uid] of Object.entries(groupUserIds)) {
      if (uid === userId && groupFees[k] !== undefined && Number(groupFees[k]) > 0) {
        return Math.max(0, Number(groupFees[k]) || 0);
      }
    }
  }
  return undefined;
}

function resolveSubmissionFeeFromGroups(
  sub: RecapSubmissionItem,
  feesByGroup: Record<string, Record<string, number>>,
  rowUserIdsByGroup: Record<string, Record<string, string>>,
): number {
  const userName = (sub.userName ?? '').trim();
  const userKey = userName ? userName.toLowerCase() : '__empty__';
  const userFee = findFeeInGroupMap(
    feesByGroup.__userName__,
    userKey,
    sub.userId,
    rowUserIdsByGroup.__userName__,
  );
  if (userFee !== undefined) return userFee;

  const teamName = extractSubmissionTeamName(sub);
  const teamKey = teamName ? teamName.trim().toLowerCase() : '__empty__';
  const teamFee = findFeeInGroupMap(
    feesByGroup.__teamName__,
    teamKey,
    undefined,
    rowUserIdsByGroup.__teamName__,
  );
  if (teamFee !== undefined) return teamFee;

  const formTitle = (sub.formTitle ?? '').trim() || 'Formulir';
  const formKey = formTitle.toLowerCase();
  const formFee = findFeeInGroupMap(feesByGroup.__formTitle__, formKey);
  if (formFee !== undefined) return formFee;

  const stageKey =
    sub.stageProgress && sub.stageProgress.totalStages > 1
      ? `__stage_${sub.stageProgress.submittedCount}_${sub.stageProgress.totalStages}__`
      : '__stage_non_staged__';
  const stageFee = findFeeInGroupMap(feesByGroup.__stageProgress__, stageKey);
  if (stageFee !== undefined) return stageFee;

  const approvalKey = normalizeApprovalStatus(sub.approvalStatus);
  const approvalFee = findFeeInGroupMap(feesByGroup.__approvalStatus__, approvalKey);
  if (approvalFee !== undefined) return approvalFee;

  const condKey = (sub.customConditionId ?? '').trim() || CUSTOM_CONDITION_UNASSIGNED_KEY;
  const condFee = findFeeInGroupMap(feesByGroup.__customCondition__, condKey);
  if (condFee !== undefined) return condFee;

  for (const [groupKey, groupFees] of Object.entries(feesByGroup)) {
    if (
      groupKey === '__userName__' ||
      groupKey === '__teamName__' ||
      groupKey === '__formTitle__' ||
      groupKey === '__stageProgress__' ||
      groupKey === '__approvalStatus__' ||
      groupKey === '__customCondition__'
    ) {
      continue;
    }
    let val = sub.answers?.[groupKey];
    if (val === undefined && sub.questionSnapshots) {
      const snap = sub.questionSnapshots.find((q) => q.title === groupKey);
      if (snap) val = sub.answers?.[snap.id];
    }
    const candidateKeys: string[] = [];
    if (val === undefined || val === null || val === '') {
      candidateKeys.push('__empty__');
    } else if (isUploadedFileAnswerArray(val)) {
      for (const fileItem of val) {
        const key = String(fileItem.fileName || 'File terlampir').trim().toLowerCase();
        if (key) candidateKeys.push(key);
      }
    } else if (Array.isArray(val)) {
      for (const item of val) {
        const text = String(item ?? '').trim().toLowerCase();
        if (text) candidateKeys.push(text);
      }
    } else if (isMetricsRowAnswer(val)) {
      const text = formatMetricsRowAsText(val).trim().toLowerCase();
      candidateKeys.push(text || '__empty__');
    } else if (isConsentAnswer(val)) {
      candidateKeys.push(val.agreed ? 'disetujui' : 'tidak dicentang');
    } else if (typeof val === 'object' && val !== null) {
      const obj = val as Record<string, unknown>;
      if ('teamName' in obj) {
        candidateKeys.push(String(obj.teamName || 'Tim dipilih').trim().toLowerCase());
      } else if ('fileName' in obj) {
        candidateKeys.push(String(obj.fileName || 'File terlampir').trim().toLowerCase());
      }
    } else {
      const text = String(val).trim().toLowerCase();
      candidateKeys.push(text || '__empty__');
    }
    for (const ck of candidateKeys) {
      const matched = findFeeInGroupMap(groupFees, ck);
      if (matched !== undefined) return matched;
    }
  }

  return 0;
}

export function resolveOwnerTotalPayout(
  recap: Pick<RecapRecord, 'summaryData' | 'feeConfig'>,
  overrideFeesByGroup?: Record<string, Record<string, number>>,
): { totalMatches: number; totalPayout: number } {
  const subs = recap.summaryData?.submissions ?? [];
  const recapBasis = recap.summaryData?.recapBasis;
  const isQuotaBasis = recapBasis === 'quota';
  const submissionsByForm = recap.summaryData?.submissionsByForm ?? {};
  const formEntries = Object.values(submissionsByForm);
  const computedTotalQuota =
    typeof recap.summaryData?.totalQuota === 'number' &&
    recap.summaryData.totalQuota >= 0
      ? recap.summaryData.totalQuota
      : formEntries.reduce(
          (sum, item) => sum + Math.max(0, Number(item.quota ?? item.count) || 0),
          0,
        );

  const feeCfg = recap.feeConfig;
  let feesByGroup: Record<string, Record<string, number>> = {};
  if (overrideFeesByGroup) {
    feesByGroup = overrideFeesByGroup;
  } else if (feeCfg?.feesByGroup && typeof feeCfg.feesByGroup === 'object') {
    feesByGroup = feeCfg.feesByGroup;
  } else if (feeCfg) {
    const legacyGroup =
      feeCfg.groupBy || (isQuotaBasis ? '__formTitle__' : '__userName__');
    feesByGroup = { [legacyGroup]: feeCfg.rowFees ?? {} };
  }

  const rowUserIdsByGroup: Record<string, Record<string, string>> =
    feeCfg?.rowUserIdsByGroup && typeof feeCfg.rowUserIdsByGroup === 'object'
      ? feeCfg.rowUserIdsByGroup
      : feeCfg?.rowUserIds && feeCfg.groupBy
        ? { [feeCfg.groupBy]: feeCfg.rowUserIds }
        : {};

  let totalPayout = 0;
  for (const sub of subs) {
    totalPayout += resolveSubmissionFeeFromGroups(
      sub,
      feesByGroup,
      rowUserIdsByGroup,
    );
  }

  let totalMatches = subs.length;
  if (isQuotaBasis) {
    totalMatches = Math.max(subs.length, computedTotalQuota);
    const remainingQuota = Math.max(0, computedTotalQuota - subs.length);
    if (remainingQuota > 0) {
      const formFees = feesByGroup.__formTitle__ ?? {};
      let allocatedFormRemaining = 0;
      let allocatedRemainingPayout = 0;
      for (const item of formEntries) {
        const quota = Math.max(0, Math.floor(Number(item.quota ?? item.count) || 0));
        const rem = Math.max(0, quota - item.count);
        if (rem <= 0) continue;
        const formKey = ((item.formTitle ?? '').trim() || 'Formulir').toLowerCase();
        const formUnitFee = Math.max(0, Number(formFees[formKey]) || 0);
        if (formUnitFee > 0) {
          allocatedFormRemaining += rem;
          allocatedRemainingPayout += rem * formUnitFee;
        }
      }
      const unallocatedRemaining = Math.max(
        0,
        remainingQuota - allocatedFormRemaining,
      );
      const explicitRemainingFee = Math.max(
        0,
        Number(
          feesByGroup.__userName__?.__remaining_quota__ ??
            feesByGroup.__teamName__?.__remaining_quota__ ??
            0,
        ) || 0,
      );
      totalPayout +=
        allocatedRemainingPayout + unallocatedRemaining * explicitRemainingFee;
    }
  }

  return { totalMatches, totalPayout };
}

function sanitizeNumberMap(
  input: unknown,
  maxItems = 500,
  dropZero = false,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!input || typeof input !== 'object') return out;
  for (const [k, v] of Object.entries(input as Record<string, unknown>).slice(
    0,
    maxItems,
  )) {
    const cleanKey = k.trim();
    if (!cleanKey) continue;
    const val = Math.min(1_000_000_000, Math.max(0, Number(v) || 0));
    if (dropZero && val <= 0) continue;
    out[cleanKey] = val;
  }
  return out;
}

function sanitizeFeeConfig(config: RecapFeeConfig): RecapFeeConfig {
  const baseFee = Math.min(
    1_000_000_000,
    Math.max(0, Number(config.baseFee) || 0),
  );
  const rowFees = sanitizeNumberMap(config.rowFees, 500, false);

  const groupBy =
    typeof config.groupBy === 'string' && config.groupBy.trim()
      ? config.groupBy.trim().slice(0, 120)
      : undefined;

  let rowCounts: Record<string, number> | undefined;
  if (config.rowCounts && typeof config.rowCounts === 'object') {
    const cleanCounts: Record<string, number> = {};
    for (const [k, v] of Object.entries(config.rowCounts).slice(0, 500)) {
      const cleanKey = k.trim();
      if (!cleanKey) continue;
      const count = Math.min(1_000_000, Math.max(0, Math.floor(Number(v) || 0)));
      if (count > 0) cleanCounts[cleanKey] = count;
    }
    if (Object.keys(cleanCounts).length > 0) {
      rowCounts = cleanCounts;
    }
  }

  let rowUserIds: Record<string, string> | undefined;
  if (config.rowUserIds && typeof config.rowUserIds === 'object') {
    const cleanUserIds: Record<string, string> = {};
    for (const [k, v] of Object.entries(config.rowUserIds).slice(0, 500)) {
      const cleanKey = k.trim();
      const cleanUid = typeof v === 'string' ? v.trim().slice(0, 128) : '';
      if (cleanKey && cleanUid) {
        cleanUserIds[cleanKey] = cleanUid;
      }
    }
    if (Object.keys(cleanUserIds).length > 0) {
      rowUserIds = cleanUserIds;
    }
  }

  let feesByGroup: Record<string, Record<string, number>> | undefined;
  if (config.feesByGroup && typeof config.feesByGroup === 'object') {
    const cleanByGroup: Record<string, Record<string, number>> = {};
    for (const [gKey, mapVal] of Object.entries(config.feesByGroup).slice(0, 30)) {
      const cleanGroup = gKey.trim().slice(0, 120);
      if (!cleanGroup) continue;
      const cleanMap = sanitizeNumberMap(mapVal, 500, true);
      if (Object.keys(cleanMap).length > 0) {
        cleanByGroup[cleanGroup] = cleanMap;
      }
    }
    if (Object.keys(cleanByGroup).length > 0) {
      feesByGroup = cleanByGroup;
    }
  }

  let lockedRowsByGroup: Record<string, string[]> | undefined;
  if (config.lockedRowsByGroup && typeof config.lockedRowsByGroup === 'object') {
    const cleanLocked: Record<string, string[]> = {};
    for (const [gKey, arr] of Object.entries(config.lockedRowsByGroup).slice(0, 30)) {
      const cleanGroup = gKey.trim().slice(0, 120);
      if (!cleanGroup || !Array.isArray(arr)) continue;
      const cleanKeys = Array.from(
        new Set(
          arr
            .map((item) => (typeof item === 'string' ? item.trim() : ''))
            .filter(Boolean),
        ),
      ).slice(0, 500);
      if (cleanKeys.length > 0) {
        cleanLocked[cleanGroup] = cleanKeys;
      }
    }
    if (Object.keys(cleanLocked).length > 0) {
      lockedRowsByGroup = cleanLocked;
    }
  }

  let rowCountsByGroup: Record<string, Record<string, number>> | undefined;
  if (config.rowCountsByGroup && typeof config.rowCountsByGroup === 'object') {
    const cleanCountsByGroup: Record<string, Record<string, number>> = {};
    for (const [gKey, mapVal] of Object.entries(config.rowCountsByGroup).slice(0, 30)) {
      const cleanGroup = gKey.trim().slice(0, 120);
      if (!cleanGroup || !mapVal || typeof mapVal !== 'object') continue;
      const cleanMap: Record<string, number> = {};
      for (const [k, v] of Object.entries(mapVal).slice(0, 500)) {
        const cleanKey = k.trim();
        if (!cleanKey) continue;
        const count = Math.min(1_000_000, Math.max(0, Math.floor(Number(v) || 0)));
        if (count > 0) cleanMap[cleanKey] = count;
      }
      if (Object.keys(cleanMap).length > 0) {
        cleanCountsByGroup[cleanGroup] = cleanMap;
      }
    }
    if (Object.keys(cleanCountsByGroup).length > 0) {
      rowCountsByGroup = cleanCountsByGroup;
    }
  }

  let rowUserIdsByGroup: Record<string, Record<string, string>> | undefined;
  if (config.rowUserIdsByGroup && typeof config.rowUserIdsByGroup === 'object') {
    const cleanIdsByGroup: Record<string, Record<string, string>> = {};
    for (const [gKey, mapVal] of Object.entries(config.rowUserIdsByGroup).slice(0, 30)) {
      const cleanGroup = gKey.trim().slice(0, 120);
      if (!cleanGroup || !mapVal || typeof mapVal !== 'object') continue;
      const cleanMap: Record<string, string> = {};
      for (const [k, v] of Object.entries(mapVal).slice(0, 500)) {
        const cleanKey = k.trim();
        const cleanUid = typeof v === 'string' ? v.trim().slice(0, 128) : '';
        if (cleanKey && cleanUid) cleanMap[cleanKey] = cleanUid;
      }
      if (Object.keys(cleanMap).length > 0) {
        cleanIdsByGroup[cleanGroup] = cleanMap;
      }
    }
    if (Object.keys(cleanIdsByGroup).length > 0) {
      rowUserIdsByGroup = cleanIdsByGroup;
    }
  }

  return {
    ...(baseFee > 0 ? { baseFee } : {}),
    ...(config.baseFeeLocked ? { baseFeeLocked: true } : {}),
    defaultFee: 0,
    rowFees,
    ...(groupBy ? { groupBy } : {}),
    ...(rowCounts ? { rowCounts } : {}),
    ...(rowUserIds ? { rowUserIds } : {}),
    ...(feesByGroup ? { feesByGroup } : {}),
    ...(lockedRowsByGroup ? { lockedRowsByGroup } : {}),
    ...(rowCountsByGroup ? { rowCountsByGroup } : {}),
    ...(rowUserIdsByGroup ? { rowUserIdsByGroup } : {}),
    ...(config.partnerSubmitted ? { partnerSubmitted: true } : {}),
  };
}

function resolvePartnerShareEffectiveFees(feeCfg: RecapFeeConfig): {
  fees: Record<string, number>;
  counts: Record<string, number>;
} {
  if (feeCfg.feesByGroup && typeof feeCfg.feesByGroup === 'object') {
    const priorityGroups = ['__userName__', '__teamName__', '__formTitle__'];
    const orderedKeys = [
      ...priorityGroups.filter((k) => feeCfg.feesByGroup?.[k]),
      ...Object.keys(feeCfg.feesByGroup).filter(
        (k) => !priorityGroups.includes(k),
      ),
    ];
    for (const gKey of orderedKeys) {
      const gFees = feeCfg.feesByGroup[gKey] ?? {};
      if (Object.values(gFees).some((v) => v > 0)) {
        const gCounts =
          feeCfg.rowCountsByGroup?.[gKey] ??
          (feeCfg.groupBy === gKey ? feeCfg.rowCounts : undefined) ??
          {};
        return { fees: gFees, counts: gCounts };
      }
    }
  }
  return {
    fees: feeCfg.rowFees ?? {},
    counts: feeCfg.rowCounts ?? {},
  };
}

export function calculateUserTotalEarnings(
  recaps: RecapRecord[],
  incomingShares: RecapShareRecord[],
): number {
  let total = 0;

  // 1. Pendapatan sebagai Owner (Margin = Tagihan Klien - Total Fee Partner/Anggota)
  for (const rec of recaps) {
    const feeCfg = rec.feeConfig;
    if (!feeCfg) continue;
    const baseFee = Math.max(0, Number(feeCfg.baseFee) || 0);
    if (baseFee <= 0) continue;

    const { totalMatches, totalPayout } = resolveOwnerTotalPayout(rec);
    const grossClientBilling = totalMatches * baseFee;
    total += grossClientBilling - totalPayout;
  }

  // 2. Pendapatan sebagai Partner (dari Rekap yang Dibagikan & Diterima)
  for (const sh of incomingShares) {
    if (sh.status !== 'accepted') continue;
    const feeCfg = sh.feeConfig;
    if (!feeCfg) continue;

    const baseFee = Math.max(0, Number(feeCfg.baseFee) || 0);
    const { fees: rowFees, counts: rowCounts } =
      resolvePartnerShareEffectiveFees(feeCfg);
    const totalTasks = Math.max(0, Number(sh.totalSubmissions) || 0);
    const hasMemberFees = Object.values(rowFees).some((val) => val > 0);
    const isSubmittedOrLegacy = Boolean(feeCfg.partnerSubmitted) || hasMemberFees;
    if (!isSubmittedOrLegacy) continue;

    if (baseFee > 0) {
      const grossFromOwner = totalTasks * baseFee;
      let memberPayout = 0;
      if (hasMemberFees) {
        for (const [key, unitMemberFee] of Object.entries(rowFees)) {
          if (unitMemberFee <= 0) continue;
          const count = rowCounts[key] ?? 0;
          memberPayout += count * unitMemberFee;
        }
      }
      total += grossFromOwner - memberPayout;
    } else {
      const statuses = sh.paymentStatuses ?? {};
      for (const [rowKey, entry] of Object.entries(statuses)) {
        if (entry.status === 'paid') {
          const count = rowCounts[rowKey] ?? 1;
          const unitFee = rowFees[rowKey] ?? 0;
          total += count * unitFee;
        }
      }
    }
  }

  return total;
}

const VALID_PAYMENT_STATUSES: ReadonlySet<RecapPaymentStatus> = new Set([
  'unpaid',
  'paid',
  'hold',
  'issue',
  'cancelled',
]);

function sanitizePaymentStatuses(
  statuses: Record<string, RecapPaymentStatusEntry>,
): Record<string, RecapPaymentStatusEntry> {
  const clean: Record<string, RecapPaymentStatusEntry> = {};
  const entries = Object.entries(statuses ?? {}).slice(0, 500);
  for (const [key, entry] of entries) {
    const cleanKey = key.trim();
    if (!cleanKey || !entry || !VALID_PAYMENT_STATUSES.has(entry.status)) continue;
    const note = (entry.note ?? '').trim().slice(0, 120);
    if (entry.status === 'unpaid' && !note) continue;
    clean[cleanKey] = {
      status: entry.status,
      ...(note ? { note } : {}),
      ...(typeof entry.updatedAtMs === 'number'
        ? { updatedAtMs: entry.updatedAtMs }
        : {}),
    };
  }
  return clean;
}

export async function updateRecapFeeConfig(
  recapId: string,
  feeConfig: RecapFeeConfig,
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/recaps/${encodeURIComponent(recapId)}/fee-config`,
    {
      method: 'PUT',
      body: { feeConfig: sanitizeFeeConfig(feeConfig) },
    },
  );
  notifyTopic('recaps:mine', 'recap-shares:owned', 'recap-shares:incoming', 'earnings:mine');
}

export async function updateRecapPaymentStatuses(
  recapId: string,
  paymentStatuses: Record<string, RecapPaymentStatusEntry>,
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/recaps/${encodeURIComponent(recapId)}/payment-statuses`,
    {
      method: 'PUT',
      body: { paymentStatuses: sanitizePaymentStatuses(paymentStatuses) },
    },
  );
  notifyTopic('recaps:mine');
}

export async function updateRecapCompletion(
  recapId: string,
  isCompleted: boolean,
): Promise<RecapRecord> {
  const res = await apiFetch<{ ok: true; recap: RecapRecord }>(
    `/api/recaps/${encodeURIComponent(recapId)}/completion`,
    {
      method: 'PATCH',
      body: { isCompleted: Boolean(isCompleted) },
    },
  );
  notifyTopic('recaps:mine');
  return hydrateTimestamps(res.recap);
}

export async function updateRecapInFinance(
  recapId: string,
  inFinance: boolean,
): Promise<RecapRecord> {
  const res = await apiFetch<{ ok: true; recap: RecapRecord }>(
    `/api/recaps/${encodeURIComponent(recapId)}/finance`,
    {
      method: 'PATCH',
      body: { inFinance: Boolean(inFinance) },
    },
  );
  notifyTopic('recaps:mine');
  return hydrateTimestamps(res.recap);
}

export async function updateRecapTitle(
  recapId: string,
  ownerId: string,
  title: string,
): Promise<void> {
  const cleanTitle = title.trim().slice(0, 150);
  if (!cleanTitle) {
    throw new Error('Judul rekap wajib diisi.');
  }

  await apiFetch<{ ok: true }>(
    `/api/recaps/${encodeURIComponent(recapId)}/title`,
    {
      method: 'PATCH',
      body: { title: cleanTitle },
    },
  );

  notifyTopic(
    'recaps:mine',
    `recaps:mine:${ownerId}`,
    'recap-shares:owned',
    `recap-shares:owned:${ownerId}`,
  );
}

export async function updateRecapShareFeeConfig(
  shareId: string,
  feeConfig: RecapFeeConfig,
): Promise<void> {
  const { baseFee: _ignoredBase, baseFeeLocked: _ignoredLock, ...partnerOnly } =
    sanitizeFeeConfig({ ...feeConfig, partnerSubmitted: true });
  await apiFetch<{ ok: true }>(
    `/api/recap-shares/${encodeURIComponent(shareId)}/fee-config`,
    {
      method: 'PUT',
      body: { feeConfig: partnerOnly },
    },
  );
  notifyTopic('recap-shares:incoming', 'recap-shares:owned', 'earnings:mine');
}

export async function updateRecapSharePaymentStatuses(
  shareId: string,
  paymentStatuses: Record<string, RecapPaymentStatusEntry>,
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/recap-shares/${encodeURIComponent(shareId)}/payment-statuses`,
    {
      method: 'PUT',
      body: { paymentStatuses: sanitizePaymentStatuses(paymentStatuses) },
    },
  );
  notifyTopic('recap-shares:incoming', 'recap-shares:owned', 'earnings:mine');
}

export async function updateRecapShareCompletion(
  shareId: string,
  isCompleted: boolean,
): Promise<RecapShareRecord> {
  const res = await apiFetch<{ ok: true; share: RecapShareRecord }>(
    `/api/recap-shares/${encodeURIComponent(shareId)}/completion`,
    {
      method: 'PATCH',
      body: { isCompleted: Boolean(isCompleted) },
    },
  );
  notifyTopic('recap-shares:incoming');
  return hydrateTimestamps(res.share);
}

export async function updateRecapShareInFinance(
  shareId: string,
  inFinance: boolean,
): Promise<RecapShareRecord> {
  const res = await apiFetch<{ ok: true; share: RecapShareRecord }>(
    `/api/recap-shares/${encodeURIComponent(shareId)}/finance`,
    {
      method: 'PATCH',
      body: { inFinance: Boolean(inFinance) },
    },
  );
  notifyTopic('recap-shares:incoming');
  return hydrateTimestamps(res.share);
}

export async function pullRecapsIntoFinance(input: {
  recapIds: string[];
  shareIds: string[];
}): Promise<{ updatedRecapsCount: number; updatedSharesCount: number }> {
  const res = await apiFetch<{
    ok: true;
    updatedRecapsCount: number;
    updatedSharesCount: number;
  }>('/api/finance/pull-recaps', {
    method: 'POST',
    body: {
      recapIds: input.recapIds,
      shareIds: input.shareIds,
    },
  });
  notifyTopic('recaps:mine', 'recap-shares:incoming');
  return {
    updatedRecapsCount: res.updatedRecapsCount ?? 0,
    updatedSharesCount: res.updatedSharesCount ?? 0,
  };
}

export function subscribeUserEarningsSummary(
  userId: string,
  onData: (summary: EarningsSummaryResponse) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return createPollingSubscription(
    ['earnings:mine', `earnings:mine:${userId}`],
    async () => {
      const res = await apiFetch<EarningsSummaryResponse>('/api/earnings/summary');
      return {
        totalEarnings: Number(res.totalEarnings) || 0,
        items: hydrateTimestamps(Array.isArray(res.items) ? res.items : []),
      };
    },
    onData,
    onError,
    6000,
  );
}

export function subscribeOwnedRecapShares(
  ownerId: string,
  onData: (shares: RecapShareRecord[]) => void,
): Unsubscribe {
  return createPollingSubscription(
    ['recap-shares:owned', `recap-shares:owned:${ownerId}`],
    async () => {
      const res = await apiFetch<{ shares: RecapShareRecord[] }>(
        '/api/recap-shares/owned',
      );
      const items = hydrateTimestamps(res.shares ?? []);
      items.sort(
        (a, b) =>
          (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
      );
      return items;
    },
    onData,
    undefined,
    6000,
  );
}

export function subscribeIncomingRecapShares(
  partnerId: string,
  onData: (shares: RecapShareRecord[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return createPollingSubscription(
    ['recap-shares:incoming', `recap-shares:incoming:${partnerId}`],
    async () => {
      const res = await apiFetch<{ shares: RecapShareRecord[] }>(
        '/api/recap-shares/incoming',
      );
      const items = hydrateTimestamps(res.shares ?? []);
      items.sort(
        (a, b) =>
          (b.updatedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0) -
          (a.updatedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0),
      );
      return items;
    },
    onData,
    onError,
    6000,
  );
}

export function subscribePendingRecapShareCount(
  partnerId: string,
  onCount: (count: number) => void,
): Unsubscribe {
  return createPollingSubscription(
    ['recap-shares:incoming', `recap-shares:incoming:${partnerId}`],
    async () => {
      const res = await apiFetch<{ count: number }>(
        '/api/recap-shares/incoming/pending-count',
      );
      return res.count ?? 0;
    },
    onCount,
    undefined,
    10000,
  );
}

export async function shareRecapToPartners(input: {
  recap: RecapRecord;
  ownerName: string;
  partners: PartnerOption[];
  existingShares: RecapShareRecord[];
}): Promise<void> {
  const { recap, ownerName, partners } = input;
  if (partners.length === 0) {
    throw new Error('Pilih minimal satu partner untuk dibagikan.');
  }

  await apiFetch<{ ok: true }>('/api/recap-shares/send', {
    method: 'POST',
    body: {
      recapId: recap.id,
      ownerName: (ownerName.trim() || 'Kreator').slice(0, 80),
      partners,
    },
  });

  notifyTopic(
    'recap-shares:owned',
    `recap-shares:owned:${recap.ownerId}`,
    'recap-shares:incoming',
  );
}

export async function respondToRecapShare(
  shareId: string,
  partnerName: string,
  decision: 'accepted' | 'declined',
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/recap-shares/${encodeURIComponent(shareId)}/respond`,
    {
      method: 'POST',
      body: {
        partnerName: (partnerName.trim() || 'Partner').slice(0, 80),
        decision,
      },
    },
  );
  notifyTopic('recap-shares:incoming', 'recap-shares:owned', 'earnings:mine');
}

export async function revokeRecapShare(shareId: string): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/recap-shares/${encodeURIComponent(shareId)}`,
    { method: 'DELETE' },
  );
  notifyTopic('recap-shares:owned', 'recap-shares:incoming', 'earnings:mine');
}

export async function seedDummyRecapFinance(): Promise<void> {
  await apiFetch<{ ok: true }>('/api/dev/seed-recap-finance', {
    method: 'POST',
  });
  notifyTopic(
    'forms:mine',
    'recaps:mine',
    'recap-shares:owned',
    'recap-shares:incoming',
    'earnings:mine',
    'team-connections:owned',
    'team-connections:joined',
    'dashboard:performance',
  );
}
