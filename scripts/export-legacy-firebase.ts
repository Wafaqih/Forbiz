import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

interface Args {
  project: string;
  database: string;
  out: string;
}

function parseArgs(argv: string[]): Args {
  let project = 'strange-ranger-v5xj8';
  let database = 'ai-studio-deacad8c-5065-4fe0-9b51-d814c4cce04b';
  let out = '/tmp/strange_ranger_firestore_dump.json';

  for (const arg of argv) {
    if (arg.startsWith('--project=')) {
      project = arg.slice('--project='.length).trim() || project;
    } else if (arg.startsWith('--database=')) {
      database = arg.slice('--database='.length).trim() || database;
    } else if (arg.startsWith('--out=')) {
      out = arg.slice('--out='.length).trim() || out;
    }
  }

  return { project, database, out };
}

function getFirebaseConfigPath(): string {
  return path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json');
}

async function readFirebaseAccessToken(): Promise<string> {
  const cfgPath = getFirebaseConfigPath();
  const raw = await fs.readFile(cfgPath, 'utf8');
  const parsed = JSON.parse(raw) as {
    tokens?: { access_token?: string; expires_at?: number };
  };
  const token = parsed.tokens?.access_token;
  const expiresAt = parsed.tokens?.expires_at ?? 0;
  if (!token || (expiresAt > 0 && Date.now() > expiresAt - 60_000)) {
    return refreshFirebaseAccessToken();
  }
  return token;
}

async function refreshFirebaseAccessToken(): Promise<string> {
  console.log('Refreshing Firebase CLI OAuth token...');
  execFileSync('firebase', ['projects:list'], { stdio: 'ignore' });
  const cfgPath = getFirebaseConfigPath();
  const raw = await fs.readFile(cfgPath, 'utf8');
  const parsed = JSON.parse(raw) as { tokens?: { access_token?: string } };
  const token = parsed.tokens?.access_token;
  if (!token) {
    throw new Error(
      'Token Firebase CLI tidak ditemukan. Jalankan `firebase login --no-localhost` terlebih dahulu.',
    );
  }
  return token;
}

interface FirestoreValue {
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
  stringValue?: string;
  bytesValue?: string;
  referenceValue?: string;
  geoPointValue?: { latitude?: number; longitude?: number };
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

function decodeFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) {
    const n = Number(val.integerValue);
    return Number.isSafeInteger(n) ? n : val.integerValue;
  }
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue ?? null;
  if ('stringValue' in val) return val.stringValue ?? '';
  if ('bytesValue' in val) return val.bytesValue ?? '';
  if ('referenceValue' in val) return val.referenceValue ?? '';
  if ('geoPointValue' in val) return val.geoPointValue ?? null;
  if ('arrayValue' in val) {
    const arr = val.arrayValue?.values ?? [];
    return arr.map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    return decodeFirestoreFields(val.mapValue?.fields);
  }
  return null;
}

