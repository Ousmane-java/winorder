/** 404 du site public (bilingue : on ne connaît pas la langue ici). Aucun lien vers la plateforme : le visiteur cherchait un restaurant. */
export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="max-w-md">
        <p className="heading text-7xl text-accent">404</p>
        <h1 className="heading mt-2 text-3xl">Page introuvable · Page not found</h1>
        <p className="mt-3 text-muted">
          Vérifiez l’adresse saisie.
          <br />
          Please check the address.
        </p>
      </div>
    </main>
  );
}
