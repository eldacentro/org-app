import { describe, expect, it } from 'vitest';
import { SchedWeekType } from '@definition/schedules';
import { decryptObject, encryptObject } from '@services/encryption';
import {
  CAMPOS_NUEVOS_FIN_DE_SEMANA,
  repararCifradoSueltoFinDeSemana,
} from './cifradoSuelto';
import { isSameRecord, syncFromRemote } from './merge';

/**
 * Lo que pasó el 22-nov-2026, paso a paso y con el cifrado de verdad:
 *
 *  1. El secretario prepara la reunión especial: título y hora como listas.
 *  2. Al subir, `encryptObject` cifra cada lista entera en un texto.
 *  3. Un móvil con la versión anterior no conoce esos campos, no los descifra
 *     y guarda el texto tal cual.
 *  4. Ya actualizado, la app espera una lista y encuentra el texto.
 *
 * La reparación tiene que devolver exactamente las listas del paso 1.
 */

const ACCESS_CODE = 'clave-de-acceso-de-prueba';

const TITULO = [
  {
    type: 'main',
    value:
      'Visita del hermano Gajus Glockentin, representante de la central mundial',
    updatedAt: '2026-11-22T16:47:00.000Z',
  },
];

const HORA = [
  { type: 'main', value: '18:00', updatedAt: '2026-11-22T16:47:10.000Z' },
];

/** La semana tal como la deja el secretario en su móvil (paso 1). */
const semanaDelSecretario = () =>
  ({
    weekOf: '2026/11/23',
    updatedAt: '2026-11-22T16:47:44.003Z',
    weekend_meeting: {
      week_type: [{ type: 'main', value: 15, updatedAt: '' }],
      special_meeting: structuredClone(TITULO),
      start_time: structuredClone(HORA),
    },
  }) as unknown as SchedWeekType;

/** Lo que viaja por la red (paso 2). */
const cifrada = (semana: SchedWeekType) => {
  const copia = structuredClone(semana);
  encryptObject({ data: copia, table: 'sched', accessCode: ACCESS_CODE });
  return copia;
};

/**
 * Lo que guardó el móvil viejo (paso 3): todo lo que ya conocía, descifrado;
 * los dos campos nuevos, tal como llegaron.
 */
const guardadaPorElMovilViejo = () => {
  const red = cifrada(semanaDelSecretario());
  const local = structuredClone(red);

  decryptObject({ data: local, table: 'sched', accessCode: ACCESS_CODE });

  for (const campo of CAMPOS_NUEVOS_FIN_DE_SEMANA) {
    local.weekend_meeting[campo] = red.weekend_meeting[campo];
  }

  return local;
};

describe('lo que quedó cifrado en los programas', () => {
  it('el móvil viejo guardó texto donde va una lista (así empezó todo)', () => {
    const local = guardadaPorElMovilViejo();

    expect(typeof local.weekend_meeting.special_meeting).toBe('string');
    expect(typeof local.weekend_meeting.start_time).toBe('string');
    // Lo que ya conocía sí lo descifró.
    expect(local.weekend_meeting.week_type).toEqual([
      { type: 'main', value: 15, updatedAt: '' },
    ]);
  });

  it('se descifra y vuelven las listas del secretario, idénticas', () => {
    const local = guardadaPorElMovilViejo();

    const reparada = repararCifradoSueltoFinDeSemana(local, ACCESS_CODE);

    expect(reparada).not.toBeNull();
    expect(reparada.weekend_meeting.special_meeting).toEqual(TITULO);
    expect(reparada.weekend_meeting.start_time).toEqual(HORA);
  });

  it('no es una edición: la fecha de la semana no se mueve', () => {
    const local = guardadaPorElMovilViejo();

    const reparada = repararCifradoSueltoFinDeSemana(local, ACCESS_CODE);

    expect(reparada.updatedAt).toBe('2026-11-22T16:47:44.003Z');
    expect(reparada.weekend_meeting.week_type).toEqual(
      local.weekend_meeting.week_type
    );
  });

  it('no toca la semana original: devuelve una copia', () => {
    const local = guardadaPorElMovilViejo();
    const antes = structuredClone(local);

    repararCifradoSueltoFinDeSemana(local, ACCESS_CODE);

    expect(local).toEqual(antes);
  });

  it('también con dos capas: el texto guardado que se volvió a cifrar al subir', () => {
    // Un móvil con la versión que ya conoce el campo, pero con el texto viejo
    // guardado, lo cifra otra vez encima si sube esa semana.
    const local = guardadaPorElMovilViejo();
    const dosCapas = cifrada(local);

    // Quien la baja quita una capa (lo normal) y se queda otra vez con texto.
    decryptObject({ data: dosCapas, table: 'sched', accessCode: ACCESS_CODE });
    expect(typeof dosCapas.weekend_meeting.start_time).toBe('string');

    const reparada = repararCifradoSueltoFinDeSemana(dosCapas, ACCESS_CODE);

    expect(reparada.weekend_meeting.special_meeting).toEqual(TITULO);
    expect(reparada.weekend_meeting.start_time).toEqual(HORA);

    // Y si esas dos capas las guarda tal cual OTRO móvil viejo, se quitan las dos.
    const red = cifrada(guardadaPorElMovilViejo());
    const otroViejo = guardadaPorElMovilViejo();
    for (const campo of CAMPOS_NUEVOS_FIN_DE_SEMANA) {
      otroViejo.weekend_meeting[campo] = red.weekend_meeting[campo];
    }

    const reparadaDos = repararCifradoSueltoFinDeSemana(otroViejo, ACCESS_CODE);

    expect(reparadaDos.weekend_meeting.special_meeting).toEqual(TITULO);
    expect(reparadaDos.weekend_meeting.start_time).toEqual(HORA);
  });

  it('lo que ya está bien no se toca (null: nada que escribir)', () => {
    expect(
      repararCifradoSueltoFinDeSemana(semanaDelSecretario(), ACCESS_CODE)
    ).toBeNull();

    const sinCampos = {
      weekOf: '2026/11/30',
      weekend_meeting: { week_type: [] },
    } as unknown as SchedWeekType;
    expect(repararCifradoSueltoFinDeSemana(sinCampos, ACCESS_CODE)).toBeNull();

    const sinFinDeSemana = { weekOf: '2026/11/30' } as SchedWeekType;
    expect(
      repararCifradoSueltoFinDeSemana(sinFinDeSemana, ACCESS_CODE)
    ).toBeNull();
  });

  it('con otra clave o un texto roto no lanza ni borra: lo deja como estaba', () => {
    const local = guardadaPorElMovilViejo();

    expect(
      repararCifradoSueltoFinDeSemana(local, 'otra-clave-que-no-es')
    ).toBeNull();

    const rota = {
      weekOf: '2026/11/23',
      weekend_meeting: {
        special_meeting: 'U2FsdGVkX1+esto-no-es-nada',
        start_time: 'U2FsdGVkX1',
      },
    } as unknown as SchedWeekType;
    expect(repararCifradoSueltoFinDeSemana(rota, ACCESS_CODE)).toBeNull();
  });

  it('un texto cualquiera que no está cifrado no se toca', () => {
    const rara = {
      weekOf: '2026/11/23',
      weekend_meeting: { special_meeting: 'hola', start_time: '18:00' },
    } as unknown as SchedWeekType;

    expect(repararCifradoSueltoFinDeSemana(rara, ACCESS_CODE)).toBeNull();
  });

  it('si solo uno de los dos quedó cifrado, se arregla ese y el otro se respeta', () => {
    const local = guardadaPorElMovilViejo();
    local.weekend_meeting.special_meeting = structuredClone(TITULO);

    const reparada = repararCifradoSueltoFinDeSemana(local, ACCESS_CODE);

    expect(reparada.weekend_meeting.special_meeting).toEqual(TITULO);
    expect(reparada.weekend_meeting.start_time).toEqual(HORA);
  });
});