function decodeFirestoreFields(
  fields: Record<string, FirestoreValue> | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

interface FirestoreDocResponse {
  name: string;
  fields?: Record<string, FirestoreValue>;
  createTime?: string;
  updateTime?: string;
}

interface ListDocumentsResponse {
  documents?: FirestoreDocResponse[];
  nextPageToken?: string;
  error?: { code?: number; message?: string; status?: string };
}

function extractDocId(fullName: string): string {
  const parts = fullName.split('/');
  return parts[parts.length - 1] ?? '';
}

async function fetchJsonWithRetry(
  url: string,
  state: { token: string },
): Promise<ListDocumentsResponse> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${state.token}`,
      },
    });

    if (res.status === 401 && attempt < 3) {
      state.token = await refreshFirebaseAccessToken();
      continue;
    }

    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      const waitMs = 1000 * Math.pow(2, attempt);
      console.warn(`HTTP ${res.status} on ${url}, retrying in ${waitMs}ms...`);
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }

    const body = (await res.json()) as ListDocumentsResponse;
    if (!res.ok) {
      throw new Error(
        `Firestore REST error (${res.status}) on ${url}: ${body.error?.message || res.statusText}`,
      );
    }
    return body;
  }

  throw new Error(`Max retries exceeded for ${url}`);
}

async function listAllDocuments(
  baseDocsUrl: string,
  collectionPath: string,
  state: { token: string },
): Promise<Array<Record<string, unknown>>> {
  const items: Array<Record<string, unknown>> = [];
  let pageToken = '';

  while (true) {
    const params = new URLSearchParams({
      pageSize: '200',
    });
    if (pageToken) {
      params.set('pageToken', pageToken);
    }
    const url = `${baseDocsUrl}/${collectionPath}?${params.toString()}`;
    const data = await fetchJsonWithRetry(url, state);
    const docs = data.documents ?? [];
    for (const d of docs) {
      const id = extractDocId(d.name);
      const decoded = decodeFirestoreFields(d.fields);
      items.push({
        id,
        ...decoded,
        _createTime: d.createTime ?? null,
        _updateTime: d.updateTime ?? null,
      });
    }
    if (!data.nextPageToken) {
      break;
    }
    pageToken = data.nextPageToken;
  }

  return items;
}

async function mapWithConcurrency<T, R>(
  list: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(list.length);
  let cursor = 0;

  async function runWorker() {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= list.length) break;
      results[idx] = await worker(list[idx], idx);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, Math.max(1, list.length)) },
    () => runWorker(),
  );
  await Promise.all(workers);
  return results;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  console.log(`Exporting Firestore from project=${args.project}, database=${args.database}...`);

  const token = await readFirebaseAccessToken();
  const state = { token };
  const baseDocsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(args.project)}/databases/${encodeURIComponent(args.database)}/documents`;

  const topCollections = [
    'users',
    'paymentInfos',
    'teamInvites',
    'teamConnections',
    'takeItemLists',
    'batchGroups',
    'forms',
    'formPrivateConfigs',
    'submissions',
    'liveSheetShares',
    'liveSheetSecrets',
    'recaps',
    'recapShares',
  ] as const;

  const collections: Record<string, Array<Record<string, unknown>>> = {};

  for (const col of topCollections) {
    const docs = await listAllDocuments(baseDocsUrl, col, state);
    collections[col] = docs;
    console.log(`  [top] ${col}: ${docs.length} dokumen`);
  }

  // Export subcollections for users
  const userIds = Array.from(
    new Set(
      (collections.users ?? [])
        .map((u) => String(u.id ?? ''))
        .filter(Boolean),
    ),
  );
  const paymentMethodsByUid: Record<string, Array<Record<string, unknown>>> = {};
  const socialAccountsByUid: Record<string, Array<Record<string, unknown>>> = {};

  await mapWithConcurrency(userIds, 5, async (uid) => {
    const [pms, sas] = await Promise.all([
      listAllDocuments(baseDocsUrl, `users/${encodeURIComponent(uid)}/paymentMethods`, state),
      listAllDocuments(baseDocsUrl, `users/${encodeURIComponent(uid)}/socialAccounts`, state),
    ]);
    if (pms.length > 0) paymentMethodsByUid[uid] = pms;
    if (sas.length > 0) socialAccountsByUid[uid] = sas;
  });

  console.log(
    `  [sub] users/*/paymentMethods: ${Object.values(paymentMethodsByUid).reduce((s, a) => s + a.length, 0)} dokumen`,
  );
  console.log(
    `  [sub] users/*/socialAccounts: ${Object.values(socialAccountsByUid).reduce((s, a) => s + a.length, 0)} dokumen`,
  );

  // Export subcollections for forms (including any formIds referenced only in submissions)
  const formIdSet = new Set<string>();
  for (const f of collections.forms ?? []) {
    if (f.id) formIdSet.add(String(f.id));
  }
  for (const sub of collections.submissions ?? []) {
    if (typeof sub.formId === 'string' && sub.formId.trim()) {
      formIdSet.add(sub.formId.trim());
    }
  }
  const formIds = Array.from(formIdSet);
  const questionsByFormId: Record<string, Array<Record<string, unknown>>> = {};

  await mapWithConcurrency(formIds, 5, async (formId) => {
    const qs = await listAllDocuments(
      baseDocsUrl,
      `forms/${encodeURIComponent(formId)}/questions`,
      state,
    );
    if (qs.length > 0) questionsByFormId[formId] = qs;
  });

  console.log(
    `  [sub] forms/*/questions: ${Object.values(questionsByFormId).reduce((s, a) => s + a.length, 0)} dokumen`,
  );

  // Export subcollections for takeItemLists (including any listIds referenced in forms/submissions)
  const listIdSet = new Set<string>();
  for (const list of collections.takeItemLists ?? []) {
    if (list.id) listIdSet.add(String(list.id));
  }
  for (const f of collections.forms ?? []) {
    if (typeof f.takeItemListId === 'string' && f.takeItemListId.trim()) {
      listIdSet.add(f.takeItemListId.trim());
    }
  }
  for (const sub of collections.submissions ?? []) {
    if (typeof sub.takeItemListId === 'string' && sub.takeItemListId.trim()) {
      listIdSet.add(sub.takeItemListId.trim());
    }
  }
  const listIds = Array.from(listIdSet);
  const takeItemsByListId: Record<string, Array<Record<string, unknown>>> = {};

  await mapWithConcurrency(listIds, 5, async (listId) => {
    const items = await listAllDocuments(
      baseDocsUrl,
      `takeItemLists/${encodeURIComponent(listId)}/items`,
      state,
    );
    if (items.length > 0) takeItemsByListId[listId] = items;
  });

  console.log(
    `  [sub] takeItemLists/*/items: ${Object.values(takeItemsByListId).reduce((s, a) => s + a.length, 0)} dokumen`,
  );

  const dump = {
    exportedAt: new Date().toISOString(),
    projectId: args.project,
    databaseId: args.database,
    collections,
    subcollections: {
      paymentMethodsByUid,
      socialAccountsByUid,
      questionsByFormId,
      takeItemsByListId,
    },
  };

  await fs.mkdir(path.dirname(path.resolve(args.out)), { recursive: true });
  await fs.writeFile(args.out, JSON.stringify(dump, null, 2), 'utf8');
  console.log(`\nSelesai! Dump Firestore tersimpan di: ${args.out}`);
}

main().catch((err) => {
  console.error('Export gagal:', err);
  process.exit(1);
});
