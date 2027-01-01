import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { retentionDays } from '@/lib/legal/platform';
import { LEGAL } from '@/lib/marketing/legal';
import { savePaymentSettings } from '@/lib/payments/settings';
import type { Database, Json } from '@/lib/supabase/database.types';
import { buildDocument, type ContractDocument } from './template';
import { NEXT_STATUS, addMonths, companySchema, contractSchema, partySchema, type Company, type ContractData, type ContractStatus } from './types';

type Db = SupabaseClient<Database>;
type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });

export const BUCKET = 'contracts';
export const MAX_SIGNED_BYTES = 8 * 1024 * 1024;

export type Contract = {
  id: string;
  number: string;
  tenantId: string | null;
  clientName: string;
  status: ContractStatus;
  data: ContractData;
  document: ContractDocument;
  createdAt: string;
  sentAt: string | null;
  signedOn: string | null;
  endedOn: string | null;
  endReason: string | null;
  signedFile: string | null;
};

type Row = Database['public']['Tables']['contracts']['Row'];
const toContract = (r: Row): Contract => ({
  id: r.id,
  number: r.number,
  tenantId: r.tenant_id,
  clientName: r.client_name,
  status: r.status as ContractStatus,
  data: r.data as unknown as ContractData,
  document: r.document as unknown as ContractDocument,
  createdAt: r.created_at,
  sentAt: r.sent_at,
  signedOn: r.signed_on,
  endedOn: r.ended_on,
  endReason: r.end_reason,
  signedFile: r.signed_file,
});

export async function listContracts(db: Db): Promise<Contract[]> {
  const { data } = await db.from('contracts').select('*').order('created_at', { ascending: false }).limit(500);
  return (data ?? []).map(toContract);
}

export async function getContract(db: Db, id: string): Promise<Contract | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await db.from('contracts').select('*').eq('id', id).maybeSingle();
  return data ? toContract(data) : null;
}

/** Les informations de Winorder : ce qui a été enregistré, complété par la fiche publique du site. */
export async function getCompany(db: Db): Promise<Company> {
  const { data } = await db.from('platform_company').select('data').eq('id', true).maybeSingle();
  const saved = companySchema.safeParse(data?.data ?? {});
  if (data && saved.success) return saved.data;
  return companySchema.parse({
    companyName: LEGAL.company,
    tradeName: 'Winorder',
    legalForm: LEGAL.legalForm ?? '',
    capital: LEGAL.capital ?? '',
    registration: LEGAL.registration ?? '',
    vatNumber: LEGAL.vat ?? '',
    address: LEGAL.address ?? '',
    email: LEGAL.contactEmail ?? '',
  });
}

export async function saveCompany(db: Db, input: unknown): Promise<{ ok: true } | Fail> {
  const parsed = companySchema.safeParse(input);
  if (!parsed.success) return fail('Vérifiez les champs : un texte est trop long ou un montant est invalide.');
  const { error } = await db.from('platform_company').upsert({ id: true, data: parsed.data as unknown as NonNullable<Json>, updated_at: new Date().toISOString() });
  return error ? fail('Enregistrement impossible.') : { ok: true };
}

/** Un contrat pré-rempli avec ce que Winorder sait déjà du snack : fiche légale, adresse, gérant, commission. */
export async function prefill(db: Db, slug: string | null, today: string): Promise<{ tenantId: string | null; data: ContractData }> {
  const company = await getCompany(db);
  const tenant = slug ? (await db.from('tenants').select('id, name, address, phone').eq('slug', slug).maybeSingle()).data : null;
  let client = partySchema.parse({});
  let feeFixedCents = 50;
  let feeBps = 0;
  if (tenant) {
    const [legal, pay, member] = await Promise.all([
      db.from('tenant_legal').select('*').eq('tenant_id', tenant.id).maybeSingle(),
      db.from('tenant_payments').select('platform_fee_fixed_cents, platform_fee_bps').eq('tenant_id', tenant.id).maybeSingle(),
      db.from('tenant_members').select('user_id').eq('tenant_id', tenant.id).eq('role', 'manager').limit(1).maybeSingle(),
    ]);
    const manager = member.data ? (await db.auth.admin.getUserById(member.data.user_id)).data.user?.email : '';
    const l = legal.data;
    client = partySchema.parse({
      companyName: l?.company_name || tenant.name,
      tradeName: tenant.name,
      legalForm: l?.legal_form ?? '',
      registration: l?.siret ?? '',
      vatNumber: l?.vat_number ?? '',
      address: l?.head_office_address || tenant.address || '',
      representative: l?.publication_director ?? '',
      role: l?.publication_director ? 'gérant(e)' : '',
      email: l?.contact_email || manager || '',
      phone: l?.phone || tenant.phone || '',
    });
    if (pay.data && (pay.data.platform_fee_fixed_cents > 0 || pay.data.platform_fee_bps > 0)) {
      feeFixedCents = pay.data.platform_fee_fixed_cents;
      feeBps = pay.data.platform_fee_bps;
    }
  }
  const d = company.defaults;
  return {
    tenantId: tenant?.id ?? null,
    data: {
      provider: company,
      client,
      terms: { startDate: today, ...d, marketingCents: 0, feeFixedCents, feeBps, specialClauses: '' },
    },
  };
}

