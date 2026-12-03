import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { hashAccountPassword } from '../lib/authSession.ts';
import * as schema from './schema.ts';

const CREATOR_UID = 'dummy_creator_01';
const PIC_UID = 'dummy_pic_02';
const MEMBER_UID = 'dummy_member_03';
const PARTNER_UID = 'dummy_partner_04';

const EXTRA_PARTNERS = [
  {
    uid: 'dummy_partner_05',
    name: 'Dewi Kartika',
    username: 'dewi_partner',
    email: 'dewi@forbuz.local',
    teamName: 'Partner Studio Beta',
    whatsapp: '+62 812-2233-4402',
    providerName: 'BRI',
    accountNumber: '032101004567890',
  },
  {
    uid: 'dummy_partner_06',
    name: 'Fajar Nugroho',
    username: 'fajar_partner',
    email: 'fajar@forbuz.local',
    teamName: 'Partner Kreator Gamma',
    whatsapp: '+62 812-2233-4403',
    providerName: 'Mandiri',
    accountNumber: '1370009988776',
  },
] as const;

const EXTRA_MEMBERS = [
  {
    uid: 'dummy_member_04',
    name: 'Andi Saputra',
    username: 'andi_tim',
    email: 'andi@forbuz.local',
    whatsapp: '+62 857-1122-3302',
    providerName: 'BRI',
    accountNumber: '020601009988771',
  },
  {
    uid: 'dummy_member_05',
    name: 'Citra Lestari',
    username: 'citra_tim',
    email: 'citra@forbuz.local',
    whatsapp: '+62 857-1122-3303',
    providerName: 'GoPay',
    accountNumber: '085711223303',
  },
  {
    uid: 'dummy_member_06',
    name: 'Dimas Pratama',
    username: 'dimas_tim',
    email: 'dimas@forbuz.local',
    whatsapp: '+62 857-1122-3304',
    providerName: 'OVO',
    accountNumber: '085711223304',
  },
  {
    uid: 'dummy_member_07',
    name: 'Eka Putri',
    username: 'eka_tim',
    email: 'eka@forbuz.local',
    whatsapp: '+62 857-1122-3305',
    providerName: 'BCA',
    accountNumber: '5210998877',
  },
  {
    uid: 'dummy_member_08',
    name: 'Galih Permana',
    username: 'galih_tim',
    email: 'galih@forbuz.local',
    whatsapp: '+62 857-1122-3306',
    providerName: 'Dana',
    accountNumber: '085711223306',
  },
  {
    uid: 'dummy_member_09',
    name: 'Hana Azzahra',
    username: 'hana_tim',
    email: 'hana@forbuz.local',
    whatsapp: '+62 857-1122-3307',
    providerName: 'Mandiri',
    accountNumber: '1320011223344',
  },
  {
    uid: 'dummy_member_10',
    name: 'Indra Gunawan',
    username: 'indra_tim',
    email: 'indra@forbuz.local',
    whatsapp: '+62 857-1122-3308',
    providerName: 'BNI',
    accountNumber: '0987112233',
  },
  {
    uid: 'dummy_member_11',
    name: 'Kevin Wijaya',
    username: 'kevin_tim',
    email: 'kevin@forbuz.local',
    whatsapp: '+62 857-1122-3309',
    providerName: 'BCA',
    accountNumber: '8877665544',
  },
  {
    uid: 'dummy_member_12',
    name: 'Larasati Dewi',
    username: 'laras_tim',
    email: 'laras@forbuz.local',
    whatsapp: '+62 857-1122-3310',
    providerName: 'BRI',
    accountNumber: '041101001122334',
  },
] as const;

async function ensureDummySupportingAccounts(
  database: NodePgDatabase<typeof schema>,
): Promise<void> {
  const now = new Date();
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const daysAhead = (days: number) => new Date(now.getTime() + days * 86_400_000);
  const demoPasswordHash = hashAccountPassword('demo1234');

  await database
    .insert(schema.users)
    .values([
      {
        uid: CREATOR_UID,
        name: 'Raka Pratama (Demo)',
        username: 'forbuz_demo',
        email: 'demo@forbuz.local',
        passwordHash: demoPasswordHash,
        googleUid: null,
        googleEmail: null,
        tokenVersion: 1,
        photoUrl: '',
        accountType: 'creator',
        themePreference: 'light',
        whatsapp: '+62 812-3456-7890',
        telegram: 'forbuz_demo',
        contactVisibility: 'public',
        paymentVisibility: 'team',
        otherInfoVisibility: 'team',
        upgradedAt: daysAgo(10),
        createdAt: daysAgo(30),
        updatedAt: now,
      },
      {
        uid: PIC_UID,
        name: 'Sinta Wijaya',
        username: 'sinta_pic',
        email: 'sinta@forbuz.local',
        passwordHash: demoPasswordHash,
        googleUid: null,
        googleEmail: null,
        tokenVersion: 1,
        photoUrl: '',
        accountType: 'pic',
        themePreference: 'light',
        whatsapp: '+62 813-9876-5432',
        telegram: 'sinta_pic',
        contactVisibility: 'team',
        paymentVisibility: 'team',
        otherInfoVisibility: 'team',
        upgradedAt: daysAgo(5),
        createdAt: daysAgo(20),
        updatedAt: now,
      },
      {
        uid: MEMBER_UID,
        name: 'Budi Santoso',
        username: 'budi_tim',
        email: 'budi@forbuz.local',
        passwordHash: demoPasswordHash,
        googleUid: null,
        googleEmail: null,
        tokenVersion: 1,
        photoUrl: '',
        accountType: 'standard',
        themePreference: 'light',
        whatsapp: '+62 857-1122-3344',
        telegram: 'budi_tim',
        contactVisibility: 'team',
        paymentVisibility: 'team',
        otherInfoVisibility: 'team',
        upgradedAt: null,
        createdAt: daysAgo(15),
        updatedAt: now,
      },
      {
        uid: PARTNER_UID,
        name: 'Nadia Kusuma',
        username: 'nadia_partner',
        email: 'nadia@forbuz.local',
        passwordHash: demoPasswordHash,
        googleUid: null,
        googleEmail: null,
        tokenVersion: 1,
        photoUrl: '',
        accountType: 'standard',
        themePreference: 'light',
        whatsapp: '+62 878-5566-7788',
        telegram: 'nadia_partner',
        contactVisibility: 'public',
        paymentVisibility: 'team',
        otherInfoVisibility: 'team',
        upgradedAt: null,
        createdAt: daysAgo(18),
        updatedAt: now,
      },
      ...EXTRA_PARTNERS.map((p, idx) => ({
        uid: p.uid,
        name: p.name,
        username: p.username,
        email: p.email,
        passwordHash: demoPasswordHash,
        googleUid: null,
        googleEmail: null,
        tokenVersion: 1,
        photoUrl: '',
        accountType: 'standard',
        themePreference: 'light',
        whatsapp: p.whatsapp,
        telegram: p.username,
        contactVisibility: 'public',
        paymentVisibility: 'team',
        otherInfoVisibility: 'team',
        upgradedAt: null,
        createdAt: daysAgo(17 - idx),
        updatedAt: now,
      })),
      ...EXTRA_MEMBERS.map((m, idx) => ({
        uid: m.uid,
        name: m.name,
        username: m.username,
        email: m.email,
        passwordHash: demoPasswordHash,
        googleUid: null,
        googleEmail: null,
        tokenVersion: 1,
        photoUrl: '',
        accountType: 'standard',
        themePreference: 'light',
        whatsapp: m.whatsapp,
        telegram: m.username,
        contactVisibility: 'team',
        paymentVisibility: 'team',
        otherInfoVisibility: 'team',
        upgradedAt: null,
        createdAt: daysAgo(14 - Math.min(idx, 10)),
        updatedAt: now,
      })),
    ])
    .onConflictDoNothing();

  await database
    .insert(schema.userSubscriptions)
    .values([
      {
        uid: CREATOR_UID,
        email: 'demo@forbuz.local',
        planTier: 'creator',
        isPermanentAgency: false,
        planExpiresAt: daysAhead(25),
        formsCreatedTotal: 4,
        createdAt: daysAgo(30),
        updatedAt: now,
      },
      {
        uid: PIC_UID,
        email: 'sinta@forbuz.local',
        planTier: 'pic',
        isPermanentAgency: false,
        planExpiresAt: daysAhead(20),
        formsCreatedTotal: 1,
        createdAt: daysAgo(20),
        updatedAt: now,
      },
      {
        uid: MEMBER_UID,
        email: 'budi@forbuz.local',
        planTier: 'starter',
        isPermanentAgency: false,
        planExpiresAt: null,
        formsCreatedTotal: 0,
        createdAt: daysAgo(15),
        updatedAt: now,
      },
      {
        uid: PARTNER_UID,
        email: 'nadia@forbuz.local',
        planTier: 'creator',
        isPermanentAgency: false,
        planExpiresAt: daysAhead(20),
        formsCreatedTotal: 1,
        createdAt: daysAgo(18),
        updatedAt: now,
      },
      ...EXTRA_PARTNERS.map((p, idx) => ({
        uid: p.uid,
        email: p.email,
        planTier: 'creator',
        isPermanentAgency: false,
        planExpiresAt: daysAhead(15),
        formsCreatedTotal: 0,
        createdAt: daysAgo(17 - idx),
        updatedAt: now,
      })),
      ...EXTRA_MEMBERS.map((m, idx) => ({
        uid: m.uid,
        email: m.email,
        planTier: 'starter',
        isPermanentAgency: false,
        planExpiresAt: null,
        formsCreatedTotal: 0,
        createdAt: daysAgo(14 - Math.min(idx, 10)),
        updatedAt: now,
      })),
    ])
    .onConflictDoNothing();

  const paymentMethodRows = [
    {
      id: 'dummy_pm_01',
      uid: CREATOR_UID,
      providerName: 'BCA',
      accountNumber: '1234567890',
      accountHolder: 'Raka Pratama',
      createdAt: daysAgo(20),
      updatedAt: now,
    },
    {
      id: 'dummy_pm_02',
      uid: MEMBER_UID,
      providerName: 'Mandiri',
      accountNumber: '9876543210',
      accountHolder: 'Budi Santoso',
      createdAt: daysAgo(12),
      updatedAt: now,
    },
    {
      id: 'dummy_pm_pic',
      uid: PIC_UID,
      providerName: 'BCA',
      accountNumber: '4455667788',
      accountHolder: 'Sinta Wijaya',
      createdAt: daysAgo(12),
      updatedAt: now,
    },
    {
      id: 'dummy_pm_partner',
      uid: PARTNER_UID,
      providerName: 'BNI',
      accountNumber: '0887766554',
      accountHolder: 'Nadia Kusuma',
      createdAt: daysAgo(12),
      updatedAt: now,
    },
    ...EXTRA_PARTNERS.map((p) => ({
      id: `dummy_pm_${p.uid}`,
      uid: p.uid,
      providerName: p.providerName,
      accountNumber: p.accountNumber,
      accountHolder: p.name,
      createdAt: daysAgo(10),
      updatedAt: now,
    })),
    ...EXTRA_MEMBERS.map((m) => ({
      id: `dummy_pm_${m.uid}`,
      uid: m.uid,
      providerName: m.providerName,
      accountNumber: m.accountNumber,
      accountHolder: m.name,
      createdAt: daysAgo(10),
      updatedAt: now,
    })),
  ];

  await database
    .insert(schema.paymentMethods)
    .values(paymentMethodRows)
    .onConflictDoNothing();

  await database
    .insert(schema.paymentInfos)
    .values(
      paymentMethodRows.map((pm) => ({
        uid: pm.uid,
        providerName: pm.providerName,
        accountNumber: pm.accountNumber,
        accountHolder: pm.accountHolder,
        activeMethodId: pm.id,
        updatedAt: now,
      })),
    )
    .onConflictDoNothing();

  await database
    .insert(schema.socialAccounts)
    .values([
      {
        id: 'dummy_soc_01',
        uid: CREATOR_UID,
        platform: 'Instagram',
        username: 'forbuz.id',
        accountUrl: 'https://instagram.com/forbuz.id',
        followersCount: 18500,
        createdAt: daysAgo(20),
        updatedAt: now,
      },
      {
        id: 'dummy_soc_02',
        uid: MEMBER_UID,
        platform: 'Instagram',
        username: 'budi.creates',
        accountUrl: 'https://instagram.com/budi.creates',
        followersCount: 6400,
        createdAt: daysAgo(12),
        updatedAt: now,
      },
      {
        id: 'dummy_soc_03',
        uid: MEMBER_UID,
        platform: 'Tiktok',
        username: 'budicreates',
        accountUrl: 'https://www.tiktok.com/@budicreates',
        followersCount: 12300,
        createdAt: daysAgo(12),
        updatedAt: now,
      },
    ])
    .onConflictDoNothing();
}

