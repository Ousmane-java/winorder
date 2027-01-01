/**
 * Vérifications des contrats Winorder ↔ snack (base LOCALE).
 * Lancer : npx tsx --conditions=react-server --env-file=.env.local scripts/check-contracts.ts
 * Crée un snack et des contrats de test, puis les supprime.
 */
import './local-only';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/supabase/database.types';
import { contractToDocx } from '../src/lib/contracts/docx';
import { applyTerms, deleteDraft, getContract, prefill, saveContract, setContractStatus, signedFileType, prepareSignedUpload, confirmSignedUpload } from '../src/lib/contracts/service';
import { buildDocument } from '../src/lib/contracts/template';
import { addMonths, missingFields } from '../src/lib/contracts/types';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, opts);
const anon = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, opts);

let passed = 0;
const ok = (name: string) => {
  console.log(`  ✓ ${name}`);
  passed++;
};
const SLUG = 'check-contrat';
const made: string[] = [];

async function main() {
  console.log('Contrats');
  assert.deepEqual([addMonths('2027-01-31', 1), addMonths('2027-03-15', 12), addMonths('2026-12-01', 1)], ['2027-02-28', '2028-03-15', '2027-01-01']);
  ok('calcul des échéances, fins de mois comprises');

  await admin.from('tenants').delete().eq('slug', SLUG);
  const { data: tenant, error } = await admin.from('tenants').insert({ slug: SLUG, name: 'Restaurant du Contrat', address: '1 rue du Test, 75001 Paris' }).select('id').single();
  assert.ok(!error, error?.message);
  const tenantId = tenant!.id;
  try {
    const pre = await prefill(admin, SLUG, '2027-01-15');
    assert.equal(pre.tenantId, tenantId);
    assert.deepEqual([pre.data.client.tradeName, pre.data.client.address, pre.data.terms.feeFixedCents, pre.data.terms.startDate], ['Restaurant du Contrat', '1 rue du Test, 75001 Paris', 50, '2027-01-15']);
    assert.ok(missingFields(pre.data).some((m) => m.includes('SIRET')));
    ok('pré-rempli avec ce que Winorder sait du restaurant, et ce qui manque est signalé');

    const data = { ...pre.data, terms: { ...pre.data.terms, monthlyCents: 2900, freeMonths: 1, durationMonths: 12, specialClauses: 'Clause <test> & « particulière »' } };
    const doc = buildDocument(data);
    const all = JSON.stringify(doc).replace(/\u00a0/g, ' ');
    for (const expected of ['29,00 € HT', '0,50 € par commande', '15 février 2027', 'article 28', 'Restaurant du Contrat']) {
      assert.ok(all.toLowerCase().includes(expected.toLowerCase()), `le contrat mentionne « ${expected} »`);
    }
    assert.ok(buildDocument({ ...data, provider: { ...data.provider, vatMode: 'franchise' } }).articles.some((a) => JSON.stringify(a).includes('293 B')));
    ok('le texte reprend les prix, la commission, les dates, le RGPD et la mention de TVA');

    const docx = contractToDocx(doc, 'WO-TEST-0001');
    const dir = mkdtempSync(join(tmpdir(), 'contrat-'));
    try {
      const file = join(dir, 'contrat.docx');
      writeFileSync(file, docx);
      execFileSync('unzip', ['-tq', file]);
      // macOS sait lire le Word : le texte doit en ressortir intact (les autres systèmes sautent ce contrôle)
      if (process.platform === 'darwin') {
        const read = execFileSync('textutil', ['-convert', 'txt', '-stdout', file]).toString().replace(/\u00a0/g, ' ');
        for (const expected of ['Contrat n° WO-TEST-0001', 'Restaurant du Contrat', 'Clause <test> & « particulière »', 'Lu et approuvé']) assert.ok(read.includes(expected), `Word : « ${expected} »`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    ok('fichier Word valide, caractères spéciaux compris');

    const saved = await saveContract(admin, { tenantId, data }, 'test@local');
    assert.ok(saved.ok, saved.ok ? '' : saved.error);
    if (!saved.ok) return;
    made.push(saved.id);
    assert.match(saved.number, /^WO-\d{4}-\d{4}$/);
    const second = await saveContract(admin, { tenantId, data }, 'test@local');
    assert.ok(second.ok);
    if (second.ok) {
      made.push(second.id);
      assert.notEqual(second.number, saved.number);
      assert.ok((await deleteDraft(admin, second.id)).ok);
    }
    ok('chaque contrat a son numéro ; un brouillon se modifie et se supprime');

    assert.equal((await prepareSignedUpload(admin, saved.id, 'application/pdf', 100)).ok, false);
    assert.equal((await setContractStatus(admin, saved.id, 'terminated', { reason: 'x' })).ok, false);
    assert.ok((await setContractStatus(admin, saved.id, 'sent')).ok);
    assert.equal((await saveContract(admin, { id: saved.id, tenantId, data }, null)).ok, false);
    const tamper = await admin.from('contracts').update({ data: {} }).eq('id', saved.id);
    const back = await admin.from('contracts').update({ status: 'draft' }).eq('id', saved.id);
    assert.ok(tamper.error && back.error);
    assert.equal((await deleteDraft(admin, saved.id)).ok, false);
    ok('une fois envoyé, le contrat est figé : ni modification, ni retour au brouillon, ni suppression');

    assert.equal(signedFileType(new TextEncoder().encode('<html>')), null);
    // comme le navigateur : autorisation du serveur, puis envoi direct au stockage avec la clé publique
    const send = async (text: string) => {
      const ticket = await prepareSignedUpload(admin, saved.id, 'application/pdf', text.length);
      if (!ticket.ok) throw new Error(ticket.error);
      const sent = await anon.storage.from('contracts').uploadToSignedUrl(ticket.path, ticket.token, new TextEncoder().encode(text), { contentType: 'application/pdf' });
      assert.equal(sent.error, null);
      return ticket.path;
    };
    assert.equal((await prepareSignedUpload(admin, saved.id, 'text/html', 100)).ok, false);
    assert.equal((await prepareSignedUpload(admin, saved.id, 'application/pdf', 9 * 1024 * 1024)).ok, false);
    const fake = await send('<html>pas un pdf</html>');
    assert.equal((await confirmSignedUpload(admin, saved.id, fake)).ok, false);
    assert.ok((await admin.storage.from('contracts').download(fake)).error, 'un faux PDF est supprimé');
    assert.equal((await confirmSignedUpload(admin, saved.id, 'autre/1.pdf')).ok, false);
    // plus de 4,5 Mo : accepté, car le fichier ne passe plus par le serveur du site
    assert.ok((await confirmSignedUpload(admin, saved.id, await send('%PDF-1.4\n' + 'x'.repeat(6 * 1024 * 1024)))).ok);
    const path = (await getContract(admin, saved.id))!.signedFile!;
    assert.ok((await anon.storage.from('contracts').download(path)).error);
    assert.equal((await anon.from('contracts').select('id')).data?.length ?? 0, 0);
    await admin.storage.from('contracts').remove([path]);
    ok('exemplaire signé : seuls PDF et photos acceptés, rangés dans un espace privé ; un visiteur ne voit rien');

    const signed = await setContractStatus(admin, saved.id, 'signed', { date: '2027-01-20' });
    assert.ok(signed.ok);
    if (signed.ok) assert.ok((await applyTerms(admin, signed.contract)).ok);
    const billing = (await admin.from('tenant_billing').select('*').eq('tenant_id', tenantId).single()).data!;
    assert.deepEqual([billing.monthly_cents, billing.status, billing.next_billing_at, billing.contract_end], [2900, 'trial', '2027-02-15', '2028-01-15']);
    const pay = (await admin.from('tenant_payments').select('platform_fee_fixed_cents').eq('tenant_id', tenantId).single()).data!;
    assert.equal(pay.platform_fee_fixed_cents, 50);
    ok('signé : abonnement, échéances et commission reportés sur le restaurant');

    await admin.from('tenants').delete().eq('id', tenantId);
    assert.equal((await getContract(admin, saved.id))?.tenantId, null);
    ok('restaurant supprimé : son contrat reste archivé');
  } finally {
    if (made.length) await admin.from('contracts').delete().in('id', made);
    await admin.from('tenants').delete().eq('slug', SLUG);
  }
  console.log(`\n${passed} vérifications réussies.`);
}

main().catch((e) => {
  console.error('\nÉCHEC :', e instanceof Error ? e.message : e);
  process.exit(1);
});
