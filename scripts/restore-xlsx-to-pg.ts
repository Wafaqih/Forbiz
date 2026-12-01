import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { eq, or } from 'drizzle-orm';
import * as XLSX from 'xlsx';
import { createPool, db } from '../src/db/index.ts';
import {
  batchGroups,
  formQuestions,
  forms,
  submissions,
  teamConnections,
  users,
} from '../src/db/schema.ts';
import type {
  ApprovalStatus,
  ApprovementRole,
  BatchGroupItem,
  QuestionAnswerValue,
  QuestionSnapshot,
  QuestionType,
  UploadedFileAnswer,
} from '../src/types/form.ts';
import {
  buildSocialAccountUrl,
  SOCIAL_PLATFORMS,
  type SocialMediaAnswer,
  type SocialPlatform,
} from '../src/types/socialMedia.ts';

interface CliArgs {
  file: string;
  ownerEmail: string;
  title: string;
  apply: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  let file = '';
  let ownerEmail = 'forbuzzers@gmail.com';
  let title = 'Advo 16-25';
  let apply = false;

  for (const arg of argv) {
    if (arg.startsWith('--file=')) {
      file = arg.slice('--file='.length).trim();
    } else if (arg.startsWith('--owner=')) {
      ownerEmail = arg.slice('--owner='.length).trim().toLowerCase() || ownerEmail;
    } else if (arg.startsWith('--title=')) {
      title = arg.slice('--title='.length).trim() || title;
    } else if (arg === '--apply') {
      apply = true;
    } else if (arg === '--dry-run') {
      apply = false;
    }
  }

  return { file, ownerEmail, title, apply };
}

function shortHash(seed: string, length = 14): string {
  return crypto.createHash('sha1').update(seed, 'utf8').digest('hex').slice(0, length);
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  januari: 0,
  january: 0,
  feb: 1,
  februari: 1,
  february: 1,
  mar: 2,
  maret: 2,
  march: 2,
  apr: 3,
  april: 3,
  mei: 4,
  may: 4,
  jun: 5,
  juni: 5,
  june: 5,
  jul: 6,
  juli: 6,
  july: 6,
  agu: 7,
  agt: 7,
  agustus: 7,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  okt: 9,
  oktober: 9,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  des: 11,
  desember: 11,
  dec: 11,
  december: 11,
};

function parseIndonesianTimestamp(raw: string, fallback: Date): Date {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-') return fallback;

  // Match e.g. "28 Nov 2026, 14.30" or "28 Nov 2026 14:30:12" or "1 Des 2026, 09.05"
  const idMatch = trimmed.match(
    /^(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})(?:[,\s]+(\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?)?$/,
  );
  if (idMatch) {
    const day = Number(idMatch[1]);
    const monthKey = idMatch[2].toLowerCase();
    const month = MONTH_MAP[monthKey];
    const year = Number(idMatch[3]);
    const hour = idMatch[4] ? Number(idMatch[4]) : 0;
    const minute = idMatch[5] ? Number(idMatch[5]) : 0;
    const second = idMatch[6] ? Number(idMatch[6]) : 0;
    if (month !== undefined && year >= 2000 && day >= 1 && day <= 31) {
      // Treat Indonesian formatted timestamps as WIB (UTC+7)
      const utcMs = Date.UTC(year, month, day, hour - 7, minute, second);
      const dt = new Date(utcMs);
      if (!Number.isNaN(dt.getTime())) return dt;
    }
  }

  // Match DD/MM/YYYY [HH:mm]
  const slashMatch = trimmed.match(
    /^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})(?:[,\s]+(\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?)?$/,
  );
  if (slashMatch) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]) - 1;
    const year = Number(slashMatch[3]);
    const hour = slashMatch[4] ? Number(slashMatch[4]) : 0;
    const minute = slashMatch[5] ? Number(slashMatch[5]) : 0;
    const second = slashMatch[6] ? Number(slashMatch[6]) : 0;
    const utcMs = Date.UTC(year, month, day, hour - 7, minute, second);
    const dt = new Date(utcMs);
    if (!Number.isNaN(dt.getTime())) return dt;
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  return fallback;
}

