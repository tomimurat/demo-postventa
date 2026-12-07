// Formatos para mostrar en pantalla, siempre en hora argentina.
import { partesART } from "./reglas";

const dos = (n: number) => String(n).padStart(2, "0");

/** "07/12" */
export function diaMes(d: Date): string {
  const p = partesART(d);
  return `${dos(p.dia)}/${dos(p.mes)}`;
}
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
/** "lun" */
export const diaSemana = (d: Date) => DIAS[partesART(d).diaSemana];
/** "07/12/2026" */
export const fecha = (d: Date) => `${diaMes(d)}/${partesART(d).anio}`;
/** "09:30" */
export function hora(d: Date): string {
  const p = partesART(d);
  return `${dos(p.hora)}:${dos(p.minuto)}`;
}
/** "07/12 09:30" */
export const fechaHora = (d: Date) => `${diaMes(d)} ${hora(d)}`;

/** Duración corta: "45 min", "3 h 10 min", "3 d 2 h". */
export function duracion(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}

/** "+54 9 11 5555-0101" a partir de "5491155550101". */
export function telefono(numero: string): string {
  const m = numero.match(/^54(9)(11)(\d{4})(\d{4})$/);
  return m ? `+54 ${m[1]} ${m[2]} ${m[3]}-${m[4]}` : `+${numero}`;
}

/** "+54 9 11 ****-0101": deja visibles solo los últimos 4 dígitos. */
export function telefonoEnmascarado(numero: string): string {
  const m = numero.match(/^54(9)(11)\d{4}(\d{4})$/);
  return m ? `+54 ${m[1]} ${m[2]} ****-${m[3]}` : `+${"*".repeat(Math.max(0, numero.length - 4))}${numero.slice(-4)}`;
}

/** "27.444.555" */
export function dni(valor: string): string {
  return valor.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** "27.***.555": primeros dígitos y últimos tres. */
export function dniEnmascarado(valor: string): string {
  const conPuntos = dni(valor).split(".");
  return conPuntos.map((parte, i) => (i === 0 || i === conPuntos.length - 1 ? parte : "***")).join(".");
}

/** "laura.gomez@ejemplo.com" → "l***@e***.com" */
export function emailEnmascarado(valor: string): string {
  const [usuario, dominio = ""] = valor.split("@");
  const punto = dominio.lastIndexOf(".");
  const nombre = punto > 0 ? dominio.slice(0, punto) : dominio;
  const tld = punto > 0 ? dominio.slice(punto) : "";
  return `${usuario.charAt(0)}***@${nombre.charAt(0)}***${tld}`;
}
