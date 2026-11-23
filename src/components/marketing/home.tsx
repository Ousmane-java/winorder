import { MK, type MkLocale } from '@/lib/marketing/dictionary';
import { Calculator } from './calculator';
import { Faq } from './faq';
import { Hero } from './hero';
import { LeadForm } from './lead-form';
import { Rich } from './rich';
import { Features, Footer, Growth, Pricing, Problem, Proof, RevealBlock, SectionHead, Steps, Strip } from './sections';
import { StickyCta } from './sticky-cta';
import { Tour } from './tour';

/** Page d'accueil du site marketing (la même, en français et en anglais). */
export function Home({ lang }: { lang: MkLocale }) {
  const t = MK[lang];
  return (
    <>
      <main>
        <Hero t={t.hero} phone={t.phone} demoPath={t.demoPath} />
        <Strip t={t.strip} />
        <Problem t={t.problem} />

        <section id="produit" className="py-24 md:py-32" aria-labelledby="tour-title">
          <div className="mx-auto max-w-6xl px-5 md:px-8">
            <SectionHead id="tour-title" eyebrow={t.tour.eyebrow} title={t.tour.title} />
            <RevealBlock delay={120}>
              <Tour t={t.tour} lang={lang} />
            </RevealBlock>
          </div>
        </section>

        <Features t={t.features} />
        <Growth t={t.growth} />
        <Steps t={t.steps} />

        <section id="calculateur" className="border-t border-mk-line py-24 md:py-32" aria-labelledby="calc-title">
          <div className="mx-auto max-w-6xl px-5 md:px-8">
            <SectionHead id="calc-title" eyebrow={t.calc.eyebrow} title={t.calc.title} />
            <RevealBlock delay={120}>
              <Calculator t={t.calc} lang={lang} />
            </RevealBlock>
          </div>
        </section>

        <Proof t={t.proof} />
        <Pricing t={t.pricing} />

        <section id="faq" className="border-t border-mk-line py-24 md:py-32" aria-labelledby="faq-title">
          <div className="mx-auto max-w-4xl px-5 md:px-8">
            <SectionHead id="faq-title" eyebrow={t.faq.eyebrow} title={t.faq.title} />
            <RevealBlock delay={100}>
              <Faq items={t.faq.items} />
            </RevealBlock>
          </div>
        </section>

        <section id="demo" className="mk-dark py-24 md:py-32" aria-labelledby="demo-title">
          <div className="mx-auto grid max-w-6xl gap-12 px-5 md:px-8 lg:grid-cols-[0.85fr_1.15fr]">
            <div>
              <SectionHead id="demo-title" eyebrow={t.demo.eyebrow} title={t.demo.title} />
              <RevealBlock delay={160}>
                <p className="mt-7 max-w-md text-[17px] leading-relaxed text-mk-muted">
                  <Rich text={t.demo.intro} />
                </p>
                <ul className="mt-9 space-y-3 text-[15px]">
                  {t.demo.points.map((p) => (
                    <li key={p} className="flex items-center gap-3">
                      <span className="size-1.5 rounded-full bg-mk-signal" aria-hidden />
                      {p}
                    </li>
                  ))}
                </ul>
              </RevealBlock>
            </div>
            <RevealBlock delay={120}>
              <LeadForm t={t.form} />
            </RevealBlock>
          </div>
        </section>
      </main>
      <Footer t={t.footer} />
      <StickyCta label={t.sticky.cta} />
    </>
  );
}
