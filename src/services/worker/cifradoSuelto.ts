import { SchedWeekType } from '@definition/schedules';
import { decryptData } from '@services/encryption';

/**
 * LO QUE UN MÓVIL GUARDÓ CIFRADO PORQUE AÚN NO SABÍA DESCIFRARLO.
 *
 * Un campo nuevo del mapa de cifrado nace cifrado (ver `special_meeting` en
 * `table_encryption_map.ts`). Un móvil que todavía va con la versión anterior lo
 * recibe, no sabe que tiene que descifrarlo y lo guarda tal cual: el texto
 * cifrado que viaja por la red, «U2FsdGVkX1…». Al actualizarse, la versión
 * nueva no vuelve a pedir esa semana —para el servidor ya la tiene—, así que el
 * texto se queda ahí en vez de la lista que la app espera.
 *
 * Pasó el 22-nov-2026 con la reunión especial del 29. El secretario la preparó
 * por la tarde; los móviles que abrieron la app con la versión vieja todavía en
 * caché sincronizaron, guardaron cifrados el título y la hora, y en cuanto se
 * actualizaron la app se caía entera al abrir esa semana.
 *
 * Aquí se descifra lo que quedó así, con el mismo código de acceso con el que
 * se descifra todo lo demás. Solo esos campos, solo si son texto cifrado y solo
 * si lo que sale es una lista: cualquier otra cosa se deja como estaba, que la
 * app ya sabe leer como «no hay nada» (`listaFinDeSemana`). Nunca se borra: si
 * se borrara aquí y luego este móvil editara la semana, subiría la semana sin el
 * título y se lo quitaría a todos.
 */

/** Los campos de `weekend_meeting` que nacieron cifrados. */
export const CAMPOS_NUEVOS_FIN_DE_SEMANA = [
  'special_meeting',
  'start_time',
] as const;

/** Así empieza todo lo que cifra crypto-es con frase («Salted__» en base64). */
const PREFIJO_CIFRADO = 'U2FsdGVkX1';

/**
 * Como mucho, las capas que se intentan quitar. Lo normal es una, como mucho
 * dos; el tope solo está para no dar vueltas sin fin con algo raro. Comprobar
 * si queda otra capa es mirar cómo empieza un texto, así que sale gratis.
 */
const MAX_CAPAS = 10;

const esCifrado = (valor: unknown): valor is string =>
  typeof valor === 'string' && valor.startsWith(PREFIJO_CIFRADO);

/**
 * Lo descifra hasta llegar a algo que ya no sea texto cifrado, o `undefined`
 * si no se puede (otra clave, texto roto).
 *
 * Puede haber más de una capa: un móvil que lo guardó cifrado y después subió
 * esa semana con la versión que ya conoce el campo lo vuelve a cifrar encima.
 * Cada capa es lo mismo que hace `decryptObject` con un campo: descifrar y
 * leer el JSON.
 */
const descifrarCapas = (valor: string, accessCode: string): unknown => {
  let actual: unknown = valor;

  for (let capa = 0; capa < MAX_CAPAS && esCifrado(actual); capa++) {
    try {
      actual = JSON.parse(
        decryptData(actual, accessCode, 'weekend_meeting', 'sched')
      );
    } catch {
      return undefined;
    }
  }

  return esCifrado(actual) ? undefined : actual;
};

/**
 * La semana con esos campos ya descifrados, o `null` si no había nada que
 * arreglar.
 *
 * No toca `updatedAt`: no es una edición, es leer bien lo que ya había. Así
 * no sube nada nuevo al servidor ni le gana a la copia de nadie.
 */
export const repararCifradoSueltoFinDeSemana = (
  semana: SchedWeekType,
  accessCode: string
): SchedWeekType | null => {
  const finDeSemana = semana?.weekend_meeting as
    | Record<string, unknown>
    | undefined;

  if (!finDeSemana || typeof finDeSemana !== 'object') return null;

  let reparada: SchedWeekType | null = null;

  for (const campo of CAMPOS_NUEVOS_FIN_DE_SEMANA) {
    const valor = finDeSemana[campo];

    if (!esCifrado(valor)) continue;

    const descifrado = descifrarCapas(valor, accessCode);

    if (!Array.isArray(descifrado)) continue;

    reparada ??= structuredClone(semana);

    (reparada.weekend_meeting as Record<string, unknown>)[campo] = descifrado;
  }

  return reparada;
};
