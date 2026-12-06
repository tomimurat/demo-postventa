import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Postventa con memoria de caso · Demo",
  description: "Demo con datos ficticios",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
