import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import Link from "next/link";
import { Film, Layers, Sparkles } from "lucide-react";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: "RealLife Movie Cards — Flashcards de Inglês com Filmes",
  description:
    "Flashcards com repetição espaçada (FSRS), clipes no timestamp exato e treino de escrita gerados da playlist Learn English with Movies.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={jakarta.variable}>
      <body className="min-h-screen bg-[#090d16] text-slate-100 antialiased font-sans">
        <header className="sticky top-0 z-40 border-b border-white/10 bg-[#090d16]/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
            <Link href="/" className="flex items-center gap-2.5 group">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-slate-950 shadow-lg shadow-emerald-500/20 transition-transform group-hover:scale-105">
                <Film className="h-5 w-5" />
              </div>
              <div className="leading-tight">
                <span className="block text-sm font-bold tracking-tight text-white">
                  RealLife Movie Cards
                </span>
                <span className="block text-[11px] text-slate-400">
                  Learn English with Movies · FSRS
                </span>
              </div>
            </Link>

            <nav className="flex items-center gap-2">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/5 hover:text-white"
              >
                <Layers className="h-4 w-4" />
                <span>Filmes</span>
              </Link>
              <Link
                href="/study"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-sm font-semibold text-slate-950 shadow-md shadow-emerald-500/20 transition hover:bg-emerald-400"
              >
                <Sparkles className="h-4 w-4" />
                <span>Revisar</span>
              </Link>
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
