import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Postventa con memoria de caso · Demo",
  description: "Demo con datos ficticios",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-zinc-50 font-sans text-zinc-900">
        <header className="sticky top-0 z-10 border-b border-zinc-200 bg-white">
          <div className="mx-auto flex h-12 w-full max-w-[1400px] items-center gap-6 px-6">
            <Link href="/" className="text-sm font-semibold tracking-tight">Postventa · memoria de caso</Link>
            <nav className="flex gap-4 text-sm text-zinc-600">
              <Link href="/chat" className="hover:text-zinc-900">Simulador de chat</Link>
              <Link href="/panel" className="hover:text-zinc-900">Panel de asesores</Link>
            </nav>
            <span className="ml-auto rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
              Demo con datos ficticios
            </span>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
