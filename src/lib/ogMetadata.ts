import type { Request } from 'express';
import { asc, eq, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  formQuestions,
  forms,
  liveSheetShares,
  socialAccounts,
  takeItemLists,
  takeItems,
  teamInvites,
  users,
} from '../db/schema.ts';
import { sanitizeExternalUrl } from '../db/errors.ts';
import { isNonInputQuestionType } from '../types/form.ts';

export type SharePreviewType =
  | 'take'
  | 'form'
  | 'share'
  | 'invite'
  | 'profile'
  | 'preview'
  | 'sheet';

export interface SharePageMetadata {
  pageTitle: string;
  ogTitle: string;
  description: string;
  url: string;
  imageUrl: string;
  imageWidth?: number;
  imageHeight?: number;
  imageAlt: string;
}

const DEFAULT_TITLE = 'Forbuz – Work & Campaign Operations Platform';
const DEFAULT_DESCRIPTION =
  'Platform pengelolaan pekerjaan dan kampanye kolaboratif: pengumpulan data, alokasi pekerjaan, Live Sheet real-time, Review & Approval, hingga rekapitulasi.';
const DEFAULT_OG_IMAGE_PATH = '/assets/logo/Forbuz-og-card.png';

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function resolveRequestOrigin(req: Request): string {
  const forwardedProto = String(req.headers['x-forwarded-proto'] ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto =
    forwardedProto === 'https' || forwardedProto === 'http'
      ? forwardedProto
      : req.protocol === 'https'
        ? 'https'
        : 'http';

  const forwardedHost = String(req.headers['x-forwarded-host'] ?? '')
    .split(',')[0]
    .trim();
  const host = forwardedHost || req.get('host') || '';

  if (host) {
    return `${proto}://${host}`;
  }

  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) {
    return configured;
  }

  return 'http://localhost:3000';
}

