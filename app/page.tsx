import Link from "next/link";

const PROBLEMAS = [
  { problema: "Se repregunta todo", solucion: "Ficha única por patente y DNI: la IA nunca pide un dato que ya tiene." },
  { problema: "No hay estado del caso", solucion: "La IA respeta el estado: si el diagnóstico ya está hecho, ofrece la reparación." },
  { problema: "Las promesas se pierden", solucion: "Cada promesa queda como compromiso con vencimiento, visible en el panel." },
  { problema: "Mensajes sin respuesta", solucion: "El panel marca en rojo los casos que superan el SLA de 2 horas hábiles." },
  { problema: "Cambia el teléfono y empieza de cero", solucion: "El caso se reconoce por patente o DNI, desde cualquier número." },
  { problema: "Agenda no habilitada", solucion: "Lista de espera y aviso automático apenas se habilita el mes." },
];

export default function Inicio() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-8 px-6 py-10">
      <div>
        <p className="text-sm font-medium uppercase tracking-wide text-zinc-500">Propuesta para el WhatsApp de postventa</p>
        <h1 className="mt-1 text-3xl font-semibold text-zinc-900">Postventa con memoria de caso</h1>
        <p className="mt-2 max-w-3xl text-zinc-600">
          Un asistente de IA que atiende los turnos de taller con una ficha única del caso, respeta su estado,
          registra cada compromiso y le deja al asesor un panel con lo pendiente y un resumen para intervenir.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PROBLEMAS.map((p) => (
          <div key={p.problema} className="rounded-lg border border-zinc-200 bg-white px-4 py-3 shadow-sm">
            <div className="text-sm font-semibold text-zinc-900">{p.problema}</div>
            <div className="mt-1 text-sm text-zinc-600">{p.solucion}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Link href="/chat" className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-zinc-700">
          Abrir el simulador de chat
        </Link>
        <Link href="/panel" className="rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100">
          Ver el panel de asesores
        </Link>
      </div>

      <p className="text-xs text-zinc-500">
        Todos los datos son ficticios. La agenda y los casos viven en la base de la demo; en producción se leerían del
        CRM o del sistema del taller y el canal sería el número actual. La IA solo ofrece turnos que existen y deriva a un
        asesor lo que no puede resolver.
      </p>
    </main>
  );
}
