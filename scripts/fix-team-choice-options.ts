import 'dotenv/config';
import process from 'node:process';
import { eq } from 'drizzle-orm';
import { createPool, db } from '../src/db/index.ts';
import { formQuestions, forms, teamConnections } from '../src/db/schema.ts';
import type { TeamChoiceOption, TeamChoiceSettings } from '../src/types/form.ts';

function parseArgs(argv: string[]) {
  return {
    apply: argv.includes('--apply'),
    pruneInactive: argv.includes('--prune-inactive'),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  console.log(
    args.apply
      ? '=== MODE: APPLY (memperbarui form_questions di PostgreSQL) ==='
      : '=== MODE: DRY-RUN (simulasi tanpa menyimpan perubahan) ===',
  );

  const [allForms, allTeamQuestions, allConnections] = await Promise.all([
    db.select({ id: forms.id, ownerId: forms.ownerId, title: forms.title }).from(forms),
    db
      .select()
      .from(formQuestions)
      .where(eq(formQuestions.type, 'choice_team')),
    db.select().from(teamConnections),
  ]);

  const formById = new Map(allForms.map((f) => [f.id, f]));
  const connsByInviter = new Map<string, typeof allConnections>();
  for (const conn of allConnections) {
    const list = connsByInviter.get(conn.inviterId) ?? [];
    list.push(conn);
    connsByInviter.set(conn.inviterId, list);
  }

  let questionsChecked = 0;
  let questionsToFix = 0;
  let optionsRemoved = 0;

  for (const q of allTeamQuestions) {
    questionsChecked += 1;
    const form = formById.get(q.formId);
    if (!form) continue;

    const settings = q.teamChoiceSettings as TeamChoiceSettings | null;
    const currentTeams = Array.isArray(settings?.teams) ? settings.teams : [];
    if (currentTeams.length === 0) continue;

    const selfConnId = `self_${form.ownerId}`;
    const ownerConns = connsByInviter.get(form.ownerId) ?? [];

    const activePartnerConnIds = new Set(
      ownerConns
        .filter((c) => c.status === 'active' && c.relationType === 'partner')
        .map((c) => c.connectionId),
    );
    const memberConnIds = new Set(
      ownerConns
        .filter((c) => c.relationType === 'member')
        .map((c) => c.connectionId),
    );
    const memberUserIds = new Set(
      ownerConns
        .filter((c) => c.relationType === 'member')
        .map((c) => c.memberId),
    );

    const isXlsxImported = q.id.startsWith('xlsx_q_');
    const seenConnIds = new Set<string>();
    const filteredTeams: TeamChoiceOption[] = [];

    for (const opt of currentTeams) {
      if (!opt || typeof opt.connectionId !== 'string') continue;
      if (seenConnIds.has(opt.connectionId)) continue;

      const isSelf = opt.connectionId === selfConnId;
      const isActivePartner = activePartnerConnIds.has(opt.connectionId);
      const isMember =
        memberConnIds.has(opt.connectionId) ||
        (!isSelf && !isActivePartner && memberUserIds.has(opt.memberId));

      if (isMember) {
        continue;
      }
      if ((isXlsxImported || args.pruneInactive) && !isSelf && !isActivePartner) {
        continue;
      }

      seenConnIds.add(opt.connectionId);
      filteredTeams.push(opt);
    }

    if (filteredTeams.length !== currentTeams.length) {
      questionsToFix += 1;
      const removedHere = currentTeams.length - filteredTeams.length;
      optionsRemoved += removedHere;
      console.log(
        `  - [${form.title}] pertanyaan "${q.title}" (${q.id}): ${currentTeams.length} -> ${filteredTeams.length} opsi (-${removedHere})`,
      );

      if (args.apply) {
        await db
          .update(formQuestions)
          .set({
            teamChoiceSettings: {
              teams: filteredTeams,
              allowOther: settings?.allowOther !== false,
            },
            updatedAt: new Date(),
          })
          .where(eq(formQuestions.id, q.id));
      }
    }
  }

  await createPool().end();

  console.log('\nRingkasan:');
  console.table({
    questionsChecked,
    questionsToFix,
    optionsRemoved,
  });

  if (!args.apply && questionsToFix > 0) {
    console.log(
      '\nCatatan: Ini baru DRY-RUN. Jalankan ulang dengan --apply untuk menyimpan perbaikan.',
    );
  } else if (args.apply) {
    console.log('\nPerbaikan pilihan tim selesai disimpan!');
  }
}

main().catch((err) => {
  console.error('Perbaikan gagal:', err);
  process.exit(1);
});