function parseApprovalCell(raw: string): {
  status: ApprovalStatus;
  role: ApprovementRole | null;
  byName: string | null;
} {
  const text = raw.trim();
  if (!text) return { status: 'pending', role: null, byName: null };

  const lower = text.toLowerCase();
  let status: ApprovalStatus = 'pending';
  if (lower.startsWith('disetujui') || lower === 'approved') {
    status = 'approved';
  } else if (lower.startsWith('perlu revisi') || lower === 'revision') {
    status = 'revision';
  } else if (lower.startsWith('ditolak') || lower === 'rejected') {
    status = 'rejected';
  }

  let role: ApprovementRole | null = null;
  let byName: string | null = null;
  const actorMatch = text.match(/oleh\s+(Owner|Partner|Klien|Client)(?:\s*\((.+)\))?/i);
  if (actorMatch) {
    const r = actorMatch[1].toLowerCase();
    role = r === 'partner' ? 'partner' : r === 'klien' || r === 'client' ? 'client' : 'owner';
    byName = actorMatch[2] ? actorMatch[2].trim().slice(0, 80) : null;
  }

  return { status, role, byName };
}

const PLATFORM_LOOKUP = new Map<string, SocialPlatform>(
  SOCIAL_PLATFORMS.map((p) => [p.toLowerCase(), p]),
);

function tryParseSocialMediaCell(raw: string): SocialMediaAnswer | null {
  const text = raw.trim();
  if (!text) return null;
  // Format from formatSocialMediaAnswerAsText: "Instagram: @foo, Tiktok: @bar"
  const parts = text.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;

  const result: SocialMediaAnswer = {};
  for (const part of parts) {
    const match = part.match(/^([a-zA-Z]+)\s*:\s*@?([^\s,]+)$/);
    if (!match) return null;
    const platform = PLATFORM_LOOKUP.get(match[1].toLowerCase());
    if (!platform) return null;
    const username = match[2].trim().replace(/^@+/, '');
    if (!username) return null;
    result[platform] = {
      platform,
      username,
      accountUrl: buildSocialAccountUrl(platform, username),
    };
  }
  return Object.keys(result).length > 0 ? result : null;
}

function guessMimeAndNameFromUrl(url: string): { fileName: string; contentType: string } {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const rawLast = segments[segments.length - 1] || 'lampiran';
    const fileName = decodeURIComponent(rawLast).slice(0, 120) || 'lampiran';
    const lower = fileName.toLowerCase();
    let contentType = 'application/octet-stream';
    if (/\.(png)$/.test(lower)) contentType = 'image/png';
    else if (/\.(jpe?g)$/.test(lower)) contentType = 'image/jpeg';
    else if (/\.(webp)$/.test(lower)) contentType = 'image/webp';
    else if (/\.(gif)$/.test(lower)) contentType = 'image/gif';
    else if (/\.(pdf)$/.test(lower)) contentType = 'application/pdf';
    else if (/\.(mp4)$/.test(lower)) contentType = 'video/mp4';
    else if (/\.(xlsx)$/.test(lower)) {
      contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    } else if (/\.(csv)$/.test(lower)) contentType = 'text/csv';
    return { fileName, contentType };
  } catch {
    return { fileName: 'lampiran', contentType: 'application/octet-stream' };
  }
}