export async function seedRecapAndFinanceDummyForUserDb(
  database: NodePgDatabase<typeof schema>,
  targetUser: { uid: string; name: string; email?: string | null },
  options?: { takeListId?: string | null; takeListTitle?: string | null },
): Promise<{ seeded: boolean }> {
  await ensureDummySupportingAccounts(database);

  const uid = targetUser.uid;
  const userName = (targetUser.name || 'Kreator').trim() || 'Kreator';
  const userEmail = (targetUser.email || `${uid}@forbuz.local`).trim().toLowerCase();
  const isDefaultCreator = uid === CREATOR_UID;
  const prefix = isDefaultCreator
    ? 'dummy'
    : `demo_${createHash('sha1').update(uid).digest('hex').slice(0, 10)}`;

  const recap1Id = `${prefix}_recap_01`;
  const existingRecap = await database
    .select({ id: schema.recaps.id })
    .from(schema.recaps)
    .where(eq(schema.recaps.id, recap1Id))
    .limit(1);

  if (existingRecap.length > 0) {
    return { seeded: false };
  }

  const now = new Date();
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const daysAhead = (days: number) => new Date(now.getTime() + days * 86_400_000);

  // Ensure the active user can open/create/share recaps immediately in dev mode
  const existingUserRows = await database
    .select({ accountType: schema.users.accountType })
    .from(schema.users)
    .where(eq(schema.users.uid, uid))
    .limit(1);
  if (existingUserRows[0]?.accountType === 'standard') {
    await database
      .update(schema.users)
      .set({ accountType: 'creator', upgradedAt: now, updatedAt: now })
      .where(eq(schema.users.uid, uid));
  }

  const existingSubRows = await database
    .select()
    .from(schema.userSubscriptions)
    .where(eq(schema.userSubscriptions.uid, uid))
    .limit(1);
  if (!existingSubRows[0]) {
    await database
      .insert(schema.userSubscriptions)
      .values({
        uid,
        email: userEmail,
        planTier: 'creator',
        isPermanentAgency: false,
        planExpiresAt: daysAhead(30),
        formsCreatedTotal: 4,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
  } else if (existingSubRows[0].planTier === 'starter') {
    await database
      .update(schema.userSubscriptions)
      .set({
        planTier: 'creator',
        planExpiresAt: daysAhead(30),
        updatedAt: now,
      })
      .where(eq(schema.userSubscriptions.uid, uid));
  }

  // Ensure active team connections for the target user so "Lihat Rekening" and "Bagikan Rekap" work
  const userMembers = [
    { uid: MEMBER_UID, name: 'Budi Santoso', email: 'budi@forbuz.local', accountType: 'standard' },
    { uid: PIC_UID, name: 'Sinta Wijaya', email: 'sinta@forbuz.local', accountType: 'pic' },
    ...EXTRA_MEMBERS.slice(0, isDefaultCreator ? EXTRA_MEMBERS.length : 3).map((m) => ({
      uid: m.uid,
      name: m.name,
      email: m.email,
      accountType: 'standard',
    })),
  ];

  const userPartners = [
    {
      uid: PARTNER_UID,
      name: 'Nadia Kusuma',
      email: 'nadia@forbuz.local',
      teamName: 'Partner Agency Demo',
    },
    ...EXTRA_PARTNERS.slice(0, isDefaultCreator ? EXTRA_PARTNERS.length : 1).map((p) => ({
      uid: p.uid,
      name: p.name,
      email: p.email,
      teamName: p.teamName,
    })),
  ];

  const partnerSubTeams = isDefaultCreator
    ? [
        { partner: userPartners[0], members: userMembers.filter((m) => ['dummy_member_03', 'dummy_member_04', 'dummy_member_05', 'dummy_member_06'].includes(m.uid)) },
        { partner: userPartners[1], members: userMembers.filter((m) => ['dummy_member_07', 'dummy_member_08', 'dummy_member_09'].includes(m.uid)) },
        { partner: userPartners[2], members: userMembers.filter((m) => ['dummy_member_10', 'dummy_member_11', 'dummy_member_12'].includes(m.uid)) },
      ]
    : [];

  await database
    .insert(schema.teamConnections)
    .values([
      ...userMembers.map((m, idx) => ({
        connectionId: `${uid}_${m.uid}`,
        inviterId: uid,
        inviterName: userName,
        memberId: m.uid,
        memberName: m.name,
        memberEmail: m.email,
        memberAccountType: m.accountType,
        relationType: 'member',
        teamName: 'Tim Kreator Demo',
        inviteId: `${prefix}_inv_m_${idx + 1}`,
        status: 'active',
        createdAt: daysAgo(12 - Math.min(idx, 10)),
        updatedAt: now,
      })),
      ...userPartners.map((p, idx) => ({
        connectionId: `${uid}_${p.uid}`,
        inviterId: uid,
        inviterName: userName,
        memberId: p.uid,
        memberName: p.name,
        memberEmail: p.email,
        memberAccountType: 'standard',
        relationType: 'partner',
        teamName: p.teamName,
        inviteId: `${prefix}_inv_p_${idx + 1}`,
        status: 'active',
        createdAt: daysAgo(12 - idx),
        updatedAt: now,
      })),
      // Reverse partner connection so Nadia Kusuma can share incoming recap to targetUser
      ...(uid !== PARTNER_UID
        ? [
            {
              connectionId: `${PARTNER_UID}_${uid}`,
              inviterId: PARTNER_UID,
              inviterName: 'Nadia Kusuma',
              memberId: uid,
              memberName: userName,
              memberEmail: userEmail,
              memberAccountType: 'creator',
              relationType: 'partner',
              teamName: `Tim ${userName}`,
              inviteId: `${prefix}_inv_rev_p1`,
              status: 'active',
              createdAt: daysAgo(10),
              updatedAt: now,
            },
          ]
        : []),
      ...partnerSubTeams.flatMap(({ partner, members }) =>
        members.map((m, idx) => ({
          connectionId: `${partner.uid}_${m.uid}`,
          inviterId: partner.uid,
          inviterName: partner.name,
          memberId: m.uid,
          memberName: m.name,
          memberEmail: m.email,
          memberAccountType: 'standard',
          relationType: 'member',
          teamName: partner.teamName,
          inviteId: `dummy_invite_${partner.uid}_${m.uid}_${idx + 1}`,
          status: 'active',
          createdAt: daysAgo(10 - idx),
          updatedAt: now,
        })),
      ),
    ])
    .onConflictDoNothing();

  // Forms for owned recaps + 1 ready-to-recap published form
  const form1Id = `${prefix}_form_01`;
  const form2Id = `${prefix}_form_02`;
  const form3Id = `${prefix}_form_03`;
  const form4Id = `${prefix}_form_04`;
  const draftFormId = `${prefix}_form_draft`;

  const form1Title = 'Laporan Konten Campaign Q4 (Dummy)';
  const form2Title = 'Brief Liputan Event Brand (Dummy)';
  const form3Title = 'Distribusi Konten Reels Batch 2 (Dummy)';
  const form4Title = 'Evaluasi Campaign Akhir Tahun (Siap Rekap)';

  await database
    .insert(schema.forms)
    .values([
      {
        id: form1Id,
        title: form1Title,
        description:
          'Formulir simulasi pengumpulan link konten, tim pelaksana, dan status persetujuan.',
        ownerId: uid,
        ownerName: userName,
        status: 'Published',
        isArchived: false,
        archivedAt: null,
        currentVersion: 1,
        responseCount: 6,
        responseLimit: 50,
        takeItemListId: options?.takeListId ?? null,
        takeItemListTitle: options?.takeListTitle ?? null,
        batchGroupId: null,
        batchNumber: null,
        fee: 150000,
        submissionOpenAt: null,
        submissionCloseAt: null,
        approvementEnabled: true,
        approvementRoles: ['owner', 'partner'],
        submissionTargetEnabled: Boolean(isDefaultCreator),
        submissionTargetDescription: isDefaultCreator
          ? 'Target pengumpulan konten campaign Q4'
          : '',
        submissionTargetDeadlineEnabled: Boolean(isDefaultCreator),
        submissionTargetDeadlineMode: isDefaultCreator ? 'owner' : 'respondent',
        submissionTargetFixedDeadlineAt: isDefaultCreator ? daysAhead(14) : null,
        sensitiveVaultPasswordHash: null,
        sensitiveVaultVersion: 1,
        sensitiveVaultUpdatedAt: null,
        bannerUrl: '',
        publishedAt: daysAgo(9),
        createdAt: daysAgo(10),
        updatedAt: now,
      },
      {
        id: form2Id,
        title: form2Title,
        description: 'Formulir pelaporan peliputan event offline & dokumentasi foto.',
        ownerId: uid,
        ownerName: userName,
        status: 'Published',
        isArchived: false,
        archivedAt: null,
        currentVersion: 1,
        responseCount: 4,
        responseLimit: 12,
        takeItemListId: null,
        takeItemListTitle: null,
        batchGroupId: null,
        batchNumber: null,
        fee: 180000,
        submissionOpenAt: null,
        submissionCloseAt: null,
        approvementEnabled: false,
        approvementRoles: ['owner'],
        submissionTargetEnabled: false,
        submissionTargetDescription: '',
        submissionTargetDeadlineEnabled: false,
        submissionTargetDeadlineMode: 'respondent',
        submissionTargetFixedDeadlineAt: null,
        sensitiveVaultPasswordHash: null,
        sensitiveVaultVersion: 1,
        sensitiveVaultUpdatedAt: null,
        bannerUrl: '',
        publishedAt: daysAgo(8),
        createdAt: daysAgo(9),
        updatedAt: now,
      },
      {
        id: form3Id,
        title: form3Title,
        description: 'Formulir distribusi konten Reels batch kedua.',
        ownerId: uid,
        ownerName: userName,
        status: 'Published',
        isArchived: false,
        archivedAt: null,
        currentVersion: 1,
        responseCount: 2,
        responseLimit: 8,
        takeItemListId: null,
        takeItemListTitle: null,
        batchGroupId: null,
        batchNumber: null,
        fee: 150000,
        submissionOpenAt: null,
        submissionCloseAt: null,
        approvementEnabled: false,
        approvementRoles: ['owner'],
        submissionTargetEnabled: false,
        submissionTargetDescription: '',
        submissionTargetDeadlineEnabled: false,
        submissionTargetDeadlineMode: 'respondent',
        submissionTargetFixedDeadlineAt: null,
        sensitiveVaultPasswordHash: null,
        sensitiveVaultVersion: 1,
        sensitiveVaultUpdatedAt: null,
        bannerUrl: '',
        publishedAt: daysAgo(7),
        createdAt: daysAgo(8),
        updatedAt: now,
      },
      {
        id: form4Id,
        title: form4Title,
        description: 'Formulir siap dipilih di modal Buat Rekap untuk uji coba pembuatan rekap baru.',
        ownerId: uid,
        ownerName: userName,
        status: 'Published',
        isArchived: false,
        archivedAt: null,
        currentVersion: 1,
        responseCount: 2,
        responseLimit: 10,
        takeItemListId: null,
        takeItemListTitle: null,
        batchGroupId: null,
        batchNumber: null,
        fee: 125000,
        submissionOpenAt: null,
        submissionCloseAt: null,
        approvementEnabled: true,
        approvementRoles: ['owner'],
        submissionTargetEnabled: false,
        submissionTargetDescription: '',
        submissionTargetDeadlineEnabled: false,
        submissionTargetDeadlineMode: 'respondent',
        submissionTargetFixedDeadlineAt: null,
        sensitiveVaultPasswordHash: null,
        sensitiveVaultVersion: 1,
        sensitiveVaultUpdatedAt: null,
        bannerUrl: '',
        publishedAt: daysAgo(4),
        createdAt: daysAgo(5),
        updatedAt: now,
      },
      ...(isDefaultCreator
        ? [
            {
              id: draftFormId,
              title: 'Formulir Feedback Tim Internal (Draf Dummy)',
              description: 'Contoh draf formulir untuk uji coba Form Builder di workspace.',
              ownerId: uid,
              ownerName: userName,
              status: 'Draft',
              isArchived: false,
              archivedAt: null,
              currentVersion: 1,
              responseCount: 0,
              responseLimit: null,
              takeItemListId: null,
              takeItemListTitle: null,
              batchGroupId: null,
              batchNumber: null,
              fee: 0,
              submissionOpenAt: null,
              submissionCloseAt: null,
              approvementEnabled: false,
              approvementRoles: ['owner'] as Array<'owner' | 'partner' | 'client'>,
              submissionTargetEnabled: false,
              submissionTargetDescription: '',
              submissionTargetDeadlineEnabled: false,
              submissionTargetDeadlineMode: 'respondent',
              submissionTargetFixedDeadlineAt: null,
              sensitiveVaultPasswordHash: null,
              sensitiveVaultVersion: 1,
              sensitiveVaultUpdatedAt: null,
              bannerUrl: '',
              publishedAt: null,
              createdAt: daysAgo(3),
              updatedAt: daysAgo(1),
            },
          ]
        : []),
    ])
    .onConflictDoNothing();

  const q1 = `${prefix}_q_01`;
  const q2 = `${prefix}_q_02`;
  const q3 = `${prefix}_q_03`;
  const q4 = `${prefix}_q_04`;
  const q5 = `${prefix}_q_05`;
  const q2_1 = `${prefix}_q2_01`;
  const q3_1 = `${prefix}_q3_01`;
  const q4_1 = `${prefix}_q4_01`;

  await database
    .insert(schema.formQuestions)
    .values([
      {
        id: q1,
        formId: form1Id,
        type: 'short_text',
        title: 'Tautan Konten Tayang',
        description: 'Masukkan URL postingan Reels / TikTok yang sudah dipublikasikan.',
        required: true,
        order: 0,
        choiceSettings: null,
        uploadSettings: null,
        teamChoiceSettings: null,
        socialMediaSettings: null,
        readOnlyTextSettings: null,
        contentBlockSettings: null,
        createdAt: daysAgo(10),
        updatedAt: daysAgo(10),
      },
      {
        id: q2,
        formId: form1Id,
        type: 'choice',
        title: 'Format Konten',
        description: 'Pilih format konten yang dikirim.',
        required: true,
        order: 1,
        choiceSettings: {
          allowMultiple: false,
          options: ['Video Pendek (Reels/TikTok)', 'Carousel / Feed', 'Story'],
        },
        uploadSettings: null,
        teamChoiceSettings: null,
        socialMediaSettings: null,
        readOnlyTextSettings: null,
        contentBlockSettings: null,
        createdAt: daysAgo(10),
        updatedAt: daysAgo(10),
      },
      {
        id: q3,
        formId: form1Id,
        type: 'social_media',
        title: 'Akun Media Sosial Pengunggah',
        description: 'Pilih akun Instagram atau TikTok yang digunakan.',
        required: true,
        order: 2,
        choiceSettings: null,
        uploadSettings: null,
        teamChoiceSettings: null,
        socialMediaSettings: {
          platforms: ['Instagram', 'Tiktok'],
          allowManual: true,
        },
        readOnlyTextSettings: null,
        contentBlockSettings: null,
        createdAt: daysAgo(10),
        updatedAt: daysAgo(10),
      },
      {
        id: q4,
        formId: form1Id,
        type: 'choice_team',
        title: 'Tim Pelaksana',
        description: 'Pilih tim atau partner pelaksana konten.',
        required: false,
        order: 3,
        choiceSettings: null,
        uploadSettings: null,
        teamChoiceSettings: { allowOther: false },
        socialMediaSettings: null,
        readOnlyTextSettings: null,
        contentBlockSettings: null,
        createdAt: daysAgo(10),
        updatedAt: daysAgo(10),
      },
      {
        id: q5,
        formId: form1Id,
        type: 'long_text',
        title: 'Catatan Tambahan',
        description: 'Opsional: ringkasan insight atau kendala saat produksi.',
        required: false,
        order: 4,
        choiceSettings: null,
        uploadSettings: null,
        teamChoiceSettings: null,
        socialMediaSettings: null,
        readOnlyTextSettings: null,
        contentBlockSettings: null,
        createdAt: daysAgo(10),
        updatedAt: daysAgo(10),
      },
      {
        id: q2_1,
        formId: form2Id,
        type: 'short_text',
        title: 'Tautan Dokumentasi Event',
        description: 'Masukkan URL folder dokumentasi liputan event.',
        required: true,
        order: 0,
        choiceSettings: null,
        uploadSettings: null,
        teamChoiceSettings: null,
        socialMediaSettings: null,
        readOnlyTextSettings: null,
        contentBlockSettings: null,
        createdAt: daysAgo(9),
        updatedAt: daysAgo(9),
      },
      {
        id: q3_1,
        formId: form3Id,
        type: 'short_text',
        title: 'Tautan Reels Tayang',
        description: 'Masukkan URL video Reels yang sudah tayang.',
        required: true,
        order: 0,
        choiceSettings: null,
        uploadSettings: null,
        teamChoiceSettings: null,
        socialMediaSettings: null,
        readOnlyTextSettings: null,
        contentBlockSettings: null,
        createdAt: daysAgo(8),
        updatedAt: daysAgo(8),
      },
      {
        id: q4_1,
        formId: form4Id,
        type: 'short_text',
        title: 'Link Laporan Evaluasi',
        description: 'Masukkan tautan dokumen evaluasi campaign.',
        required: true,
        order: 0,
        choiceSettings: null,
        uploadSettings: null,
        teamChoiceSettings: null,
        socialMediaSettings: null,
        readOnlyTextSettings: null,
        contentBlockSettings: null,
        createdAt: daysAgo(5),
        updatedAt: daysAgo(5),
      },
      ...(isDefaultCreator
        ? [
            {
              id: `${prefix}_q_draft`,
              formId: draftFormId,
              type: 'short_text',
              title: 'Nama Divisi',
              description: '',
              required: true,
              order: 0,
              choiceSettings: null,
              uploadSettings: null,
              teamChoiceSettings: null,
              socialMediaSettings: null,
              readOnlyTextSettings: null,
              contentBlockSettings: null,
              createdAt: daysAgo(3),
              updatedAt: daysAgo(3),
            },
          ]
        : []),
    ])
    .onConflictDoNothing();

  const f1Snapshots = [
    { id: q1, title: 'Tautan Konten Tayang', type: 'short_text', order: 0 },
    { id: q2, title: 'Format Konten', type: 'choice', order: 1 },
    { id: q3, title: 'Akun Media Sosial Pengunggah', type: 'social_media', order: 2 },
    { id: q4, title: 'Tim Pelaksana', type: 'choice_team', order: 3 },
    { id: q5, title: 'Catatan Tambahan', type: 'long_text', order: 4 },
  ];

  const partnerConnId = `${uid}_${PARTNER_UID}`;
  const internalConnId = `${uid}_${PIC_UID}`;

  const f1Subs = [
    {
      id: `${prefix}_sub_01`,
      userId: MEMBER_UID,
      userName: 'Budi Santoso',
      submittedAt: daysAgo(5),
      approvalStatus: 'approved',
      approvalNote: 'Bagus, sesuai pedoman brand.',
      approvalByRole: 'owner',
      approvalByUid: uid,
      approvalByName: userName,
      approvalUpdatedAt: daysAgo(4),
      takeItems: options?.takeListId
        ? [
            {
              listId: options.takeListId,
              listTitle: options.takeListTitle || 'Daftar Slot Konten',
              itemId: 'dummy_item_01',
              label: 'Slot #01 - Unboxing Produk Utama',
            },
          ]
        : [],
      answers: {
        [q1]: 'https://instagram.com/p/dummy-unboxing-01',
        [q2]: 'Video Pendek (Reels/TikTok)',
        [q3]: {
          Instagram: {
            platform: 'Instagram',
            username: 'budi.creates',
            accountUrl: 'https://instagram.com/budi.creates',
            followersCount: 6400,
          },
        },
        [q4]: {
          connectionId: partnerConnId,
          memberId: PARTNER_UID,
          teamName: 'Partner Agency Demo',
        },
        [q5]: 'Konten unboxing sudah tayang sesuai brief.',
      },
    },
    {
      id: `${prefix}_sub_02`,
      userId: MEMBER_UID,
      userName: 'Budi Santoso',
      submittedAt: daysAgo(4),
      approvalStatus: 'approved',
      approvalNote: 'Oke, engagement awal tinggi.',
      approvalByRole: 'owner',
      approvalByUid: uid,
      approvalByName: userName,
      approvalUpdatedAt: daysAgo(3),
      takeItems: [],
      answers: {
        [q1]: 'https://www.tiktok.com/@budicreates/video/7000000000002',
        [q2]: 'Video Pendek (Reels/TikTok)',
        [q3]: {
          Tiktok: {
            platform: 'Tiktok',
            username: 'budicreates',
            accountUrl: 'https://www.tiktok.com/@budicreates',
            followersCount: 12300,
          },
        },
        [q4]: {
          connectionId: partnerConnId,
          memberId: PARTNER_UID,
          teamName: 'Partner Agency Demo',
        },
        [q5]: 'Follow-up konten versi TikTok.',
      },
    },
    {
      id: `${prefix}_sub_03`,
      userId: PIC_UID,
      userName: 'Sinta Wijaya',
      submittedAt: daysAgo(3),
      approvalStatus: 'approved',
      approvalNote: 'Sudah diverifikasi PIC.',
      approvalByRole: 'owner',
      approvalByUid: uid,
      approvalByName: userName,
      approvalUpdatedAt: daysAgo(2),
      takeItems: options?.takeListId
        ? [
            {
              listId: options.takeListId,
              listTitle: options.takeListTitle || 'Daftar Slot Konten',
              itemId: 'dummy_item_02',
              label: 'Slot #02 - Tutorial Pemakaian Harian',
            },
          ]
        : [],
      answers: {
        [q1]: 'https://www.tiktok.com/@sintawijaya/video/7000000000003',
        [q2]: 'Video Pendek (Reels/TikTok)',
        [q3]: {
          Tiktok: {
            platform: 'Tiktok',
            username: 'sintawijaya',
            accountUrl: 'https://www.tiktok.com/@sintawijaya',
            followersCount: 15200,
          },
        },
        [q4]: {
          connectionId: internalConnId,
          memberId: PIC_UID,
          teamName: 'Tim Kreator Demo',
        },
        [q5]: 'Tutorial pemakaian harian siap audit.',
      },
    },
    {
      id: `${prefix}_sub_04`,
      userId: PIC_UID,
      userName: 'Sinta Wijaya',
      submittedAt: daysAgo(2),
      approvalStatus: 'pending',
      approvalNote: '',
      approvalByRole: null,
      approvalByUid: null,
      approvalByName: null,
      approvalUpdatedAt: null,
      takeItems: [],
      answers: {
        [q1]: 'https://instagram.com/p/dummy-carousel-04',
        [q2]: 'Carousel / Feed',
        [q3]: {
          Instagram: {
            platform: 'Instagram',
            username: 'sintawijaya.id',
            accountUrl: 'https://instagram.com/sintawijaya.id',
            followersCount: 9800,
          },
        },
        [q4]: {
          connectionId: internalConnId,
          memberId: PIC_UID,
          teamName: 'Tim Kreator Demo',
        },
        [q5]: 'Menunggu review link tayang.',
      },
    },
    {
      id: `${prefix}_sub_05`,
      userId: 'dummy_member_04',
      userName: 'Andi Saputra',
      submittedAt: daysAgo(2),
      approvalStatus: 'approved',
      approvalNote: 'Sesuai brief partner.',
      approvalByRole: 'partner',
      approvalByUid: PARTNER_UID,
      approvalByName: 'Nadia Kusuma',
      approvalUpdatedAt: daysAgo(1),
      takeItems: [],
      answers: {
        [q1]: 'https://instagram.com/p/dummy-story-05',
        [q2]: 'Story',
        [q3]: {
          Instagram: {
            platform: 'Instagram',
            username: 'andi.visual',
            accountUrl: 'https://instagram.com/andi.visual',
            followersCount: 5100,
          },
        },
        [q4]: {
          connectionId: partnerConnId,
          memberId: PARTNER_UID,
          teamName: 'Partner Agency Demo',
        },
        [q5]: 'Highlight story promo paket bundling.',
      },
    },
    {
      id: `${prefix}_sub_06`,
      userId: 'dummy_member_05',
      userName: 'Citra Lestari',
      submittedAt: daysAgo(1),
      approvalStatus: 'revision',
      approvalNote: 'Mohon tambahkan tag akun resmi pada caption.',
      approvalByRole: 'owner',
      approvalByUid: uid,
      approvalByName: userName,
      approvalUpdatedAt: daysAgo(1),
      takeItems: [],
      answers: {
        [q1]: 'https://instagram.com/p/dummy-feed-06',
        [q2]: 'Carousel / Feed',
        [q3]: {
          Instagram: {
            platform: 'Instagram',
            username: 'citra.notes',
            accountUrl: 'https://instagram.com/citra.notes',
            followersCount: 4300,
          },
        },
        [q4]: {
          connectionId: internalConnId,
          memberId: PIC_UID,
          teamName: 'Tim Kreator Demo',
        },
        [q5]: 'Sedang revisi caption sesuai catatan.',
      },
    },
  ];

  const f2Snapshots = [{ id: q2_1, title: 'Tautan Dokumentasi Event', type: 'short_text', order: 0 }];
  const f2Subs = [
    {
      id: `${prefix}_sub_07`,
      userId: PIC_UID,
      userName: 'Sinta Wijaya',
      submittedAt: daysAgo(4),
      answers: { [q2_1]: 'https://drive.google.com/drive/folders/dummy-event-sinta-1' },
    },
    {
      id: `${prefix}_sub_08`,
      userId: PIC_UID,
      userName: 'Sinta Wijaya',
      submittedAt: daysAgo(3),
      answers: { [q2_1]: 'https://drive.google.com/drive/folders/dummy-event-sinta-2' },
    },
    {
      id: `${prefix}_sub_09`,
      userId: 'dummy_member_06',
      userName: 'Dimas Pratama',
      submittedAt: daysAgo(2),
      answers: { [q2_1]: 'https://drive.google.com/drive/folders/dummy-event-dimas' },
    },
    {
      id: `${prefix}_sub_10`,
      userId: MEMBER_UID,
      userName: 'Budi Santoso',
      submittedAt: daysAgo(1),
      answers: { [q2_1]: 'https://drive.google.com/drive/folders/dummy-event-budi' },
    },
  ];

  const f3Snapshots = [{ id: q3_1, title: 'Tautan Reels Tayang', type: 'short_text', order: 0 }];
  const f3Subs = [
    {
      id: `${prefix}_sub_11`,
      userId: 'dummy_member_04',
      userName: 'Andi Saputra',
      submittedAt: daysAgo(3),
      answers: { [q3_1]: 'https://instagram.com/reel/dummy-batch2-andi' },
    },
    {
      id: `${prefix}_sub_12`,
      userId: 'dummy_member_05',
      userName: 'Citra Lestari',
      submittedAt: daysAgo(2),
      answers: { [q3_1]: 'https://instagram.com/reel/dummy-batch2-citra' },
    },
  ];

  const f4Snapshots = [{ id: q4_1, title: 'Link Laporan Evaluasi', type: 'short_text', order: 0 }];
  const f4Subs = [
    {
      id: `${prefix}_sub_13`,
      userId: MEMBER_UID,
      userName: 'Budi Santoso',
      submittedAt: daysAgo(2),
      answers: { [q4_1]: 'https://docs.google.com/document/d/dummy-eval-budi' },
    },
    {
      id: `${prefix}_sub_14`,
      userId: PIC_UID,
      userName: 'Sinta Wijaya',
      submittedAt: daysAgo(1),
      answers: { [q4_1]: 'https://docs.google.com/document/d/dummy-eval-sinta' },
    },
  ];

  await database
    .insert(schema.submissions)
    .values([
      ...f1Subs.map((s) => ({
        id: s.id,
        formId: form1Id,
        formTitle: form1Title,
        formOwnerId: uid,
        formOwnerName: userName,
        formVersion: 1,
        userId: s.userId,
        userName: s.userName,
        answers: s.answers,
        questionSnapshots: f1Snapshots,
        takeItemListId: options?.takeListId ?? null,
        takeItems: s.takeItems,
        approvalStatus: s.approvalStatus,
        approvalNote: s.approvalNote,
        approvalByRole: s.approvalByRole,
        approvalByUid: s.approvalByUid,
        approvalByName: s.approvalByName,
        approvalUpdatedAt: s.approvalUpdatedAt,
        revisionSubmittedAt: null,
        submissionTargetId: null,
        submittedAt: s.submittedAt,
      })),
      ...f2Subs.map((s) => ({
        id: s.id,
        formId: form2Id,
        formTitle: form2Title,
        formOwnerId: uid,
        formOwnerName: userName,
        formVersion: 1,
        userId: s.userId,
        userName: s.userName,
        answers: s.answers,
        questionSnapshots: f2Snapshots,
        takeItemListId: null,
        takeItems: [],
        approvalStatus: 'pending',
        approvalNote: '',
        approvalByRole: null,
        approvalByUid: null,
        approvalByName: null,
        approvalUpdatedAt: null,
        revisionSubmittedAt: null,
        submissionTargetId: null,
        submittedAt: s.submittedAt,
      })),
      ...f3Subs.map((s) => ({
        id: s.id,
        formId: form3Id,
        formTitle: form3Title,
        formOwnerId: uid,
        formOwnerName: userName,
        formVersion: 1,
        userId: s.userId,
        userName: s.userName,
        answers: s.answers,
        questionSnapshots: f3Snapshots,
        takeItemListId: null,
        takeItems: [],
        approvalStatus: 'pending',
        approvalNote: '',
        approvalByRole: null,
        approvalByUid: null,
        approvalByName: null,
        approvalUpdatedAt: null,
        revisionSubmittedAt: null,
        submissionTargetId: null,
        submittedAt: s.submittedAt,
      })),
      ...f4Subs.map((s) => ({
        id: s.id,
        formId: form4Id,
        formTitle: form4Title,
        formOwnerId: uid,
        formOwnerName: userName,
        formVersion: 1,
        userId: s.userId,
        userName: s.userName,
        answers: s.answers,
        questionSnapshots: f4Snapshots,
        takeItemListId: null,
        takeItems: [],
        approvalStatus: 'approved',
        approvalNote: 'Siap direkap',
        approvalByRole: 'owner',
        approvalByUid: uid,
        approvalByName: userName,
        approvalUpdatedAt: s.submittedAt,
        revisionSubmittedAt: null,
        submissionTargetId: null,
        submittedAt: s.submittedAt,
      })),
    ])
    .onConflictDoNothing();

  if (isDefaultCreator) {
    await database
      .insert(schema.liveSheetShares)
      .values({
        formId: form1Id,
        ownerId: uid,
        activeShareToken: 'dummy_share_token_forbuz_2026',
        clientShareToken: 'dummy_client_token_forbuz_2026',
        partnerShareToken: 'dummy_partner_token_forbuz_2026',
        formTitle: form1Title,
        active: true,
        clientActive: true,
        partnerActive: true,
        accessMode: 'public',
        createdAt: daysAgo(5),
        updatedAt: now,
      })
      .onConflictDoNothing();
  }

  // Owned Recap 1: Response-based with Approval + Multi-team + Mixed Payment Statuses + Shares
  const recap1Title = 'Rekap Campaign Q4 — Konten & Approval (Dummy)';
  const recap1Submissions = f1Subs.map((s) => ({
    submissionId: s.id,
    formId: form1Id,
    formTitle: form1Title,
    userId: s.userId,
    userName: s.userName,
    submittedAt: s.submittedAt.toISOString(),
    answers: s.answers,
    approvalStatus: s.approvalStatus,
    approvalNote: s.approvalNote,
    approvalByRole: s.approvalByRole,
    approvalByName: s.approvalByName,
    questionSnapshots: f1Snapshots,
    takeItems: s.takeItems,
  }));

  const recap1RowFees = {
    'budi santoso': 150000,
    'sinta wijaya': 160000,
    'andi saputra': 140000,
    'citra lestari': 140000,
  };
  const recap1RowCounts = {
    'budi santoso': 2,
    'sinta wijaya': 2,
    'andi saputra': 1,
    'citra lestari': 1,
  };
  const recap1RowUserIds = {
    'budi santoso': MEMBER_UID,
    'sinta wijaya': PIC_UID,
    'andi saputra': 'dummy_member_04',
    'citra lestari': 'dummy_member_05',
  };

  // Owned Recap 2: Quota-based (2 forms, 20 total quota, 6 responses)
  const recap2Id = `${prefix}_recap_02`;
  const recap2Title = 'Rekap Kuota Event & Reels (Dummy)';
  const recap2Submissions = [
    ...f2Subs.map((s) => ({
      submissionId: s.id,
      formId: form2Id,
      formTitle: form2Title,
      userId: s.userId,
      userName: s.userName,
      submittedAt: s.submittedAt.toISOString(),
      answers: s.answers,
      questionSnapshots: f2Snapshots,
      takeItems: [],
    })),
    ...f3Subs.map((s) => ({
      submissionId: s.id,
      formId: form3Id,
      formTitle: form3Title,
      userId: s.userId,
      userName: s.userName,
      submittedAt: s.submittedAt.toISOString(),
      answers: s.answers,
      questionSnapshots: f3Snapshots,
      takeItems: [],
    })),
  ];

  const form2Key = form2Title.toLowerCase();
  const form3Key = form3Title.toLowerCase();
  const recap2FormFees = {
    [form2Key]: 180000,
    [form3Key]: 150000,
  };
  const recap2FormCounts = {
    [form2Key]: 12,
    [form3Key]: 8,
  };

  // External Parent Recap owned by Nadia Kusuma -> shared incoming to targetUser
  const extRecap1Id = `${prefix}_ext_recap_01`;
  const extRecap1Title = 'Rekap Kolaborasi Brand Skincare (Dari Partner)';
  const extFormId = `${prefix}_ext_form_01`;
  const extFormTitle = 'Laporan Konten Kolaborasi Skincare';
  const extQ1 = `${prefix}_ext_q_01`;
  const extQ2 = `${prefix}_ext_q_02`;
  const extSnapshots = [
    { id: extQ1, title: 'Link Konten Skincare', type: 'short_text', order: 0 },
    { id: extQ2, title: 'Tim Pelaksana', type: 'choice_team', order: 1 },
  ];
  const extTeamAnswer = {
    connectionId: `${PARTNER_UID}_${uid}`,
    memberId: uid,
    teamName: `Tim ${userName}`,
  };
  const extSubmissions = [
    {
      submissionId: `${prefix}_ext_sub_01`,
      formId: extFormId,
      formTitle: extFormTitle,
      userId: MEMBER_UID,
      userName: 'Budi Santoso',
      submittedAt: daysAgo(3).toISOString(),
      answers: {
        [extQ1]: 'https://instagram.com/reel/skincare-budi-1',
        [extQ2]: extTeamAnswer,
      },
      questionSnapshots: extSnapshots,
      takeItems: [],
    },
    {
      submissionId: `${prefix}_ext_sub_02`,
      formId: extFormId,
      formTitle: extFormTitle,
      userId: MEMBER_UID,
      userName: 'Budi Santoso',
      submittedAt: daysAgo(2).toISOString(),
      answers: {
        [extQ1]: 'https://instagram.com/reel/skincare-budi-2',
        [extQ2]: extTeamAnswer,
      },
      questionSnapshots: extSnapshots,
      takeItems: [],
    },
    {
      submissionId: `${prefix}_ext_sub_03`,
      formId: extFormId,
      formTitle: extFormTitle,
      userId: 'dummy_member_06',
      userName: 'Dimas Pratama',
      submittedAt: daysAgo(2).toISOString(),
      answers: {
        [extQ1]: 'https://www.tiktok.com/@dimas/video/skincare-1',
        [extQ2]: extTeamAnswer,
      },
      questionSnapshots: extSnapshots,
      takeItems: [],
    },
    {
      submissionId: `${prefix}_ext_sub_04`,
      formId: extFormId,
      formTitle: extFormTitle,
      userId: 'dummy_member_06',
      userName: 'Dimas Pratama',
      submittedAt: daysAgo(1).toISOString(),
      answers: {
        [extQ1]: 'https://www.tiktok.com/@dimas/video/skincare-2',
        [extQ2]: extTeamAnswer,
      },
      questionSnapshots: extSnapshots,
      takeItems: [],
    },
  ];

  // Second External Parent Recap (pending confirmation so user can test Terima / Tolak)
  const extRecap2Id = `${prefix}_ext_recap_02`;
  const extRecap2Title = 'Rekap Undangan Baru — Campaign Akhir Pekan';
  const extForm2Id = `${prefix}_ext_form_02`;
  const extForm2Title = 'Laporan Konten Akhir Pekan';
  const ext2Submissions = [
    {
      submissionId: `${prefix}_ext2_sub_01`,
      formId: extForm2Id,
      formTitle: extForm2Title,
      userId: uid,
      userName,
      submittedAt: daysAgo(1).toISOString(),
      answers: {
        [`${prefix}_ext2_q1`]: 'https://instagram.com/reel/weekend-promo-01',
      },
      questionSnapshots: [
        { id: `${prefix}_ext2_q1`, title: 'Link Konten', type: 'short_text', order: 0 },
      ],
      takeItems: [],
    },
    {
      submissionId: `${prefix}_ext2_sub_02`,
      formId: extForm2Id,
      formTitle: extForm2Title,
      userId: uid,
      userName,
      submittedAt: daysAgo(1).toISOString(),
      answers: {
        [`${prefix}_ext2_q1`]: 'https://instagram.com/reel/weekend-promo-02',
      },
      questionSnapshots: [
        { id: `${prefix}_ext2_q1`, title: 'Link Konten', type: 'short_text', order: 0 },
      ],
      takeItems: [],
    },
  ];

  await database
    .insert(schema.recaps)
    .values([
      {
        id: recap1Id,
        ownerId: uid,
        ownerName: userName,
        title: recap1Title,
        selectedFormIds: [form1Id],
        summaryData: {
          recapBasis: 'responses',
          hasApprovement: true,
          approvalFilter: 'all',
          totalForms: 1,
          totalSubmissions: recap1Submissions.length,
          submissionsByForm: {
            [form1Id]: {
              formTitle: form1Title,
              count: recap1Submissions.length,
              quota: 50,
            },
          },
          submissions: recap1Submissions,
        },
        feeConfig: {
          baseFee: 225000,
          baseFeeLocked: true,
          defaultFee: 0,
          groupBy: '__userName__',
          rowFees: recap1RowFees,
          rowCounts: recap1RowCounts,
          rowUserIds: recap1RowUserIds,
          feesByGroup: {
            __userName__: recap1RowFees,
            __teamName__: {
              'partner agency demo': 150000,
              'tim kreator demo': 150000,
            },
          },
          rowCountsByGroup: {
            __userName__: recap1RowCounts,
            __teamName__: {
              'partner agency demo': 3,
              'tim kreator demo': 3,
            },
          },
          rowUserIdsByGroup: {
            __userName__: recap1RowUserIds,
            __teamName__: {
              'partner agency demo': PARTNER_UID,
              'tim kreator demo': PIC_UID,
            },
          },
          lockedRowsByGroup: {
            __userName__: Object.keys(recap1RowFees),
          },
        },
        paymentStatuses: {
          'budi santoso': {
            status: 'paid',
            note: 'Transfer Mandiri selesai',
            updatedAtMs: daysAgo(1).getTime(),
          },
          'sinta wijaya': {
            status: 'hold',
            note: 'Menunggu verifikasi 1 link tayang',
            updatedAtMs: daysAgo(1).getTime(),
          },
          'andi saputra': {
            status: 'issue',
            note: 'Konfirmasi ulang nomor rekening BRI',
            updatedAtMs: daysAgo(1).getTime(),
          },
        },
        createdAt: daysAgo(3),
        updatedAt: now,
      },
      {
        id: recap2Id,
        ownerId: uid,
        ownerName: userName,
        title: recap2Title,
        selectedFormIds: [form2Id, form3Id],
        summaryData: {
          recapBasis: 'quota',
          totalQuota: 20,
          totalForms: 2,
          totalSubmissions: recap2Submissions.length,
          submissionsByForm: {
            [form2Id]: {
              formTitle: form2Title,
              count: f2Subs.length,
              quota: 12,
            },
            [form3Id]: {
              formTitle: form3Title,
              count: f3Subs.length,
              quota: 8,
            },
          },
          submissions: recap2Submissions,
        },
        feeConfig: {
          baseFee: 250000,
          baseFeeLocked: true,
          defaultFee: 0,
          groupBy: '__formTitle__',
          rowFees: recap2FormFees,
          rowCounts: recap2FormCounts,
          feesByGroup: {
            __formTitle__: recap2FormFees,
          },
          rowCountsByGroup: {
            __formTitle__: recap2FormCounts,
          },
          lockedRowsByGroup: {
            __formTitle__: Object.keys(recap2FormFees),
          },
        },
        paymentStatuses: {
          [form2Key]: {
            status: 'paid',
            note: 'Pelunasan batch event selesai',
            updatedAtMs: daysAgo(1).getTime(),
          },
        },
        createdAt: daysAgo(2),
        updatedAt: now,
      },
      {
        id: extRecap1Id,
        ownerId: PARTNER_UID,
        ownerName: 'Nadia Kusuma',
        title: extRecap1Title,
        selectedFormIds: [extFormId],
        summaryData: {
          recapBasis: 'responses',
          totalForms: 1,
          totalSubmissions: extSubmissions.length,
          submissionsByForm: {
            [extFormId]: {
              formTitle: extFormTitle,
              count: extSubmissions.length,
            },
          },
          submissions: extSubmissions,
        },
        feeConfig: {
          baseFee: 240000,
          baseFeeLocked: true,
          defaultFee: 0,
          groupBy: '__teamName__',
          rowFees: {
            [`tim ${userName.toLowerCase()}`]: 180000,
          },
          feesByGroup: {
            __teamName__: {
              [`tim ${userName.toLowerCase()}`]: 180000,
            },
          },
          lockedRowsByGroup: {
            __teamName__: [`tim ${userName.toLowerCase()}`],
          },
        },
        paymentStatuses: null,
        createdAt: daysAgo(2),
        updatedAt: now,
      },
      {
        id: extRecap2Id,
        ownerId: 'dummy_partner_05',
        ownerName: 'Dewi Kartika',
        title: extRecap2Title,
        selectedFormIds: [extForm2Id],
        summaryData: {
          recapBasis: 'responses',
          totalForms: 1,
          totalSubmissions: ext2Submissions.length,
          submissionsByForm: {
            [extForm2Id]: {
              formTitle: extForm2Title,
              count: ext2Submissions.length,
            },
          },
          submissions: ext2Submissions,
        },
        feeConfig: {
          baseFee: 200000,
          baseFeeLocked: true,
          defaultFee: 0,
          groupBy: '__userName__',
          rowFees: { [userName.toLowerCase()]: 160000 },
          feesByGroup: { __userName__: { [userName.toLowerCase()]: 160000 } },
        },
        paymentStatuses: null,
        createdAt: daysAgo(1),
        updatedAt: now,
      },
    ])
    .onConflictDoNothing();

  const ownedShare1Id = `${recap1Id}_${PARTNER_UID}`;
  const ownedShare2Id = `${recap1Id}_dummy_partner_05`;
  const incomingShare1Id = `${extRecap1Id}_${uid}`;
  const incomingShare2Id = `${extRecap2Id}_${uid}`;

  const extPartnerFees = {
    'budi santoso': 125000,
    'dimas pratama': 120000,
  };
  const extPartnerCounts = {
    'budi santoso': 2,
    'dimas pratama': 2,
  };
  const extPartnerUserIds = {
    'budi santoso': MEMBER_UID,
    'dimas pratama': 'dummy_member_06',
  };

  await database
    .insert(schema.recapShares)
    .values([
      // Owned Recap 1 shared to Nadia Kusuma (accepted)
      {
        shareId: ownedShare1Id,
        recapId: recap1Id,
        recapTitle: recap1Title,
        ownerId: uid,
        ownerName: userName,
        partnerId: PARTNER_UID,
        partnerName: 'Nadia Kusuma',
        connectionId: partnerConnId,
        totalForms: 1,
        totalSubmissions: 3,
        recapCreatedAt: daysAgo(3),
        status: 'accepted',
        feeConfig: {
          baseFee: 150000,
          baseFeeLocked: true,
          partnerSubmitted: true,
          defaultFee: 0,
          groupBy: '__userName__',
          rowFees: { 'budi santoso': 110000, 'andi saputra': 100000 },
          rowCounts: { 'budi santoso': 2, 'andi saputra': 1 },
          feesByGroup: {
            __userName__: { 'budi santoso': 110000, 'andi saputra': 100000 },
          },
          rowCountsByGroup: {
            __userName__: { 'budi santoso': 2, 'andi saputra': 1 },
          },
          lockedRowsByGroup: {
            __userName__: ['budi santoso', 'andi saputra'],
          },
        },
        paymentStatuses: {
          'budi santoso': {
            status: 'paid',
            note: 'Sudah diselesaikan partner',
            updatedAtMs: daysAgo(1).getTime(),
          },
        },
        createdAt: daysAgo(2),
        updatedAt: daysAgo(1),
      },
      // Owned Recap 1 shared to Dewi Kartika (pending)
      {
        shareId: ownedShare2Id,
        recapId: recap1Id,
        recapTitle: recap1Title,
        ownerId: uid,
        ownerName: userName,
        partnerId: 'dummy_partner_05',
        partnerName: 'Dewi Kartika',
        connectionId: `${uid}_dummy_partner_05`,
        totalForms: 1,
        totalSubmissions: 0,
        recapCreatedAt: daysAgo(3),
        status: 'pending',
        feeConfig: {
          defaultFee: 0,
          rowFees: {},
        },
        paymentStatuses: null,
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
      // Incoming accepted share from Nadia Kusuma -> targetUser (shows in Rekap Dibagikan, Pembayaran Rekap Dibagikan & Pendapatan Saya)
      {
        shareId: incomingShare1Id,
        recapId: extRecap1Id,
        recapTitle: extRecap1Title,
        ownerId: PARTNER_UID,
        ownerName: 'Nadia Kusuma',
        partnerId: uid,
        partnerName: userName,
        connectionId: `${PARTNER_UID}_${uid}`,
        totalForms: 1,
        totalSubmissions: extSubmissions.length,
        recapCreatedAt: daysAgo(2),
        status: 'accepted',
        feeConfig: {
          baseFee: 180000,
          baseFeeLocked: true,
          partnerSubmitted: true,
          defaultFee: 0,
          groupBy: '__userName__',
          rowFees: extPartnerFees,
          rowCounts: extPartnerCounts,
          rowUserIds: extPartnerUserIds,
          feesByGroup: {
            __userName__: extPartnerFees,
          },
          rowCountsByGroup: {
            __userName__: extPartnerCounts,
          },
          rowUserIdsByGroup: {
            __userName__: extPartnerUserIds,
          },
          lockedRowsByGroup: {
            __userName__: Object.keys(extPartnerFees),
          },
        },
        paymentStatuses: {
          'budi santoso': {
            status: 'paid',
            note: 'Sudah ditransfer ke Mandiri',
            updatedAtMs: daysAgo(1).getTime(),
          },
        },
        createdAt: daysAgo(2),
        updatedAt: now,
      },
      // Incoming pending share from Dewi Kartika -> targetUser (shows in Konfirmasi Rekap Dibagikan)
      {
        shareId: incomingShare2Id,
        recapId: extRecap2Id,
        recapTitle: extRecap2Title,
        ownerId: 'dummy_partner_05',
        ownerName: 'Dewi Kartika',
        partnerId: uid,
        partnerName: userName,
        connectionId: `dummy_partner_05_${uid}`,
        totalForms: 1,
        totalSubmissions: ext2Submissions.length,
        recapCreatedAt: daysAgo(1),
        status: 'pending',
        feeConfig: {
          baseFee: 160000,
          baseFeeLocked: true,
          defaultFee: 0,
          rowFees: {},
        },
        paymentStatuses: null,
        createdAt: daysAgo(1),
        updatedAt: daysAgo(1),
      },
    ])
    .onConflictDoNothing();

  // Exact ledger IDs expected by takeItemsAndRecaps.ts: `owner:<recapId>` and `partner:<shareId>`
  await database
    .insert(schema.earningsLedger)
    .values([
      {
        id: `owner:${recap1Id}`,
        userId: uid,
        role: 'owner',
        sourceId: recap1Id,
        sourceTitle: recap1Title,
        amount: 450000,
        isRecapDeleted: false,
        createdAt: daysAgo(3),
        updatedAt: now,
      },
      {
        id: `owner:${recap2Id}`,
        userId: uid,
        role: 'owner',
        sourceId: recap2Id,
        sourceTitle: recap2Title,
        amount: 1640000,
        isRecapDeleted: false,
        createdAt: daysAgo(2),
        updatedAt: now,
      },
      {
        id: `partner:${incomingShare1Id}`,
        userId: uid,
        role: 'partner',
        sourceId: extRecap1Id,
        sourceTitle: extRecap1Title,
        amount: 230000,
        isRecapDeleted: false,
        createdAt: daysAgo(2),
        updatedAt: now,
      },
    ])
    .onConflictDoNothing();

  return { seeded: true };
}

export async function seedDummyDatabaseIfEmpty(
  db: NodePgDatabase<typeof schema>,
): Promise<boolean> {
  const existingUsers = await db
    .select({ uid: schema.users.uid })
    .from(schema.users)
    .limit(1);

  if (existingUsers.length > 0) {
    return false;
  }

  const now = new Date();
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const daysAhead = (days: number) => new Date(now.getTime() + days * 86_400_000);

  await ensureDummySupportingAccounts(db);

  const takeListId = 'dummy_list_01';
  const takeListTitle = 'Daftar Slot Konten Campaign Desember';
  await db.insert(schema.takeItemLists).values({
    id: takeListId,
    title: takeListTitle,
    description: 'Pilih slot topik konten sebelum mengisi formulir pelaporan.',
    ownerId: CREATOR_UID,
    ownerName: 'Raka Pratama (Demo)',
    reservationDurationMinutes: 30,
    createdAt: daysAgo(10),
    updatedAt: now,
  });

  await seedRecapAndFinanceDummyForUserDb(
    db,
    { uid: CREATOR_UID, name: 'Raka Pratama (Demo)', email: 'demo@forbuz.local' },
    { takeListId, takeListTitle },
  );

  const form1Id = 'dummy_form_01';
  const sub1Id = 'dummy_sub_01';
  const sub2Id = 'dummy_sub_03';

  await db.insert(schema.takeItems).values([
    {
      id: 'dummy_item_01',
      listId: takeListId,
      label: 'Slot #01 - Unboxing Produk Utama',
      status: 'claimed',
      takenBy: MEMBER_UID,
      takenByName: 'Budi Santoso',
      takenUntil: null,
      submissionId: sub1Id,
      claimedAt: daysAgo(2),
      order: 0,
      createdAt: daysAgo(10),
      updatedAt: daysAgo(2),
    },
    {
      id: 'dummy_item_02',
      listId: takeListId,
      label: 'Slot #02 - Tutorial Pemakaian Harian',
      status: 'claimed',
      takenBy: PIC_UID,
      takenByName: 'Sinta Wijaya',
      takenUntil: null,
      submissionId: sub2Id,
      claimedAt: daysAgo(1),
      order: 1,
      createdAt: daysAgo(10),
      updatedAt: daysAgo(1),
    },
    {
      id: 'dummy_item_03',
      listId: takeListId,
      label: 'Slot #03 - Review Sebelum & Sesudah',
      status: 'reserved',
      takenBy: MEMBER_UID,
      takenByName: 'Budi Santoso',
      takenUntil: new Date(now.getTime() + 25 * 60_000),
      submissionId: null,
      claimedAt: null,
      order: 2,
      createdAt: daysAgo(10),
      updatedAt: now,
    },
    {
      id: 'dummy_item_04',
      listId: takeListId,
      label: 'Slot #04 - Rekomendasi Paket Bundling',
      status: 'available',
      takenBy: null,
      takenByName: null,
      takenUntil: null,
      submissionId: null,
      claimedAt: null,
      order: 3,
      createdAt: daysAgo(10),
      updatedAt: daysAgo(10),
    },
    {
      id: 'dummy_item_05',
      listId: takeListId,
      label: 'Slot #05 - Q&A Fitur Unggulan',
      status: 'available',
      takenBy: null,
      takenByName: null,
      takenUntil: null,
      submissionId: null,
      claimedAt: null,
      order: 4,
      createdAt: daysAgo(10),
      updatedAt: daysAgo(10),
    },
  ]);

  await db.insert(schema.submissionTargets).values([
    {
      id: 'dummy_target_01',
      formId: form1Id,
      userId: MEMBER_UID,
      userName: 'Budi Santoso',
      targetQuantity: 2,
      completedQuantity: 2,
      deadlineAt: daysAhead(14),
      status: 'completed',
      wasEverOverdue: false,
      history: [
        {
          at: daysAgo(4).toISOString(),
          action: 'created',
          targetQuantity: 2,
          deadlineAt: daysAhead(14).toISOString(),
        },
        {
          at: daysAgo(2).toISOString(),
          action: 'completed',
          targetQuantity: 2,
        },
      ],
      completedAt: daysAgo(2),
      cancelledAt: null,
      createdAt: daysAgo(4),
      updatedAt: daysAgo(2),
    },
    {
      id: 'dummy_target_02',
      formId: form1Id,
      userId: PIC_UID,
      userName: 'Sinta Wijaya',
      targetQuantity: 2,
      completedQuantity: 2,
      deadlineAt: daysAhead(14),
      status: 'completed',
      wasEverOverdue: false,
      history: [
        {
          at: daysAgo(3).toISOString(),
          action: 'created',
          targetQuantity: 2,
          deadlineAt: daysAhead(14).toISOString(),
        },
        {
          at: daysAgo(1).toISOString(),
          action: 'completed',
          targetQuantity: 2,
        },
      ],
      completedAt: daysAgo(1),
      cancelledAt: null,
      createdAt: daysAgo(3),
      updatedAt: daysAgo(1),
    },
  ]);

  await db.insert(schema.formTemplates).values({
    id: 'dummy_tpl_01',
    ownerId: CREATOR_UID,
    ownerName: 'Raka Pratama (Demo)',
    name: 'Template Laporan Konten Campaign',
    description: 'Template standar untuk pengumpulan tautan konten tayang dan akun media sosial tim.',
    sourceFormId: form1Id,
    sourceFormStatus: 'Published',
    settings: {
      responseLimit: 50,
      takeItemListId: null,
      takeItemListTitle: null,
      fee: 150000,
      approvementEnabled: true,
      approvementRoles: ['owner', 'partner'],
      submissionTargetEnabled: false,
      submissionTargetDescription: '',
      submissionTargetDeadlineEnabled: false,
      submissionTargetDeadlineMode: 'respondent',
      bannerUrl: '',
    },
    questions: [
      {
        type: 'short_text',
        title: 'Tautan Konten Tayang',
        description: 'Masukkan URL postingan Reels / TikTok yang sudah dipublikasikan.',
        required: true,
        order: 0,
      },
      {
        type: 'choice',
        title: 'Format Konten',
        description: 'Pilih format konten yang dikirim.',
        required: true,
        order: 1,
        choiceSettings: {
          allowMultiple: false,
          options: ['Video Pendek (Reels/TikTok)', 'Carousel / Feed', 'Story'],
        },
      },
      {
        type: 'social_media',
        title: 'Akun Media Sosial Pengunggah',
        description: 'Pilih akun Instagram atau TikTok yang digunakan.',
        required: true,
        order: 2,
        socialMediaSettings: {
          platforms: ['Instagram', 'Tiktok'],
          allowManual: true,
        },
      },
    ],
    usageCount: 1,
    createdAt: daysAgo(5),
    updatedAt: daysAgo(1),
  });

  await db.insert(schema.notifications).values([
    {
      id: 'dummy_notif_01',
      userId: CREATOR_UID,
      category: 'submission',
      eventKey: `sub:${sub2Id}`,
      title: 'Respons Baru (Dummy)',
      message: 'Sinta Wijaya mengirim respons pada Laporan Konten Campaign Q4 (Dummy).',
      link: `/forms/${form1Id}/sheet`,
      isRead: false,
      createdAt: daysAgo(1),
    },
  ]);

  return true;
}
