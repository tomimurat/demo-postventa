"use server";

import { refresh } from "next/cache";
import { habilitarMes } from "@/lib/agenda";
import { avisarListaEspera } from "@/lib/lista-espera";
import { mesDe, mesSiguiente } from "@/lib/reglas";

/** Habilita la agenda del mes siguiente, genera sus slots y avisa a cada caso en lista de espera. */
export async function habilitarAgendaSiguiente() {
  const mes = mesSiguiente(mesDe(new Date()));
  await habilitarMes(mes);
  await avisarListaEspera(mes);
  refresh();
}
