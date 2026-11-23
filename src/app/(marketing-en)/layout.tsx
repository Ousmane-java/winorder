import { MarketingRoot, marketingMetadata, marketingViewport } from '@/components/marketing/shell';

export const metadata = marketingMetadata('en');
export const viewport = marketingViewport;

export default function MarketingEnLayout({ children }: { children: React.ReactNode }) {
  return <MarketingRoot lang="en">{children}</MarketingRoot>;
}
