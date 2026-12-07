// Resumen del caso para el asesor: "Qué pidió / Qué se hizo / Qué falta".
// Modo real: lo escribe el LLM. Modo mock (o si el LLM falla): plantilla a partir de la ficha.
import { modo } from "./agente";
import { prisma } from "./db";
import { duracion } from "./formato";
import { ficha } from "./herramientas";
import { obtenerProveedor } from "./llm";
import { compromisoVencido, slaVencido } from "./reglas";

const ESTADO_TEXTO: Record<string, string> = {
  NUEVO: "caso nuevo, sin datos completos",
  DATOS_COMPLETOS: "ficha completa, sin turno",
  DIAGNOSTICO_AGENDADO: "diagnóstico agendado",
  DIAGNOSTICO_REALIZADO: "diagnóstico hecho, esperando al seguro",
  APROBADO_SEGURO: "reparación aprobada por el seguro, sin turno",
  REPARACION_AGENDADA: "turno agendado",
  EN_LISTA_ESPERA: "en lista de espera",
  EN_TALLER: "vehículo en el taller",
  ENTREGADO: "vehículo entregado",
};

const SISTEMA = `Sos el asistente interno de un asesor de postventa. Resumí el caso para que el asesor lo tome sin leer todo el chat.
Respondé EXACTAMENTE 3 líneas, en este formato y sin markdown:
Qué pidió: ...
Qué se hizo: ...
Qué falta: ...
Máximo 25 palabras por línea. Español rioplatense. Usá solo los datos que te paso; no inventes.`;

type Datos = Awaited<ReturnType<typeof datosDelCaso>>;

async function datosDelCaso(casoId: string) {
  const [f, caso] = await Promise.all([
    ficha(casoId),
    prisma.caso.findUniqueOrThrow({
      where: { id: casoId },
      include: {
        mensajes: { orderBy: { createdAt: "desc" }, take: 30 },
        compromisos: true,
        eventos: { orderBy: { createdAt: "asc" } },
      },
    }),
  ]);
  return { f, caso, mensajes: caso.mensajes.reverse() };
}

function plantilla({ f, caso, mensajes }: Datos, ahora: Date): string {
  const esperando =
    caso.ultimoMensajeClienteAt && (!caso.ultimaRespuestaAt || caso.ultimaRespuestaAt < caso.ultimoMensajeClienteAt);
  // Si el cliente espera respuesta, lo que pidió es su último mensaje; si no, el primero con contenido.
  const delCliente = mensajes.filter((m) => m.rol === "CLIENTE");
  const clave = esperando ? delCliente.at(-1) : (delCliente.find((m) => m.texto.length > 25) ?? delCliente[0]);
  const pidio = clave ? `“${recortar(clave.texto, 120)}”` : "todavía no escribió";

  const hecho = [
    f.turno
      ? `${ESTADO_TEXTO[f.estado] ?? f.estado} para el ${f.turno.fecha} ${f.turno.hora} en ${f.turno.taller}`
      : (ESTADO_TEXTO[f.estado] ?? f.estado),
  ];
  const cumplidos = caso.compromisos.filter((k) => k.estado === "CUMPLIDO").length;
  if (cumplidos) hecho.push(`${cumplidos} compromiso(s) cumplido(s)`);

  const falta: string[] = [];
  if (esperando && caso.ultimoMensajeClienteAt) {
    const espera = duracion(ahora.getTime() - caso.ultimoMensajeClienteAt.getTime());
    falta.push(`responderle al cliente (espera hace ${espera}${slaVencido(caso, ahora) ? ", SLA vencido" : ""})`);
  }
  for (const k of caso.compromisos.filter((k) => k.estado !== "CUMPLIDO")) {
    falta.push(`${k.descripcion.toLowerCase()}${compromisoVencido(k, ahora) ? " (vencido)" : ""}`);
  }
  if (f.faltantes.length) falta.push(`completar ${f.faltantes.join(", ")}`);

  return [
    `Qué pidió: ${pidio}`,
    `Qué se hizo: ${capitalizar(hecho.join("; "))}.`,
    `Qué falta: ${falta.length ? capitalizar(falta.join("; ")) : "Nada pendiente"}.`,
  ].join("\n");
}

function paraElModelo({ f, caso, mensajes }: Datos, ahora: Date): string {
  return JSON.stringify({
    ahora: ahora.toISOString(),
    ficha: { ...f, historialReciente: undefined },
    esperandoRespuestaDesde:
      caso.ultimoMensajeClienteAt && (!caso.ultimaRespuestaAt || caso.ultimaRespuestaAt < caso.ultimoMensajeClienteAt)
        ? caso.ultimoMensajeClienteAt.toISOString()
        : null,
    slaVencido: slaVencido(caso, ahora),
    compromisos: caso.compromisos.map((k) => ({
      descripcion: k.descripcion, estado: compromisoVencido(k, ahora) ? "VENCIDO" : k.estado, venceEl: k.venceEl.toISOString(),
    })),
    eventos: caso.eventos.map((e) => `${e.createdAt.toISOString()} ${e.tipo}: ${e.detalle}`),
    conversacion: mensajes.map((m) => `${m.createdAt.toISOString()} ${m.rol}: ${m.texto}`),
  });
}

/** Tres líneas que empiezan con "Qué pidió:", "Qué se hizo:" y "Qué falta:". */
function esValido(texto: string): boolean {
  const lineas = texto.split("\n").map((l) => l.trim()).filter(Boolean);
  return lineas.length === 3 && /^Qué pidió:/.test(lineas[0]) && /^Qué se hizo:/.test(lineas[1]) && /^Qué falta:/.test(lineas[2]);
}

export async function generarResumen(casoId: string): Promise<{ resumen: string; origen: "ia" | "plantilla" }> {
  const ahora = new Date();
  const datos = await datosDelCaso(casoId);
  let resumen = "";
  let origen: "ia" | "plantilla" = "plantilla";
  if (modo() === "real") {
    try {
      const texto = (await obtenerProveedor().completar({ system: SISTEMA, mensaje: paraElModelo(datos, ahora) }))
        .replace(/\*\*/g, "")
        .trim();
      if (esValido(texto)) [resumen, origen] = [texto.split("\n").map((l) => l.trim()).filter(Boolean).join("\n"), "ia"];
    } catch (error) {
      console.error("No se pudo generar el resumen con IA, uso la plantilla:", error);
    }
  }
  if (!resumen) resumen = plantilla(datos, ahora);
  await prisma.caso.update({ where: { id: casoId }, data: { resumenIA: resumen, resumenIAAt: ahora } });
  return { resumen, origen };
}

const recortar = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const capitalizar = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
