/**
 * Données de démonstration (base LOCALE uniquement) :
 *   - un snack générique "Snack Démo" (slug: demo), sans aucun vrai nom de commerce
 *   - trois comptes de test : opérateur, gérant, équipe
 * Lancer : npm run seed
 */
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/supabase/database.types';
import { applySnackTemplate } from '../src/lib/templates/snack';
import { applyDemoPhotos } from './demo-photos';
import { DEFAULT_THEME } from '../src/lib/theme';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!/^(https?:\/\/)(127\.0\.0\.1|localhost)/.test(url)) {
  console.error(`Refus : ce script de démo ne tourne que sur une base locale (URL actuelle : ${url}).`);
  process.exit(1);
}

const admin = createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const PASSWORD = 'Demo1234!snack';
const USERS = {
  operator: 'operateur@winorder.test',
  manager: 'gerant@demo.test',
  staff: 'equipe@demo.test',
};

async function ensureUser(email: string): Promise<string> {
  const created = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (created.data.user) return created.data.user.id;
  const list = await admin.auth.admin.listUsers({ perPage: 200 });
  const found = list.data.users.find((u) => u.email === email);
  if (!found) throw new Error(`Impossible de créer ${email}: ${created.error?.message}`);
  await admin.auth.admin.updateUserById(found.id, { password: PASSWORD });
  return found.id;
}

async function main() {
  const operatorId = await ensureUser(USERS.operator);
  const managerId = await ensureUser(USERS.manager);
  const staffId = await ensureUser(USERS.staff);

  await admin.from('platform_admins').upsert({ user_id: operatorId });

  // repartir d'un snack de démo propre
  await admin.from('tenants').delete().eq('slug', 'demo');

  const daily: [string, string][] = [['11:00', '23:30']];
  const late: [string, string][] = [['11:00', '01:00']];

  const { data: tenant, error } = await admin
    .from('tenants')
    .insert({
      slug: 'demo',
      name: 'Restaurant Démo',
      status: 'live',
      is_demo: true,
      pay_online_enabled: true,
      delivery_links: [
        { platform: 'uber_eats', url: 'https://www.ubereats.com/fr' },
        { platform: 'deliveroo', url: 'https://deliveroo.fr/' },
      ],
      theme: DEFAULT_THEME,
      content: {
        hero: {
          eyebrow: { fr: 'Tacos · Burgers · Sandwichs', en: 'Tacos · Burgers · Sandwiches' },
          title: { fr: 'Faim ? Commandez en deux minutes.', en: 'Hungry? Order in two minutes.' },
          subtitle: {
            fr: 'Composez votre tacos, votre burger ou votre sandwich. On vous prévient dès que c’est prêt.',
            en: 'Build your tacos, burger or sandwich. We’ll tell you as soon as it’s ready.',
          },
        },
        engagementsTitle: { fr: 'Nos engagements', en: 'Our promises' },
        engagements: [
          {
            icon: 'flame',
            title: { fr: 'Préparé à la commande', en: 'Made to order' },
            text: {
              fr: 'Chaque commande est lancée en cuisine au moment où elle est validée, jamais avant.',
              en: 'Every order goes to the kitchen the moment it is confirmed, never before.',
            },
          },
          {
            icon: 'leaf',
            title: { fr: 'Des ingrédients frais', en: 'Fresh ingredients' },
            text: {
              fr: 'Crudités coupées chaque jour et sauces préparées avec soin.',
              en: 'Veggies cut every day and sauces made with care.',
            },
          },
          {
            icon: 'clock',
            title: { fr: 'Un retrait rapide', en: 'Fast pickup' },
            text: {
              fr: 'Vous voyez l’heure de retrait avant de commander, et vous suivez votre commande en direct.',
              en: 'You see the pickup time before ordering, and follow your order live.',
            },
          },
        ],
      },
      phone: '01 23 45 67 89',
      address: '12 rue de l’Exemple, 00000 Ville',
      instagram: '@restaurantdemo',
      opening_hours: { mon: daily, tue: daily, wed: daily, thu: daily, fri: late, sat: late, sun: daily },
    })
    .select('id')
    .single();
  if (error || !tenant) throw new Error(`tenant: ${error?.message}`);

  await admin.from('tenant_members').insert([
    { tenant_id: tenant.id, user_id: managerId, role: 'manager' },
    { tenant_id: tenant.id, user_id: staffId, role: 'staff' },
  ]);

  const { products } = await applySnackTemplate(admin, tenant.id);

  // Fiche légale FICTIVE du snack de démo (jamais de vraies informations) : SIRET manifestement fictif mais de forme valide (clé de Luhn)
  const { error: legalError } = await admin.from('tenant_legal').upsert(
    {
      tenant_id: tenant.id,
      company_name: 'Restaurant Démo SARL',
      legal_form: 'SARL (exemple)',
      siret: '12345678900007',
      head_office_address: '12 rue de l’Exemple, 00000 Ville',
      phone: '01 23 45 67 89',
      contact_email: 'contact@restaurant-demo.test',
      publication_director: 'Prénom Nom (exemple)',
      mediator_name: 'Médiateur de démonstration',
      mediator_website: 'https://mediateur.example.com',
      privacy_email: 'donnees@restaurant-demo.test',
    },
    { onConflict: 'tenant_id' },
  );
  if (legalError) throw new Error(`tenant_legal: ${legalError.message}`);

  await applyDemoPhotos(admin);

  console.log(`\nRestaurant de démo prêt : ${products} produits.`);
  console.log('Site        : http://localhost:3210/fr/demo');
  console.log('Connexion   : http://localhost:3210/login');
  console.log(`  opérateur : ${USERS.operator}`);
  console.log(`  gérant    : ${USERS.manager}`);
  console.log(`  équipe    : ${USERS.staff}`);
  console.log(`  mot de passe (démo locale) : ${PASSWORD}\n`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
