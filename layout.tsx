import type {Metadata} from 'next';
import './globals.css';
import { Geist, JetBrains_Mono } from "next/font/google";
import { cn } from "@/lib/utils";
import { Toaster } from "@/components/ui/sonner"

const geist = Geist({subsets:['latin'],variable:'--font-sans'});
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'Terminal - Arbitrage Monitor',
  description: 'Real-time crypto arbitrage monitoring website focused on MEXC new listings and Solana DEXes',
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html lang="en" className={cn("font-sans dark", geist.variable, jetbrainsMono.variable)}>
      <body suppressHydrationWarning className="bg-[#0A0B0D] text-[#E0E0E0] min-h-screen border-8 border-[#1A1C23]">
        {children}
        <Toaster theme="dark" position="top-right" />
      </body>
    </html>
  );
}
