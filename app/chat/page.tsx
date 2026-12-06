import type { Metadata } from "next";
import { Simulador } from "./simulador";

export const metadata: Metadata = { title: "Simulador de chat · Demo" };

export default function PaginaChat() {
  return (
    <main className="mx-auto w-full max-w-[1400px] flex-1 px-6 py-5">
      <Simulador />
    </main>
  );
}