function tryParseUploadedFileCell(raw: string): UploadedFileAnswer | null {
  const text = raw.trim();
  if (!/^https?:\/\//i.test(text)) return null;
  if (
    text.includes('res.cloudinary.com/') ||
    /\.(png|jpe?g|webp|gif|pdf|docx?|xlsx?|csv|mp4|mov)(\?.*)?$/i.test(text)
  ) {
    const { fileName, contentType } = guessMimeAndNameFromUrl(text);
    return {
      fileName,
      fileSize: 0,
      contentType,
      storagePath: '',
      downloadURL: text,
      storageProvider: 'cloudinary',
    };
  }
  return null;
}

function extractBatchNumberFromSheetName(name: string, fallback: number): number {
  const match = name.match(/(\d+)/);
  if (match) {
    const n = Number(match[1]);
    if (Number.isInteger(n) && n >= 1 && n <= 10000) return n;
  }
  return fallback;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.file) {
    console.error(
      'Penggunaan: npx tsx scripts/restore-xlsx-to-pg.ts --file=/path/ke/file.xlsx [--owner=forbuzzers@gmail.com] [--title="Advo 16-25"] [--dry-run | --apply]',
    );
    process.exit(1);
  }

  console.log(
    args.apply
      ? '=== MODE: APPLY (menulis ke PostgreSQL) ==='
      : '=== MODE: DRY-RUN (simulasi tanpa commit ke PostgreSQL) ===',
  );

  const fileBuffer = await fs.readFile(path.resolve(args.file));
  const workbook = XLSX.read(fileBuffer, { type: 'buffer' });
  if (workbook.SheetNames.length === 0) {
    throw new Error('File Excel tidak memiliki sheet sama sekali.');
  }

  console.log(
    `File: ${args.file} (${workbook.SheetNames.length} sheet: ${workbook.SheetNames.join(', ')})`,
  );

  const stats = {
    ownerUid: '',
    groupId: '',
    sheetsProcessed: 0,
    formsInserted: 0,
    questionsInserted: 0,
    submissionsInserted: 0,
    matchedUsers: 0,
    unmatchedUsers: 0,
  };

  class DryRunRollback extends Error {}

  try {
    await db.transaction(async (tx) => {
      const ownerRows = await tx
        .select()
        .from(users)
        .where(
          or(
            eq(users.email, args.ownerEmail),
            eq(users.googleEmail, args.ownerEmail),
          ),
        )
        .limit(1);

      const owner = ownerRows[0];
      if (!owner) {
        throw new Error(
          `Akun owner dengan email "${args.ownerEmail}" belum ada di tabel users PostgreSQL.`,
        );
      }
      stats.ownerUid = owner.uid;

      const allUsers = await tx
        .select({
          uid: users.uid,
          name: users.name,
          username: users.username,
          email: users.email,
        })
        .from(users);

      const userByNameLower = new Map<string, string>();
      const userByUsernameLower = new Map<string, string>();
      for (const u of allUsers) {
        const nm = u.name.trim().toLowerCase();
        if (nm && !userByNameLower.has(nm)) userByNameLower.set(nm, u.uid);
        if (u.username) {
          const un = u.username.trim().toLowerCase();
          if (un && !userByUsernameLower.has(un)) userByUsernameLower.set(un, u.uid);
        }
      }

      const ownerConns = await tx
        .select()
        .from(teamConnections)
        .where(eq(teamConnections.inviterId, owner.uid));
      const teamByNameLower = new Map<
        string,
        { connectionId: string; memberId: string; teamName: string }
      >();
      const activePartnersByConnId = new Map<
        string,
        { connectionId: string; memberId: string; teamName: string }
      >();
      for (const c of ownerConns) {
        const mn = c.memberName.trim().toLowerCase();
        if (mn && !userByNameLower.has(mn)) {
          userByNameLower.set(mn, c.memberId);
        }

        if (c.status === 'active' && c.relationType === 'partner') {
          const displayTeamName = (c.memberName || c.teamName).trim();
          const option = {
            connectionId: c.connectionId,
            memberId: c.memberId,
            teamName: displayTeamName,
          };
          activePartnersByConnId.set(c.connectionId, option);

          const tn = c.teamName.trim().toLowerCase();
          if (tn && !teamByNameLower.has(tn)) {
            teamByNameLower.set(tn, option);
          }
          if (mn && !teamByNameLower.has(mn)) {
            teamByNameLower.set(mn, option);
          }
        }
      }

      const groupId = `xlsx_grp_${shortHash(`${owner.uid}|${args.title}`)}`;
      stats.groupId = groupId;
      const now = new Date();
      const batchItems: BatchGroupItem[] = [];
      const usedBatchNumbers = new Set<number>();

      for (let sIdx = 0; sIdx < workbook.SheetNames.length; sIdx += 1) {
        const sheetName = workbook.SheetNames[sIdx];
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;

        const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          raw: false,
          defval: '',
        });
        const rows = rawRows
          .map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()) : []))
          .filter((r) => r.some((c) => c.length > 0));

        if (rows.length === 0) continue;
        stats.sheetsProcessed += 1;

        const headerRow = rows[0];
        const dataRows = rows.slice(1);

        const userColIdx = headerRow.findIndex((h) => /^nama pengguna$/i.test(h));
        const timeColIdx = headerRow.findIndex((h) => /^waktu pengiriman$/i.test(h));
        const approvalStatusIdx = headerRow.findIndex((h) =>
          /^status approvement$/i.test(h),
        );
        const approvalNoteIdx = headerRow.findIndex((h) =>
          /^catatan approvement$/i.test(h),
        );

        const reservedIndices = new Set(
          [userColIdx, timeColIdx, approvalStatusIdx, approvalNoteIdx].filter(
            (i) => i >= 0,
          ),
        );

        let batchNumber = extractBatchNumberFromSheetName(sheetName, sIdx + 1);
        while (usedBatchNumbers.has(batchNumber)) {
          batchNumber += 1;
        }
        usedBatchNumbers.add(batchNumber);

        const formId = `xlsx_frm_${shortHash(`${groupId}|${sheetName}`)}`;
        const formTitle =
          workbook.SheetNames.length > 1
            ? `${args.title} - ${sheetName}`.slice(0, 150)
            : args.title.slice(0, 150);
        const hasApprovement = approvalStatusIdx >= 0;

        // Build question definitions from non-reserved header columns
        interface ParsedCol {
          colIdx: number;
          qId: string;
          title: string;
          type: QuestionType;
          order: number;
          platforms: Set<SocialPlatform>;
          choiceOptions: Set<string>;
        }

        const parsedCols: ParsedCol[] = [];
        for (let c = 0; c < headerRow.length; c += 1) {
          if (reservedIndices.has(c)) continue;
          const rawHeader = (headerRow[c] ?? '').trim();
          if (!rawHeader) continue;
          const cleanTitle = rawHeader.replace(/\s*\(Versi Lama\)\s*$/i, '').trim() || rawHeader;
          const qId = `xlsx_q_${shortHash(`${formId}|${c}|${cleanTitle}`)}`;

          const colValues = dataRows
            .map((r) => (r[c] ?? '').trim())
            .filter(Boolean);

          let fileCount = 0;
          let socialCount = 0;
          let teamCount = 0;
          let longCount = 0;
          const platforms = new Set<SocialPlatform>();
          const distinctValues = new Set<string>();

          for (const val of colValues) {
            distinctValues.add(val);
            if (tryParseUploadedFileCell(val)) fileCount += 1;
            const sm = tryParseSocialMediaCell(val);
            if (sm) {
              socialCount += 1;
              for (const k of Object.keys(sm)) {
                platforms.add(k as SocialPlatform);
              }
            }
            if (teamByNameLower.has(val.toLowerCase())) {
              teamCount += 1;
            }
            if (val.length > 120 || val.includes('\n')) {
              longCount += 1;
            }
          }

          let type: QuestionType = 'short_text';
          if (colValues.length > 0 && fileCount >= Math.ceil(colValues.length * 0.5)) {
            type = 'upload_file';
          } else if (
            colValues.length > 0 &&
            socialCount >= Math.ceil(colValues.length * 0.5)
          ) {
            type = 'social_media';
          } else if (
            colValues.length > 0 &&
            /tim|team|pic/i.test(cleanTitle) &&
            teamCount >= Math.ceil(colValues.length * 0.5)
          ) {
            type = 'choice_team';
          } else if (longCount > 0) {
            type = 'long_text';
          } else if (
            colValues.length >= 3 &&
            distinctValues.size >= 2 &&
            distinctValues.size <= 15 &&
            distinctValues.size < colValues.length
          ) {
            type = 'choice';
          }

          parsedCols.push({
            colIdx: c,
            qId,
            title: cleanTitle.slice(0, 200),
            type,
            order: parsedCols.length,
            platforms,
            choiceOptions: distinctValues,
          });
        }

        const questionSnapshots: QuestionSnapshot[] = parsedCols.map((pc) => ({
          id: pc.qId,
          title: pc.title,
          type: pc.type,
          order: pc.order,
        }));

        // Parse submission rows
        const parsedSubmissions: Array<{
          id: string;
          userId: string;
          userName: string;
          submittedAt: Date;
          answers: Record<string, QuestionAnswerValue>;
          approvalStatus: ApprovalStatus;
          approvalNote: string;
          approvalByRole: ApprovementRole | null;
          approvalByName: string | null;
        }> = [];

        for (let rIdx = 0; rIdx < dataRows.length; rIdx += 1) {
          const row = dataRows[rIdx];
          const userName =
            userColIdx >= 0 && row[userColIdx]
              ? row[userColIdx].slice(0, 80)
              : 'Pengisi';
          const rawTime = timeColIdx >= 0 ? row[timeColIdx] ?? '' : '';
          const submittedAt = parseIndonesianTimestamp(rawTime, now);

          const lowerName = userName.trim().toLowerCase();
          const matchedUid =
            userByNameLower.get(lowerName) ??
            userByUsernameLower.get(lowerName.replace(/^@+/, ''));
          if (matchedUid) stats.matchedUsers += 1;
          else stats.unmatchedUsers += 1;

          const userId = matchedUid ?? `imported_${shortHash(lowerName || String(rIdx), 16)}`;

          const answers: Record<string, QuestionAnswerValue> = {};
          for (const pc of parsedCols) {
            const rawCell = (row[pc.colIdx] ?? '').trim();
            if (!rawCell) continue;

            if (pc.type === 'upload_file') {
              const parsedFile = tryParseUploadedFileCell(rawCell);
              answers[pc.qId] = parsedFile ?? rawCell;
            } else if (pc.type === 'social_media') {
              const parsedSm = tryParseSocialMediaCell(rawCell);
              answers[pc.qId] = parsedSm ?? rawCell;
            } else if (pc.type === 'choice_team') {
              const matchedTeam = teamByNameLower.get(rawCell.toLowerCase());
              answers[pc.qId] = matchedTeam ?? rawCell;
            } else {
              answers[pc.qId] = rawCell;
            }
          }

          const rawApproval =
            approvalStatusIdx >= 0 ? row[approvalStatusIdx] ?? '' : '';
          const parsedApproval = parseApprovalCell(rawApproval);
          const approvalNote =
            approvalNoteIdx >= 0 ? (row[approvalNoteIdx] ?? '').slice(0, 1000) : '';

          const subId = `xlsx_sub_${shortHash(`${formId}|${rIdx}|${userName}|${rawTime}`)}`;
          parsedSubmissions.push({
            id: subId,
            userId,
            userName,
            submittedAt,
            answers,
            approvalStatus: parsedApproval.status,
            approvalNote,
            approvalByRole: parsedApproval.role,
            approvalByName: parsedApproval.byName,
          });
        }

        const timestamps = parsedSubmissions.map((s) => s.submittedAt.getTime());
        const minDate =
          timestamps.length > 0 ? new Date(Math.min(...timestamps)) : now;
        const maxDate =
          timestamps.length > 0 ? new Date(Math.max(...timestamps)) : now;

        const insertedForm = await tx
          .insert(forms)
          .values({
            id: formId,
            title: formTitle,
            description: `Hasil pemulihan dari arsip Live Sheet (${args.title})`,
            ownerId: owner.uid,
            ownerName: owner.name,
            status: 'Closed',
            isArchived: false,
            currentVersion: 1,
            responseCount: parsedSubmissions.length,
            batchGroupId: groupId,
            batchNumber,
            fee: 0,
            approvementEnabled: hasApprovement,
            publishedAt: minDate,
            createdAt: minDate,
            updatedAt: maxDate,
          })
          .onConflictDoNothing({ target: forms.id })
          .returning({ id: forms.id });
        if (insertedForm.length > 0) stats.formsInserted += 1;

        for (const pc of parsedCols) {
          const insertedQ = await tx
            .insert(formQuestions)
            .values({
              id: pc.qId,
              formId,
              type: pc.type,
              title: pc.title,
              description: '',
              required: false,
              order: pc.order,
              choiceSettings:
                pc.type === 'choice'
                  ? {
                      allowMultiple: false,
                      options: Array.from(pc.choiceOptions).slice(0, 30),
                      allowOther: true,
                    }
                  : null,
              uploadSettings:
                pc.type === 'upload_file'
                  ? { acceptedTypes: ['any'], maxSizeMB: 10 }
                  : null,
              teamChoiceSettings:
                pc.type === 'choice_team'
                  ? {
                      teams: Array.from(activePartnersByConnId.values()),
                      allowOther: true,
                    }
                  : null,
              socialMediaSettings:
                pc.type === 'social_media'
                  ? {
                      platforms: Array.from(pc.platforms),
                      allowManual: true,
                    }
                  : null,
              createdAt: minDate,
              updatedAt: maxDate,
            })
            .onConflictDoNothing({ target: formQuestions.id })
            .returning({ id: formQuestions.id });
          if (insertedQ.length > 0) stats.questionsInserted += 1;
        }

        for (const s of parsedSubmissions) {
          const insertedSub = await tx
            .insert(submissions)
            .values({
              id: s.id,
              formId,
              formTitle,
              formOwnerId: owner.uid,
              formOwnerName: owner.name,
              formVersion: 1,
              userId: s.userId,
              userName: s.userName,
              answers: s.answers,
              questionSnapshots,
              takeItemListId: null,
              takeItems: [],
              approvalStatus: s.approvalStatus,
              approvalNote: s.approvalNote,
              approvalByRole: s.approvalByRole,
              approvalByUid: null,
              approvalByName: s.approvalByName,
              approvalUpdatedAt: s.approvalStatus !== 'pending' ? s.submittedAt : null,
              submittedAt: s.submittedAt,
            })
            .onConflictDoNothing({ target: submissions.id })
            .returning({ id: submissions.id });
          if (insertedSub.length > 0) stats.submissionsInserted += 1;
        }

        batchItems.push({ formId, batchNumber });
      }

      if (batchItems.length > 0) {
        await tx
          .insert(batchGroups)
          .values({
            groupId,
            ownerId: owner.uid,
            title: args.title.slice(0, 150),
            items: batchItems,
            updatedAt: now,
          })
          .onConflictDoNothing({ target: batchGroups.groupId });
      }

      if (!args.apply) {
        throw new DryRunRollback('DRY_RUN_COMPLETE');
      }
    });
  } catch (err) {
    if (!(err instanceof DryRunRollback)) {
      throw err;
    }
  } finally {
    await createPool().end();
  }

  console.log('\nRingkasan hasil impor .xlsx:');
  console.table(stats);
  if (!args.apply) {
    console.log(
      '\nCatatan: Ini baru DRY-RUN (belum disimpan ke database).\nJika sudah sesuai, jalankan ulang dengan tambahan flag --apply.',
    );
  } else {
    console.log('\nImpor .xlsx selesai dan tersimpan ke PostgreSQL!');
  }
}

main().catch((err) => {
  console.error('Impor .xlsx gagal:', err);
  process.exit(1);
});
