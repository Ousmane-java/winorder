import type { ContractDocument } from '@/lib/contracts/template';

/** Le contrat mis en page comme une feuille A4 : c'est aussi ce qui sort en PDF (bouton « PDF », impression du navigateur). */
export function ContractPaper({ doc, number }: { doc: ContractDocument; number: string }) {
  return (
    <article className="contract-doc mx-auto max-w-[210mm] rounded-card border border-line bg-white px-6 py-8 text-[13.5px] leading-relaxed text-[#1b1f2a] shadow-sm sm:px-12 sm:py-12 print:max-w-none print:rounded-none print:border-0 print:p-0 print:text-[10.5pt] print:shadow-none">
      <header className="border-b-2 border-[#2f4a8a] pb-4">
        <div className="flex items-baseline justify-between gap-4">
          <p className="text-lg font-extrabold tracking-tight text-[#2f4a8a]">Winorder</p>
          <p className="text-xs font-semibold text-[#6b7280]">Contrat n° {number}</p>
        </div>
        <h1 className="mt-5 text-center text-2xl font-extrabold tracking-tight text-[#1f2a44]">{doc.title}</h1>
        <p className="mt-1 text-center text-[#6b7280]">{doc.subtitle}</p>
      </header>

      <section>
        <Heading>Entre les soussignés</Heading>
        <div className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
          {doc.parties.map((party) => (
            <div key={party.label} className="break-inside-avoid rounded-lg border border-[#d6d9e0] p-4">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#2f4a8a]">{party.label}</p>
              {party.lines.map((line, i) => (
                <p key={i} className={i === 0 ? 'mt-1 font-bold' : 'break-words'}>
                  {line}
                </p>
              ))}
              <p className="mt-2 text-xs italic text-[#6b7280]">{party.alias}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <Heading>Conditions particulières</Heading>
        <Rows rows={doc.summary} />
      </section>

      <p className="mt-6 text-justify">{doc.preamble}</p>

      {doc.articles.map((article, i) => (
        <section key={i}>
          <Heading>
            Article {i + 1}. {article.title}
          </Heading>
          {article.blocks.map((b, j) =>
            'p' in b ? (
              <p key={j} className="mt-2 text-justify first-of-type:mt-0">
                {b.p}
              </p>
            ) : 'list' in b ? (
              <ul key={j} className="mt-2 list-disc space-y-1 pl-5">
                {b.list.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : (
              <div key={j} className="mt-2">
                <Rows rows={b.table} />
              </div>
            ),
          )}
        </section>
      ))}

      <section className="mt-8 break-inside-avoid">
        <p>Fait en deux exemplaires, à {doc.signatureCity || '……………………'}, le ……………………</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          {doc.signatures.map((s) => (
            <div key={s.label} className="min-h-44 rounded-lg border border-[#d6d9e0] p-4">
              <p className="font-bold">{s.label}</p>
              <p>
                {s.name}
                {s.role ? `, ${s.role}` : ''}
              </p>
              <p className="mt-1 text-xs text-[#6b7280]">Signature précédée de la mention « Lu et approuvé », et cachet</p>
            </div>
          ))}
        </div>
      </section>
    </article>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-2 mt-7 break-after-avoid text-[15px] font-extrabold text-[#2f4a8a]">{children}</h2>;
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <table className="w-full border-collapse">
      <tbody>
        {rows.map(([label, value]) => (
          <tr key={label} className="break-inside-avoid">
            <th scope="row" className="w-[38%] border border-[#d6d9e0] bg-[#f3f4f7] px-3 py-1.5 text-left align-top font-bold">
              {label}
            </th>
            <td className="border border-[#d6d9e0] px-3 py-1.5 align-top">{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