/** Crée un contrat, ou met à jour un brouillon. Le texte complet est reconstruit puis enregistré. */
export async function saveContract(db: Db, input: { id?: string; tenantId: string | null; data: unknown }, by: string | null): Promise<{ ok: true; id: string; number: string } | Fail> {
  const parsed = contractSchema.safeParse(input.data);
  if (!parsed.success) return fail('Vérifiez les champs : une date ou un montant est invalide.');
  const data = parsed.data;
  if (!data.client.companyName) return fail('Indiquez au moins le nom du restaurant.');
  const row = {
    tenant_id: input.tenantId,
    client_name: data.client.tradeName || data.client.companyName,
    data: data as unknown as NonNullable<Json>,
    document: buildDocument(data, retentionDays()) as unknown as NonNullable<Json>,
    updated_at: new Date().toISOString(),
  };
  const res = input.id
    ? await db.from('contracts').update(row).eq('id', input.id).eq('status', 'draft').select('id, number').maybeSingle()
    : await db.from('contracts').insert({ ...row, created_by: by }).select('id, number').maybeSingle();
  if (res.error || !res.data) return fail(input.id ? 'Ce contrat n’est plus un brouillon : il ne peut plus être modifié.' : 'Enregistrement impossible.');
  return { ok: true, id: res.data.id, number: res.data.number };
}

export async function setContractStatus(db: Db, id: string, to: ContractStatus, extra: { date?: string; reason?: string } = {}): Promise<{ ok: true; contract: Contract } | Fail> {
  const current = await getContract(db, id);
  if (!current) return fail('Contrat introuvable.');
  if (!NEXT_STATUS[current.status].includes(to)) return fail('Ce changement d’état n’est pas possible.');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(extra.date ?? '') ? extra.date! : new Date().toISOString().slice(0, 10);
  if (to === 'terminated' && !extra.reason?.trim()) return fail('Indiquez le motif de la résiliation.');
  const { data, error } = await db
    .from('contracts')
    .update({
      status: to,
      updated_at: new Date().toISOString(),
      ...(to === 'sent' ? { sent_at: new Date().toISOString() } : {}),
      ...(to === 'signed' ? { signed_on: date } : {}),
      ...(to === 'terminated' || to === 'cancelled' ? { ended_on: date, end_reason: extra.reason?.trim().slice(0, 500) || null } : {}),
    })
    .eq('id', id)
    .eq('status', current.status)
    .select('*')
    .maybeSingle();
  return error || !data ? fail('Enregistrement impossible.') : { ok: true, contract: toContract(data) };
}

