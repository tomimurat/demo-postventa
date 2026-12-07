"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { TELEFONOS_DEMO } from "@/lib/demo";
import { telefono as formatoTelefono } from "@/lib/formato";

type Mensaje = { id: string; rol: "CLIENTE" | "IA" | "ASESOR"; texto: string; createdAt: string };
type Guion = { mesBloqueado: string; diaPreferido: string };

const NUMEROS = [
  { clave: "numero1", etiqueta: "Número 1", numero: TELEFONOS_DEMO.numero1 },
  { clave: "numero2", etiqueta: "Número 2", numero: TELEFONOS_DEMO.numero2 },
  { clave: "nuevo", etiqueta: "Cliente nuevo", numero: TELEFONOS_DEMO.nuevo },
] as const;
type Clave = (typeof NUMEROS)[number]["clave"];

const ZONA = "America/Argentina/Buenos_Aires";
const fmtHora = new Intl.DateTimeFormat("es-AR", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hour12: false });
const fmtDia = new Intl.DateTimeFormat("es-AR", { timeZone: ZONA, weekday: "long", day: "numeric", month: "long" });

export function Simulador() {
  const [clave, setClave] = useState<Clave>("numero2");
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [guion, setGuion] = useState<Guion | null>(null);
  const [modo, setModo] = useState<string>("");
  const [proveedor, setProveedor] = useState<{ nombre?: string; modelo?: string }>({});
  const [texto, setTexto] = useState("");
  const [escribiendo, setEscribiendo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [reiniciando, setReiniciando] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  const numero = NUMEROS.find((n) => n.clave === clave)!.numero;
  const numeroActual = useRef<string>(numero);

  const cargar = useCallback(async (tel: string) => {
    const r = await fetch(`/api/chat?telefono=${tel}`, { cache: "no-store" });
    if (!r.ok || tel !== numeroActual.current) return; // respuesta de un número que ya no está seleccionado
    const datos = (await r.json()) as { mensajes: Mensaje[]; modo: string; proveedor?: string; modelo?: string; guion: Guion };
    setMensajes((previos) =>
      previos.length === datos.mensajes.length && previos.at(-1)?.id === datos.mensajes.at(-1)?.id ? previos : datos.mensajes,
    );
    setModo(datos.modo);
    setProveedor((p) => (p.nombre === datos.proveedor && p.modelo === datos.modelo ? p : { nombre: datos.proveedor, modelo: datos.modelo }));
    setGuion(datos.guion);
  }, []);

  // Carga inicial y consulta cada 2 s: así aparecen los mensajes automáticos (escena 4).
  useEffect(() => {
    cargar(numero);
    const id = setInterval(() => cargar(numero), 2000);
    return () => clearInterval(id);
  }, [numero, cargar]);

  useEffect(() => {
    fin.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [mensajes, escribiendo]);

  async function enviar(contenido: string, tel = numero) {
    const limpio = contenido.trim();
    if (!limpio || escribiendo) return;
    setTexto("");
    setMensajes((m) => [...m, { id: `local-${Date.now()}`, rol: "CLIENTE", texto: limpio, createdAt: new Date().toISOString() }]);
    setEscribiendo(true);
    try {
      const [r] = await Promise.all([
        fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ telefono: tel, texto: limpio }),
        }),
        new Promise((ok) => setTimeout(ok, 700)), // pausa corta de "escribiendo…", más natural en la demo
      ]);
      if (!r.ok) mostrarAviso("No se pudo enviar el mensaje");
      else if (modo === "real" && (await (r as Response).json()).modo === "mock") {
        mostrarAviso("La IA no respondió a tiempo: contestó el modo sin red");
      }
    } finally {
      setEscribiendo(false);
      await cargar(tel);
    }
  }

  function cambiarNumero(c: Clave) {
    if (c === clave) return;
    numeroActual.current = NUMEROS.find((n) => n.clave === c)!.numero;
    setMensajes([]);
    setClave(c);
  }

  function mostrarAviso(t: string) {
    setAviso(t);
    setTimeout(() => setAviso(null), 2500);
  }

  async function reiniciar() {
    setReiniciando(true);
    try {
      const r = await fetch("/api/reiniciar", { method: "POST" });
      mostrarAviso(r.ok ? "Demo reiniciada: datos de ejemplo cargados de nuevo" : "No se pudo reiniciar");
      setMensajes([]);
      await cargar(numero);
    } finally {
      setReiniciando(false);
    }
  }

  function usarEscena(c: Clave, mensaje: string) {
    cambiarNumero(c);
    enviar(mensaje, NUMEROS.find((n) => n.clave === c)!.numero);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
      {/* ---------- Chat ---------- */}
      <section className="flex h-[calc(100vh-7.5rem)] min-h-[32rem] flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
        <header className="flex flex-wrap items-center gap-3 border-b border-zinc-200 px-4 py-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-800 text-xs font-semibold text-white">PV</div>
          <div className="mr-auto">
            <div className="text-sm font-semibold">Postventa · Asistente</div>
            <div className="text-xs text-zinc-500">{escribiendo ? "escribiendo…" : "en línea"}</div>
          </div>
          <div className="flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 text-sm" role="tablist" aria-label="Número desde el que escribe el cliente">
            {NUMEROS.map((n) => (
              <button
                key={n.clave}
                role="tab"
                aria-selected={clave === n.clave}
                onClick={() => cambiarNumero(n.clave)}
                className={`rounded-md px-3 py-1.5 text-left leading-tight transition-colors ${
                  clave === n.clave ? "bg-white font-medium text-zinc-900 shadow-sm ring-1 ring-zinc-200" : "text-zinc-500 hover:text-zinc-800"
                }`}
              >
                {n.etiqueta}
                <span className="block text-[10px] tabular-nums text-zinc-400">{formatoTelefono(n.numero)}</span>
              </button>
            ))}
          </div>
          <button
            onClick={reiniciar}
            disabled={reiniciando}
            className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
          >
            {reiniciando ? "Reiniciando…" : "Reiniciar demo"}
          </button>
        </header>

        <div className="flex-1 overflow-y-auto bg-zinc-100/70 px-4 py-4">
          {mensajes.length === 0 && !escribiendo && (
            <p className="mt-10 text-center text-sm text-zinc-400">
              Sin mensajes desde este número. Escribí como si fueras el cliente.
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            {mensajes.map((m, i) => {
              const dia = fmtDia.format(new Date(m.createdAt));
              const nuevoDia = i === 0 || fmtDia.format(new Date(mensajes[i - 1].createdAt)) !== dia;
              const propio = m.rol === "CLIENTE";
              return (
                <div key={m.id} className="flex flex-col">
                  {nuevoDia && (
                    <div className="my-2 self-center rounded-full bg-white px-3 py-0.5 text-[11px] text-zinc-500 shadow-sm">{dia}</div>
                  )}
                  <div className={`flex ${propio ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-[15px] leading-snug shadow-sm ${
                        propio ? "rounded-br-sm bg-sky-600 text-white" : "rounded-bl-sm bg-white text-zinc-800"
                      }`}
                    >
                      {m.rol === "ASESOR" && <div className="mb-0.5 text-xs font-semibold text-emerald-700">Asesor</div>}
                      <div className="whitespace-pre-line">{m.texto}</div>
                      <div className={`mt-0.5 text-right text-[10px] ${propio ? "text-sky-100" : "text-zinc-400"}`}>
                        {fmtHora.format(new Date(m.createdAt))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            {escribiendo && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-sm bg-white px-4 py-3 shadow-sm">
                  <span className="flex gap-1">
                    {[0, 150, 300].map((d) => (
                      <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400" style={{ animationDelay: `${d}ms` }} />
                    ))}
                  </span>
                </div>
              </div>
            )}
            <div ref={fin} />
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            enviar(texto);
          }}
          className="flex gap-2 border-t border-zinc-200 bg-white px-3 py-3"
        >
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Escribí un mensaje"
            className="flex-1 rounded-full border border-zinc-300 bg-zinc-50 px-4 py-2 text-[15px] outline-none focus:border-zinc-400 focus:bg-white"
          />
          <button
            type="submit"
            disabled={!texto.trim() || escribiendo}
            className="rounded-full bg-zinc-900 px-5 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-40"
          >
            Enviar
          </button>
        </form>
      </section>

      {/* ---------- Guion ---------- */}
      <aside className="flex flex-col gap-3">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Guion de la demo</h2>
            {modo && (
              <span
                title={proveedor.modelo}
                className={`rounded px-2 py-0.5 text-[11px] font-medium ${modo === "mock" ? "bg-zinc-100 text-zinc-600" : "bg-violet-50 text-violet-700"}`}
              >
                {modo === "mock" ? "Modo sin red" : `IA · ${proveedor.nombre === "anthropic" ? "Claude" : "Gemini"}`}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-zinc-500">Tocá un mensaje para enviarlo desde el número indicado.</p>
          <ol className="mt-3 flex flex-col gap-3 text-sm">
            <Escena n={1} titulo="Datos en un solo mensaje" numero="Cliente nuevo">
              <Sugerencia onClick={() => usarEscena("nuevo", "Hola, tengo un Nivus 2023, patente AG321BD, 15.000 km. Necesito hacer el service de los 15.000.")}>
                Hola, tengo un Nivus 2023, patente AG321BD, 15.000 km. Necesito hacer el service de los 15.000.
              </Sugerencia>
              <Sugerencia onClick={() => usarEscena("nuevo", "Soy Juan Pérez, DNI 35.444.666")}>Soy Juan Pérez, DNI 35.444.666</Sugerencia>
            </Escena>
            <Escena n={2} titulo="Vuelve desde otro número" numero="Número 2">
              <Sugerencia onClick={() => usarEscena("numero2", "Hola, quiero el turno de la reparación por granizo, patente AE123ZZ")}>
                Hola, quiero el turno de la reparación por granizo, patente AE123ZZ
              </Sugerencia>
            </Escena>
            <Escena n={3} titulo="Agenda no habilitada" numero="Número 2">
              {guion && (
                <Sugerencia onClick={() => usarEscena("numero2", `Prefiero el ${guion.diaPreferido}`)}>
                  Prefiero el {guion.diaPreferido}
                </Sugerencia>
              )}
            </Escena>
            <Escena n={4} titulo="Se habilita la agenda" numero="Panel">
              <p className="text-xs text-zinc-500">
                En el{" "}
                <Link href="/panel" target="_blank" className="font-medium text-zinc-800 underline underline-offset-2">panel</Link>, tocá
                &ldquo;Habilitar agenda de {guion?.mesBloqueado ?? "…"}&rdquo;. La propuesta llega sola al número 2.
              </p>
              <Sugerencia onClick={() => usarEscena("numero2", "Sí, reservalo")}>Sí, reservalo</Sugerencia>
            </Escena>
            <Escena n={5} titulo="Panel del asesor" numero="Panel">
              <p className="text-xs text-zinc-500">
                Caso con SLA vencido en rojo, compromisos y resumen para el asesor en el{" "}
                <Link href="/panel" target="_blank" className="font-medium text-zinc-800 underline underline-offset-2">panel</Link>.
              </p>
            </Escena>
          </ol>
        </div>
        <p className="px-1 text-xs text-zinc-400">
          El número 1 es el que el cliente usó hace semanas y está en su ficha. El número 2 no está en ninguna ficha.
        </p>
      </aside>

      {aviso && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white shadow-lg">{aviso}</div>
      )}
    </div>
  );
}

function Escena({ n, titulo, numero, children }: { n: number; titulo: string; numero: string; children: React.ReactNode }) {
  return (
    <li className="rounded-lg border border-zinc-100 bg-zinc-50/60 p-3">
      <div className="mb-2 flex items-center gap-2">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-800 text-[11px] font-semibold text-white">{n}</span>
        <span className="font-medium text-zinc-800">{titulo}</span>
        <span className="ml-auto text-[11px] text-zinc-400">{numero}</span>
      </div>
      <div className="flex flex-col gap-1.5">{children}</div>
    </li>
  );
}

function Sugerencia({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-left text-[13px] leading-snug text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50"
    >
      {children}
    </button>
  );
}
