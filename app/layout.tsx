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
      <body>
        <Providers>
          <Header />
          <main className="wrap">{children}</main>
          <footer className="wrap foot">Demo build: payments are simulated and no real money moves.</footer>
        </Providers>
      </body>
    </html>
  );
}
