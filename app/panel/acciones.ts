"use server";

import { refresh } from "next/cache";
import { habilitarMes } from "@/lib/agenda";
import { avisarListaEspera } from "@/lib/lista-espera";
import { mesDe, mesSiguiente } from "@/lib/reglas";
import { generarResumen } from "@/lib/resumen";

/** Genera (o regenera) el resumen IA del caso: "Qué pidió / Qué se hizo / Qué falta". */
export async function regenerarResumen(casoId: string) {
  await generarResumen(casoId);
  refresh();
}

/** Habilita la agenda del mes siguiente, genera sus slots y avisa a cada caso en lista de espera. */
export async function habilitarAgendaSiguiente() {
  const mes = mesSiguiente(mesDe(new Date()));
  await habilitarMes(mes);
  await avisarListaEspera(mes);
  refresh();
}
