"use server";

import { refresh } from "next/cache";
import { habilitarMes } from "@/lib/agenda";
import { mesDe, mesSiguiente } from "@/lib/reglas";

/** Habilita la agenda del mes siguiente y genera sus slots. El aviso a la lista de espera se suma en la etapa 3. */
export async function habilitarAgendaSiguiente() {
  await habilitarMes(mesSiguiente(mesDe(new Date())));
  refresh();
}
