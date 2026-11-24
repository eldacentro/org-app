import { Week } from '@definition/week_type';
import { SchedWeekType } from '@definition/schedules';

/**
 * LA REUNIÓN ESPECIAL DEL FIN DE SEMANA (`Week.SPECIAL_MEETING`).
 *
 * El caso que la trajo: el 29 de noviembre de 2026 Elda Centro ve retransmitida
 * la visita del hermano Gajus Glockentin, representante de la central mundial.
 * Ese fin de semana no hay discurso público ni Estudio de La Atalaya —van dentro
 * del programa—, la reunión empieza a las 18:00 en vez de a las 18:30, y las dos
 * oraciones las hacen hermanos de la congregación en las pausas del principio y
 * del final. Así se anunció la anterior, el 26 de abril:
 *
 *     18:00  Presidencia y oración: …
 *     18:05  Reunión especial. «Visita del hermano … de la central mundial»
 *            Oración: …
 *
 * Con la app de antes el secretario no podía quitar La Atalaya del programa ni
 * cambiar la hora de esa semana.
 *
 * Aquí está lo que decide qué cuenta esa semana. No depende de la tienda de la
 * app, así que se prueba en Node.
 */

/** Lo que dura la apertura (presidente y oración) antes del programa. */
export const REUNION_ESPECIAL_MINUTOS_APERTURA = 5;

/**
 * Las únicas partes del fin de semana que existen en una reunión especial.
 *
 * Los discursos que dan nuestros oradores en OTRAS congregaciones no entran
 * aquí: son del programa de aquellas, no de esta reunión.
 */
export const PARTES_REUNION_ESPECIAL: readonly string[] = [
  'WM_Chairman',
  'WM_OpeningPrayer',
  'WM_ClosingPrayer',
];

type Semana = Pick<SchedWeekType, 'weekend_meeting'> | undefined | null;

/**
 * La lista guardada, o una vacía si lo guardado no es una lista.
 *
 * NUNCA se da por hecho que lo sea. El 22-nov-2026 varios móviles recibieron la
 * reunión especial estando aún en la versión anterior: esa versión no conocía
 * estos campos, no los sabía descifrar y los guardó tal cual, como el texto
 * cifrado que viaja por la red. Ya actualizados, la app se encontraba un texto
 * donde esperaba una lista y `.find` la tiraba entera al abrir esa semana
 * («start_time.find is not a function»). Lo que no se entiende se trata como si
 * no estuviera —la hora de siempre, sin título— hasta que la sincronización lo
 * descifra (`repararCifradoSueltoFinDeSemana`, en el worker).
 */
export const listaFinDeSemana = <T>(valor: T[] | undefined | null): T[] =>
  Array.isArray(valor) ? valor : [];

/** El registro de esa vista en una lista `{ type, value, updatedAt }`. */
const registroDeVista = <T extends { type: string }>(
  lista: T[] | undefined | null,
  dataView: string
): T | undefined =>
  listaFinDeSemana(lista).find(
    (record) =>
      record !== null && typeof record === 'object' && record.type === dataView
  );

/** El texto del registro, o '' si lo que hay no es texto. */
const textoDe = (valor: unknown) => (typeof valor === 'string' ? valor : '');

/** El tipo de la reunión de fin de semana de esa semana, para esa vista. */
export const tipoFinDeSemana = (schedule: Semana, dataView: string): Week =>
  registroDeVista(schedule?.weekend_meeting?.week_type, dataView)?.value ??
  Week.NORMAL;

export const esReunionEspecial = (schedule: Semana, dataView: string) =>
  tipoFinDeSemana(schedule, dataView) === Week.SPECIAL_MEETING;

/**
 * ¿Existe esa asignación del fin de semana en una semana de este tipo?
 *
 * En una reunión especial puede quedar guardado de antes un orador o un lector
 * de La Atalaya. Se conserva —si se vuelve a cambiar el tipo de semana, ahí
 * sigue—, pero no cuenta: no sale en «Mis asignaciones», no avisa a nadie y no
 * pesa en el reparto.
 */
export const parteFinDeSemanaCuenta = (weekType: Week, key: string) => {
  if (weekType !== Week.SPECIAL_MEETING) return true;

  if (!key.startsWith('WM_')) return true;

  if (key === 'WM_Speaker_Outgoing') return true;

  return PARTES_REUNION_ESPECIAL.includes(key);
};

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** ¿Es una hora «HH:mm» de verdad? */
export const esHoraValida = (valor: string | undefined | null) =>
  HORA.test(valor ?? '');

/**
 * La hora guardada en esa semana para esa vista, tal cual ('' si no hay).
 *
 * Es lo que tiene puesto el editor, sea o no reunión especial. Para saber a qué
 * hora empieza de verdad, `horaFinDeSemana`.
 */
export const horaPropiaFinDeSemana = (schedule: Semana, dataView: string) =>
  textoDe(registroDeVista(schedule?.weekend_meeting?.start_time, dataView)?.value);

/**
 * La hora de empezar de la reunión de fin de semana de esa semana.
 *
 * La suya solo si es una reunión especial y la tiene puesta; en cualquier otro
 * caso, la de Ajustes. Que una hora puesta en una reunión especial no se quede
 * pegada a la semana si luego se cambia el tipo: el editor solo la enseña en la
 * reunión especial, y una hora que no se ve no puede seguir mandando.
 */
export const horaFinDeSemana = (
  schedule: Semana,
  dataView: string,
  horaDeSiempre: string
) => {
  if (!esReunionEspecial(schedule, dataView)) return horaDeSiempre;

  const propia = horaPropiaFinDeSemana(schedule, dataView);

  return esHoraValida(propia) ? propia : horaDeSiempre;
};

/** El título de la reunión especial tal como se anuncia ('' si no tiene). */
export const tituloReunionEspecial = (schedule: Semana, dataView: string) =>
  textoDe(
    registroDeVista(schedule?.weekend_meeting?.special_meeting, dataView)?.value
  ).trim();
