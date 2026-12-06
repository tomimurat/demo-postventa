import Link from "next/link";

export default function Inicio() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
      <h1 className="text-2xl font-semibold">Postventa con memoria de caso</h1>
      <div className="flex gap-4">
        <Link href="/chat" className="rounded-lg border border-zinc-300 bg-white px-4 py-2 hover:bg-zinc-100">Simulador de chat</Link>
        <Link href="/panel" className="rounded-lg border border-zinc-300 bg-white px-4 py-2 hover:bg-zinc-100">Panel de asesores</Link>
      </div>
    </main>
  );
}
