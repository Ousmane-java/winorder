import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { LEGAL } from '@/lib/marketing/legal';
import { MK, type MkLocale } from '@/lib/marketing/dictionary';
import { Rich } from './rich';
import { Footer } from './sections';

function Shell({ lang, title, children }: { lang: MkLocale; title: string; children: ReactNode }) {
  const t = MK[lang];
  return (
    <>
      <main className="mx-auto max-w-3xl px-5 pb-24 pt-36 md:px-8">
        <Link href={t.legalPages.homePath} className="inline-flex items-center gap-2 text-sm font-medium text-mk-muted transition hover:text-mk-ink">
          <ArrowLeft className="size-4" aria-hidden />
          {t.legalPages.back}
        </Link>
        <h1 className="mk-serif mt-8 text-[clamp(2.6rem,6vw,4.4rem)] leading-[1.02]">{title}</h1>
        <p className="mt-4 text-sm text-mk-muted">{t.legalPages.updated}</p>
        <div className="mt-12 space-y-10 text-[15.5px] leading-relaxed text-mk-ink/90 [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mk-serif [&_h2]:mb-3 [&_h2]:text-[1.8rem] [&_h2]:leading-tight [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
      </main>
      <Footer t={t.footer} />
    </>
  );
}

/** Valeur légale : affichée telle quelle, ou « À compléter » bien visible tant qu'elle manque. */
function Val({ v, todo }: { v: string | null; todo: string }) {
  return v ? <>{v}</> : <mark className="rounded bg-mk-signal/15 px-1.5 py-0.5 text-sm font-semibold text-mk-signal">{todo}</mark>;
}

/** Remplace les {jetons} d'un texte par leur valeur (ou « À compléter »), et applique le **gras**. */
function Filled({ text, values, todo }: { text: string; values: Record<string, string | null>; todo: string }) {
  return (
    <>
      {text.split(/(\{[a-zA-Z]+\})/g).map((part, i) => {
        const m = part.match(/^\{([a-zA-Z]+)\}$/);
        if (!m) return <Rich key={i} text={part} />;
        return <Val key={i} v={values[m[1]!] ?? null} todo={todo} />;
      })}
    </>
  );
}

export function NoticePage({ lang }: { lang: MkLocale }) {
  const t = MK[lang].legalPages;
  const n = t.notice;
  const todo = t.todo;
  const values = { company: LEGAL.company, legalForm: LEGAL.legalForm, capital: LEGAL.capital, host: LEGAL.host };
  return (
    <Shell lang={lang} title={n.title}>
      <section>
        <h2>{n.editor}</h2>
        <p>
          <Filled text={n.editorText} values={values} todo={todo} />
        </p>
        <ul>
          <li>{n.rows.address} : <Val v={LEGAL.address} todo={todo} /></li>
          <li>{n.rows.registration} : <Val v={LEGAL.registration} todo={todo} /></li>
          <li>{n.rows.vat} : <Val v={LEGAL.vat} todo={todo} /></li>
          <li>{n.rows.publisher} : {LEGAL.publisher}</li>
          <li>{n.rows.contact} : <Val v={LEGAL.contactEmail} todo={todo} /></li>
          <li>{n.rows.website} : <a href={LEGAL.website} target="_blank" rel="noopener">{LEGAL.website}</a></li>
        </ul>
      </section>
      <section>
        <h2>{n.hosting}</h2>
        <p><Filled text={n.hostingText} values={values} todo={todo} /></p>
      </section>
      <section>
        <h2>{n.ip}</h2>
        <p><Filled text={n.ipText} values={values} todo={todo} /></p>
      </section>
      <section>
        <h2>{n.data}</h2>
        <p>
          {n.dataText} <Link href={MK[lang].form.privacyPath}>{n.dataLink}</Link>.
        </p>
      </section>
      <section>
        <h2>{n.liability}</h2>
        <p>{n.liabilityText}</p>
      </section>
    </Shell>
  );
}

export function PrivacyPage({ lang }: { lang: MkLocale }) {
  const t = MK[lang].legalPages;
  const p = t.privacy;
  const values = { company: LEGAL.company, contact: LEGAL.contactEmail };
  return (
    <Shell lang={lang} title={p.title}>
      {p.sections.map((s) => (
        <section key={s.h}>
          <h2>{s.h}</h2>
          {s.p.map((para) => (
            <p key={para}>
              <Filled text={para} values={values} todo={t.todo} />
            </p>
          ))}
          {'l' in s && s.l && (
            <ul>
              {s.l.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </Shell>
  );
}