function cleanSingleLine(raw: string | null | undefined, maxLen = 200): string {
  if (!raw) return '';
  const stripped = raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return '';
  if (stripped.length <= maxLen) return stripped;
  return `${stripped.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function formatNumberedPreviewList(
  entries: Array<{ label: string; required?: boolean }>,
  itemWord: string,
  maxItems = 6,
  maxChars = 220,
): string {
  if (entries.length === 0) return '';
  const parts: string[] = [];
  let currentLength = 0;

  for (let i = 0; i < Math.min(entries.length, maxItems); i += 1) {
    const entry = entries[i];
    const cleanLabel = cleanSingleLine(entry.label, 48);
    if (!cleanLabel) continue;
    const itemText = `${parts.length + 1}. ${cleanLabel}${entry.required ? '*' : ''}`;
    const separatorLen = parts.length > 0 ? 3 : 0; // " • "
    if (parts.length > 0 && currentLength + separatorLen + itemText.length > maxChars) {
      break;
    }
    parts.push(itemText);
    currentLength += separatorLen + itemText.length;
  }

  const remaining = entries.length - parts.length;
  if (remaining > 0 && parts.length > 0) {
    return `${parts.join(' • ')} (+${remaining} ${itemWord} lainnya)`;
  }
  return parts.join(' • ');
}

function sanitizeImageCandidate(
  rawUrl: string | null | undefined,
  origin: string,
): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/')) {
    return `${origin}${trimmed}`;
  }
  try {
    const cleaned = sanitizeExternalUrl(trimmed, 1000);
    if (cleaned.startsWith('https://') || cleaned.startsWith('http://')) {
      return cleaned;
    }
  } catch {
    return null;
  }
  return null;
}

function buildFormDescription(
  form: {
    description: string;
    ownerName: string;
    status: string;
    takeItemListTitle: string | null;
  },
  questions: Array<{ type: string; title: string; required: boolean }>,
): string {
  const inputQuestions = questions.filter((q) => !isNonInputQuestionType(q.type));
  const questionPreview = formatNumberedPreviewList(
    inputQuestions.map((q) => ({ label: q.title, required: q.required })),
    'pertanyaan',
    6,
    210,
  );
  const shortDesc = cleanSingleLine(form.description, 110);
  const statusPrefix = form.status === 'Closed' ? '[Ditutup] ' : '';

  if (questionPreview) {
    if (shortDesc && shortDesc.length <= 65) {
      return cleanSingleLine(
        `${statusPrefix}${shortDesc} • Pertanyaan (${inputQuestions.length}): ${questionPreview}`,
        300,
      );
    }
    const base = `${statusPrefix}Pertanyaan (${inputQuestions.length}): ${questionPreview}`;
    if (shortDesc && base.length < 230) {
      return cleanSingleLine(`${base} — ${shortDesc}`, 300);
    }
    return cleanSingleLine(`${base} • Oleh ${form.ownerName}`, 300);
  }

  if (shortDesc) {
    return cleanSingleLine(`${statusPrefix}${shortDesc}`, 280);
  }

  if (form.takeItemListTitle) {
    return cleanSingleLine(
      `${statusPrefix}Formulir & pilih item (${form.takeItemListTitle}) oleh ${form.ownerName} di Forbuz.`,
      280,
    );
  }

  return cleanSingleLine(
    `${statusPrefix}Formulir pengumpulan data oleh ${form.ownerName} di Forbuz.`,
    280,
  );
}

export async function resolveSharePageMetadata(
  req: Request,
  type: SharePreviewType,
  rawId: string,
): Promise<SharePageMetadata> {
  const origin = resolveRequestOrigin(req);
  const canonicalUrl = `${origin}${req.path}`;
  const defaultImageUrl = `${origin}${DEFAULT_OG_IMAGE_PATH}`;
  const id = String(rawId || '').trim();

  const meta: SharePageMetadata = {
    pageTitle: DEFAULT_TITLE,
    ogTitle: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    url: canonicalUrl,
    imageUrl: defaultImageUrl,
    imageWidth: 1200,
    imageHeight: 630,
    imageAlt: 'Forbuz',
  };

  if (!id) {
    return meta;
  }

  if (type === 'form' || type === 'preview' || type === 'sheet') {
    const [form] = await db.select().from(forms).where(eq(forms.id, id)).limit(1);
    if (!form) {
      if (type === 'form') {
        meta.pageTitle = 'Formulir Tidak Ditemukan – Forbuz';
        meta.ogTitle = 'Formulir Tidak Ditemukan';
        meta.description = 'Tautan formulir tidak ditemukan atau sudah tidak tersedia.';
      }
      return meta;
    }

    const isDraft = form.status === 'Draft';
    if ((type === 'preview' || type === 'sheet' || type === 'form') && isDraft) {
      meta.pageTitle = `${cleanSingleLine(form.title, 70)} (Draf) – Forbuz`;
      meta.ogTitle = `${cleanSingleLine(form.title, 70)} (Draf)`;
      meta.description = `Formulir oleh ${form.ownerName} masih berstatus draf dan belum diterbitkan.`;
      meta.imageAlt = meta.ogTitle;
      return meta;
    }

    const questions = await db
      .select({
        type: formQuestions.type,
        title: formQuestions.title,
        required: formQuestions.required,
      })
      .from(formQuestions)
      .where(eq(formQuestions.formId, form.id))
      .orderBy(asc(formQuestions.order));

    const cleanTitle = cleanSingleLine(form.title, 85) || 'Formulir Forbuz';
    const closedSuffix = form.status === 'Closed' ? ' (Ditutup)' : '';
    const prefix = type === 'sheet' ? 'Live Sheet: ' : '';

    meta.ogTitle = `${prefix}${cleanTitle}${closedSuffix}`;
    meta.pageTitle = `${meta.ogTitle} – Forbuz`;
    meta.description =
      type === 'sheet'
        ? cleanSingleLine(
            `${form.responseCount} respons masuk • ${buildFormDescription(form, questions)}`,
            300,
          )
        : buildFormDescription(form, questions);

    const customBanner = sanitizeImageCandidate(form.bannerUrl, origin);
    if (customBanner) {
      meta.imageUrl = customBanner;
      meta.imageWidth = undefined;
      meta.imageHeight = undefined;
    }
    meta.imageAlt = meta.ogTitle;
    return meta;
  }

  if (type === 'take') {
    const [list] = await db
      .select()
      .from(takeItemLists)
      .where(eq(takeItemLists.id, id))
      .limit(1);

    if (!list) {
      meta.pageTitle = 'Daftar Item Tidak Ditemukan – Forbuz';
      meta.ogTitle = 'Daftar Item Tidak Ditemukan';
      meta.description = 'Tautan daftar item tidak ditemukan atau sudah dihapus.';
      return meta;
    }

    const items = await db
      .select({
        label: takeItems.label,
        status: takeItems.status,
      })
      .from(takeItems)
      .where(eq(takeItems.listId, list.id))
      .orderBy(asc(takeItems.order));

    const availableItems = items.filter((item) => item.status === 'available');
    const previewSource = availableItems.length > 0 ? availableItems : items;
    const itemsPreview = formatNumberedPreviewList(
      previewSource.map((item) => ({ label: item.label })),
      'item',
      6,
      200,
    );

    const cleanTitle = cleanSingleLine(list.title, 80) || 'Pilih Item';
    meta.ogTitle = `Pilih Item: ${cleanTitle}`;
    meta.pageTitle = `${meta.ogTitle} – Forbuz`;
    meta.imageAlt = meta.ogTitle;

    const availabilityText =
      items.length > 0
        ? `${availableItems.length}/${items.length} item tersedia`
        : `Daftar item oleh ${list.ownerName}`;
    const shortDesc = cleanSingleLine(list.description, 80);

    if (itemsPreview) {
      meta.description = cleanSingleLine(
        `${availabilityText} • ${itemsPreview}${shortDesc && shortDesc.length <= 65 ? ` — ${shortDesc}` : ''}`,
        300,
      );
    } else if (shortDesc) {
      meta.description = cleanSingleLine(`${availabilityText} • ${shortDesc}`, 280);
    } else {
      meta.description = cleanSingleLine(
        `${availabilityText} • Dibuat oleh ${list.ownerName} di Forbuz.`,
        280,
      );
    }
    return meta;
  }

  if (type === 'share') {
    const [share] = await db
      .select()
      .from(liveSheetShares)
      .where(
        or(
          eq(liveSheetShares.activeShareToken, id),
          eq(liveSheetShares.clientShareToken, id),
          eq(liveSheetShares.partnerShareToken, id),
        ),
      )
      .limit(1);

    if (!share) {
      meta.pageTitle = 'Live Sheet Tidak Ditemukan – Forbuz';
      meta.ogTitle = 'Live Sheet Tidak Ditemukan';
      meta.description = 'Tautan Live Sheet tidak ditemukan atau sudah dicabut.';
      return meta;
    }

    const isPartner = Boolean(share.partnerShareToken && share.partnerShareToken === id);
    const isClient = Boolean(share.clientShareToken && share.clientShareToken === id);
    const modeLabel = isPartner ? 'Partner' : isClient ? 'Klien' : 'Publik';
    const isTokenActive = isPartner
      ? share.partnerActive
      : isClient
        ? share.clientActive
        : share.active;

    const cleanTitle = cleanSingleLine(share.formTitle, 75) || 'Live Sheet';
    meta.ogTitle = `Live Sheet (${modeLabel}): ${cleanTitle}`;
    meta.pageTitle = `${meta.ogTitle} – Forbuz`;
    meta.imageAlt = meta.ogTitle;

    if (!isTokenActive) {
      meta.description = cleanSingleLine(
        `Tautan Live Sheet (${modeLabel}) untuk ${cleanTitle} sedang tidak aktif.`,
        260,
      );
      return meta;
    }

    const matchedForms = await db
      .select({
        id: forms.id,
        responseCount: forms.responseCount,
        bannerUrl: forms.bannerUrl,
      })
      .from(forms)
      .where(or(eq(forms.id, share.formId), eq(forms.batchGroupId, share.formId)))
      .limit(20);

    const totalResponses = matchedForms.reduce(
      (sum, row) => sum + (row.responseCount ?? 0),
      0,
    );

    const firstForm = matchedForms[0];
    let columnsPreview = '';
    if (firstForm) {
      const questions = await db
        .select({
          type: formQuestions.type,
          title: formQuestions.title,
        })
        .from(formQuestions)
        .where(eq(formQuestions.formId, firstForm.id))
        .orderBy(asc(formQuestions.order));

      columnsPreview = formatNumberedPreviewList(
        questions
          .filter((q) => !isNonInputQuestionType(q.type))
          .map((q) => ({ label: q.title })),
        'kolom',
        5,
        190,
      );

      const customBanner = sanitizeImageCandidate(firstForm.bannerUrl, origin);
      if (customBanner) {
        meta.imageUrl = customBanner;
        meta.imageWidth = undefined;
        meta.imageHeight = undefined;
      }
    }

    meta.description = columnsPreview
      ? cleanSingleLine(
          `${totalResponses} respons masuk • Kolom: ${columnsPreview}`,
          300,
        )
      : cleanSingleLine(
          `Pantau ${totalResponses} respons Live Sheet (${modeLabel}) secara real-time untuk ${cleanTitle}.`,
          280,
        );
    return meta;
  }

  if (type === 'invite') {
    const [invite] = await db
      .select()
      .from(teamInvites)
      .where(eq(teamInvites.inviteToken, id))
      .limit(1);

    if (!invite) {
      meta.pageTitle = 'Undangan Tim Tidak Ditemukan – Forbuz';
      meta.ogTitle = 'Undangan Tim Tidak Ditemukan';
      meta.description = 'Tautan undangan tim sudah kedaluwarsa atau tidak valid.';
      return meta;
    }

    const relationLabel = invite.relationType === 'partner' ? 'Partner' : 'Anggota Tim';
    const teamPart = invite.teamLabel ? ` (${cleanSingleLine(invite.teamLabel, 40)})` : '';
    meta.ogTitle = `Undangan ${relationLabel}: ${cleanSingleLine(invite.inviterName, 50)}${teamPart}`;
    meta.pageTitle = `${meta.ogTitle} – Forbuz`;
    meta.imageAlt = meta.ogTitle;

    if (invite.status === 'pending') {
      meta.description = invite.teamLabel
        ? cleanSingleLine(
            `Anda diundang bergabung ke tim "${invite.teamLabel}" sebagai ${relationLabel} oleh ${invite.inviterName} di Forbuz.`,
            280,
          )
        : cleanSingleLine(
            `Anda diundang bergabung sebagai ${relationLabel} oleh ${invite.inviterName} di Forbuz.`,
            280,
          );
    } else {
      const statusText =
        invite.status === 'accepted'
          ? 'sudah diterima'
          : invite.status === 'declined'
            ? 'telah ditolak'
            : 'sudah dicabut';
      meta.description = cleanSingleLine(
        `Undangan ${relationLabel} dari ${invite.inviterName} (${statusText}).`,
        260,
      );
    }
    return meta;
  }

  if (type === 'profile') {
    const normalizedUsername = id.replace(/^@+/, '').toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(normalizedUsername)) {
      return meta;
    }

    const [user] = await db
      .select({
        uid: users.uid,
        name: users.name,
        username: users.username,
        accountType: users.accountType,
        contactVisibility: users.contactVisibility,
      })
      .from(users)
      .where(sql`lower(${users.username}) = ${normalizedUsername}`)
      .limit(1);

    if (!user || !user.username) {
      meta.pageTitle = 'Profil Tidak Ditemukan – Forbuz';
      meta.ogTitle = 'Profil Tidak Ditemukan';
      meta.description = 'Profil pengguna Forbuz tidak ditemukan.';
      return meta;
    }

    const roleLabel =
      user.accountType === 'creator'
        ? 'Pro'
        : user.accountType === 'pic'
          ? 'Plus'
          : user.accountType === 'team'
            ? 'Tim'
            : 'Pengguna Forbuz';

    meta.ogTitle = `${cleanSingleLine(user.name, 50)} (@${user.username})`;
    meta.pageTitle = `${meta.ogTitle} – Forbuz`;
    meta.imageAlt = meta.ogTitle;

    let socialSummary = '';
    if (user.contactVisibility === 'public') {
      const socials = await db
        .select({
          platform: socialAccounts.platform,
          username: socialAccounts.username,
        })
        .from(socialAccounts)
        .where(eq(socialAccounts.uid, user.uid))
        .limit(4);

      if (socials.length > 0) {
        socialSummary = socials
          .map((s) => `${s.platform}: @${s.username.replace(/^@+/, '')}`)
          .join(' • ');
      }
    }

    meta.description = socialSummary
      ? cleanSingleLine(`${roleLabel} di Forbuz • ${socialSummary}`, 280)
      : cleanSingleLine(
          `Profil publik ${user.name} (@${user.username}) — ${roleLabel} di Forbuz.`,
          260,
        );
    return meta;
  }

  return meta;
}

export function injectOgMetadataIntoHtml(
  rawHtml: string,
  meta: SharePageMetadata,
): string {
  const escapedPageTitle = escapeHtml(meta.pageTitle);
  const escapedOgTitle = escapeHtml(meta.ogTitle);
  const escapedDesc = escapeHtml(meta.description);
  const escapedUrl = escapeHtml(meta.url);
  const escapedImg = escapeHtml(meta.imageUrl);
  const escapedImgAlt = escapeHtml(meta.imageAlt);

  let html = rawHtml
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapedPageTitle}</title>`)
    .replace(/<meta\s+name=["']description["'][\s\S]*?\/?>\s*/gi, '')
    .replace(/<meta\s+property=["']og:[^"']+["'][\s\S]*?\/?>\s*/gi, '')
    .replace(/<meta\s+name=["']twitter:[^"']+["'][\s\S]*?\/?>\s*/gi, '')
    .replace(/<link\s+rel=["']canonical["'][\s\S]*?\/?>\s*/gi, '');

  const metaBlock = [
    `    <meta name="description" content="${escapedDesc}" />`,
    `    <link rel="canonical" href="${escapedUrl}" />`,
    `    <meta property="og:site_name" content="Forbuz" />`,
    `    <meta property="og:locale" content="id_ID" />`,
    `    <meta property="og:type" content="website" />`,
    `    <meta property="og:url" content="${escapedUrl}" />`,
    `    <meta property="og:title" content="${escapedOgTitle}" />`,
    `    <meta property="og:description" content="${escapedDesc}" />`,
    `    <meta property="og:image" content="${escapedImg}" />`,
    ...(meta.imageWidth && meta.imageHeight
      ? [
          `    <meta property="og:image:width" content="${meta.imageWidth}" />`,
          `    <meta property="og:image:height" content="${meta.imageHeight}" />`,
        ]
      : []),
    `    <meta property="og:image:alt" content="${escapedImgAlt}" />`,
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${escapedOgTitle}" />`,
    `    <meta name="twitter:description" content="${escapedDesc}" />`,
    `    <meta name="twitter:image" content="${escapedImg}" />`,
  ].join('\n');

  if (html.includes('</head>')) {
    return html.replace('</head>', `${metaBlock}\n  </head>`);
  }
  return `${metaBlock}\n${html}`;
}
