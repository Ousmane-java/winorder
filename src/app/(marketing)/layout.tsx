import { MarketingRoot, marketingMetadata, marketingViewport } from '@/components/marketing/shell';

export const metadata = marketingMetadata('fr');
export const viewport = marketingViewport;

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <MarketingRoot lang="fr">{children}</MarketingRoot>;
}
