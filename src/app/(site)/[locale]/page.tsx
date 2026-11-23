import { redirect } from 'next/navigation';

/** L'accueil de la plateforme est le site marketing Winorder (français à la racine, anglais sous /en). */
export default function LocaleHome() {
  redirect('/');
}
