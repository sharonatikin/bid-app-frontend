import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from '@/components/Providers';
import { Header } from '@/components/Header';

export const metadata: Metadata = {
  title: 'Preowned: buy and sell nearby',
  description: 'Second-hand things from people in your neighbourhood. Bid your price, pay safely through escrow.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="m-0 bg-[#f6f4ef] font-[ui-sans-serif,system-ui,-apple-system,'Segoe_UI',Roboto,sans-serif] leading-[1.45] text-[#1c211e] antialiased dark:bg-[#111411] dark:text-[#eceeeb]">
        <Providers>
          <Header />
          <main className="mx-auto max-w-[1120px] px-4">{children}</main>
          <footer className="mx-auto max-w-[1120px] px-4 pt-8 pb-10 text-[0.8rem] text-[#667069] dark:text-[#9ba59d]">
            Demo build: payments are simulated and no real money moves.
          </footer>
        </Providers>
      </body>
    </html>
  );
}