describe('al fusionar lo que llega del servidor', () => {
  // Cómo lo hace `dbRestoreSchedules`: descifrar y reparar ANTES de fusionar.
  const llegaDelServidor = (enLaRed: SchedWeekType) => {
    const semana = structuredClone(enLaRed);
    decryptObject({ data: semana, table: 'sched', accessCode: ACCESS_CODE });
    return repararCifradoSueltoFinDeSemana(semana, ACCESS_CODE) ?? semana;
  };

  /**
   * El servidor con dos capas: un móvil que tenía el texto guardado editó otra
   * cosa de esa semana y la subió (gana por fecha).
   */
  const servidorConDosCapas = () => {
    const movil = guardadaPorElMovilViejo();
    movil.updatedAt = '2026-11-23T09:00:00.000Z';
    return cifrada(movil);
  };

  it('una edición más nueva de aquí no se pierde', () => {
    // Aquí, el secretario cambia la hora y todavía no ha subido.
    const aqui = semanaDelSecretario();
    aqui.updatedAt = '2026-11-23T10:00:00.000Z';
    aqui.weekend_meeting.start_time = [
      { type: 'main', value: '17:45', updatedAt: '2026-11-23T10:00:00.000Z' },
    ];

    const remota = llegaDelServidor(servidorConDosCapas());
    expect(Array.isArray(remota.weekend_meeting.start_time)).toBe(true);

    const fusionada = syncFromRemote(structuredClone(aqui), remota);

    // Lista contra lista: gana la entrada más nueva, la de aquí.
    expect(fusionada.weekend_meeting.start_time).toEqual(
      aqui.weekend_meeting.start_time
    );
    expect(fusionada.weekend_meeting.special_meeting).toEqual(TITULO);
  });

  it('si aquí ya estaba bien, fusionar no cambia los campos (no hay escritura de más)', () => {
    const aqui = semanaDelSecretario();

    const fusionada = syncFromRemote(
      structuredClone(aqui),
      llegaDelServidor(servidorConDosCapas())
    );

    expect(
      isSameRecord(aqui.weekend_meeting, fusionada.weekend_meeting)
    ).toBe(true);
  });

  it('con muchas capas encima también se recupera', () => {
    let valor: unknown = structuredClone(HORA);

    for (let capa = 0; capa < 6; capa++) {
      const envoltorio = { weekend_meeting: { start_time: valor } };
      encryptObject({
        data: envoltorio,
        table: 'sched',
        accessCode: ACCESS_CODE,
      });
      valor = envoltorio.weekend_meeting.start_time;
    }

    const semana = {
      weekOf: '2026/11/23',
      weekend_meeting: { start_time: valor },
    } as unknown as SchedWeekType;

    expect(
      repararCifradoSueltoFinDeSemana(semana, ACCESS_CODE).weekend_meeting
        .start_time
    ).toEqual(HORA);
  });
});