/** Reporte les conditions d'un contrat signé dans la facturation et la commission du snack. */
export async function applyTerms(db: Db, contract: Contract): Promise<{ ok: true } | Fail> {
  if (contract.status !== 'signed') return fail('Le contrat doit d’abord être signé.');
  if (!contract.tenantId) return fail('Ce contrat n’est rattaché à aucun restaurant.');
  const t = contract.data.terms;
  const billing = await db.from('tenant_billing').upsert(
    {
      tenant_id: contract.tenantId,
      plan: contract.number,
      status: t.freeMonths > 0 ? 'trial' : 'active',
      setup_cents: t.setupCents,
      monthly_cents: t.monthlyCents,
      marketing_monthly_cents: t.marketingCents,
      started_at: t.startDate,
      next_billing_at: addMonths(t.startDate, t.freeMonths),
      contract_end: t.durationMonths > 0 ? addMonths(t.startDate, t.durationMonths) : null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'tenant_id' },
  );
  if (billing.error) return fail('La facturation n’a pas pu être mise à jour.');
  const pay = await db.from('tenant_payments').select('stripe_account_id').eq('tenant_id', contract.tenantId).maybeSingle();
  const saved = await savePaymentSettings(db, contract.tenantId, { accountId: pay.data?.stripe_account_id ?? '', feeBps: t.feeBps, feeFixedCents: t.feeFixedCents });
  return saved.ok ? { ok: true } : saved;
}

export async function deleteDraft(db: Db, id: string): Promise<{ ok: true } | Fail> {
  const { data, error } = await db.from('contracts').delete().eq('id', id).eq('status', 'draft').select('id').maybeSingle();
  return error || !data ? fail('Seul un brouillon peut être supprimé.') : { ok: true };
}

/** Le type réel du fichier, lu dans ses premiers octets (jamais d'après son nom). */
export function signedFileType(bytes: Uint8Array): { ext: 'pdf' | 'jpg' | 'png'; mime: string } | null {
  const starts = (...head: number[]) => head.every((b, i) => bytes[i] === b);
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return { ext: 'pdf', mime: 'application/pdf' };
  if (starts(0xff, 0xd8, 0xff)) return { ext: 'jpg', mime: 'image/jpeg' };
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { ext: 'png', mime: 'image/png' };
  return null;
}

const SIGNED_EXT: Record<string, 'pdf' | 'jpg' | 'png'> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
const NOT_A_SCAN = 'Envoyez un PDF, ou une photo JPG ou PNG du contrat signé.';

async function awaitingSignedCopy(db: Db, id: string): Promise<{ ok: true } | Fail> {
  const contract = await getContract(db, id);
  if (!contract) return fail('Contrat introuvable.');
  if (contract.status === 'draft' || contract.status === 'cancelled') return fail('Marquez d’abord le contrat comme envoyé ou signé.');
  return { ok: true };
}

/**
 * Exemplaire signé, étape 1 : une autorisation d'envoi à usage unique, directement vers l'espace privé
 * (l'hébergeur refuse les envois de plus de 4,5 Mo).
 */
export async function prepareSignedUpload(db: Db, id: string, mime: string, size: number): Promise<{ ok: true; path: string; token: string } | Fail> {
  const allowed = await awaitingSignedCopy(db, id);
  if (!allowed.ok) return allowed;
  if (!(size > 0) || size > MAX_SIGNED_BYTES) return fail('Le fichier doit faire moins de 8 Mo.');
  const ext = SIGNED_EXT[mime];
  if (!ext) return fail(NOT_A_SCAN);
  const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(`${id}/${Date.now()}.${ext}`);
  return error ? fail('Envoi impossible.') : { ok: true, path: data.path, token: data.token };
}

/** Étape 2 : le fichier reçu est relu (type réel, taille) avant d'être rattaché au contrat. Les précédents sont conservés. */
export async function confirmSignedUpload(db: Db, id: string, path: string): Promise<{ ok: true } | Fail> {
  const allowed = await awaitingSignedCopy(db, id);
  if (!allowed.ok) return allowed;
  const [folder, name, ...rest] = path.split('/');
  if (folder !== id || rest.length > 0 || !/^\d+\.(pdf|jpg|png)$/.test(name ?? '')) return fail('Aucun fichier reçu.');
  const file = await db.storage.from(BUCKET).download(path);
  if (file.error) return fail('Envoi impossible.');
  const type = signedFileType(new Uint8Array(await file.data.slice(0, 12).arrayBuffer()));
  if (!type || !path.endsWith(`.${type.ext}`) || file.data.size > MAX_SIGNED_BYTES) {
    await db.storage.from(BUCKET).remove([path]);
    return fail(NOT_A_SCAN);
  }
  const { error } = await db.from('contracts').update({ signed_file: path, updated_at: new Date().toISOString() }).eq('id', id);
  return error ? fail('Enregistrement impossible.') : { ok: true };
}
