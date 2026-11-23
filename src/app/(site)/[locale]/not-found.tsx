import Link from 'next/link';

/** 404 du site public (bilingue : on ne connaît pas la langue ici). */
export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="max-w-md">
        <p className="heading text-7xl text-accent">404</p>
        <h1 className="heading mt-2 text-3xl">Page introuvable · Page not found</h1>
        <p className="mt-3 text-muted">
          Ce snack n’existe pas ou n’est pas encore en ligne.
          <br />
          This shop doesn’t exist or isn’t online yet.
        </p>
        <Link href="/" className="mt-6 inline-block rounded-btn bg-accent px-6 py-3 font-bold text-accent-fg">
          Accueil · Home
        </Link>
      </div>
    </main>
  );
}
