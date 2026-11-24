import { describe, expect, it } from 'vitest';
import { Week } from '@definition/week_type';
import { SchedWeekType } from '@definition/schedules';
import {
  esHoraValida,
  horaFinDeSemana,
  horaPropiaFinDeSemana,
  listaFinDeSemana,
  parteFinDeSemanaCuenta,
  tipoFinDeSemana,
  tituloReunionEspecial,
} from './reunion_especial';

/**
 * La reunión especial del 29 de noviembre de 2026: visita del representante de
 * la central mundial, retransmitida. Sin discurso público ni Estudio de La
 * Atalaya, a las 18:00 en vez de a las 18:30, con presidente y las dos
 * oraciones de la congregación.
 */
const semana = (
  tipo: Week,
  extra: Partial<SchedWeekType['weekend_meeting']> = {}
) =>
  ({
    weekend_meeting: {
      week_type: [{ type: 'main', value: tipo, updatedAt: '' }],
      ...extra,
    },
  }) as unknown as SchedWeekType;

describe('la reunión especial', () => {
  it('se reconoce por el tipo de semana de esa vista', () => {
    expect(tipoFinDeSemana(semana(Week.SPECIAL_MEETING), 'main')).toBe(
      Week.SPECIAL_MEETING
    );
    expect(tipoFinDeSemana(undefined, 'main')).toBe(Week.NORMAL);
    expect(tipoFinDeSemana(semana(Week.SPECIAL_MEETING), 'grupo')).toBe(
      Week.NORMAL
    );
  });

  it('solo cuentan el presidente y las dos oraciones', () => {
    const t = Week.SPECIAL_MEETING;

    expect(parteFinDeSemanaCuenta(t, 'WM_Chairman')).toBe(true);
    expect(parteFinDeSemanaCuenta(t, 'WM_OpeningPrayer')).toBe(true);
    expect(parteFinDeSemanaCuenta(t, 'WM_ClosingPrayer')).toBe(true);

    // Lo que quedó puesto de antes no cuenta: ni el orador, ni La Atalaya.
    expect(parteFinDeSemanaCuenta(t, 'WM_Speaker_Part1')).toBe(false);
    expect(parteFinDeSemanaCuenta(t, 'WM_Speaker_Part2')).toBe(false);
    expect(parteFinDeSemanaCuenta(t, 'WM_SubstituteSpeaker')).toBe(false);
    expect(parteFinDeSemanaCuenta(t, 'WM_WTStudy_Conductor')).toBe(false);
    expect(parteFinDeSemanaCuenta(t, 'WM_WTStudy_Reader')).toBe(false);
    expect(parteFinDeSemanaCuenta(t, 'WM_CircuitOverseer')).toBe(false);

    // Los discursos de nuestros oradores fuera son del programa de otros.
    expect(parteFinDeSemanaCuenta(t, 'WM_Speaker_Outgoing')).toBe(true);

    // Y la reunión de entre semana de esa semana sigue igual.
    expect(parteFinDeSemanaCuenta(t, 'MM_Chairman_A')).toBe(true);
  });

  it('en cualquier otra semana cuenta todo, como siempre', () => {
    expect(parteFinDeSemanaCuenta(Week.NORMAL, 'WM_WTStudy_Reader')).toBe(true);
    expect(parteFinDeSemanaCuenta(Week.CO_VISIT, 'WM_Speaker_Part1')).toBe(
      true
    );
  });
});

describe('la hora de la reunión de fin de semana', () => {
  const conHora = (tipo: Week, hora: string) =>
    semana(tipo, {
      start_time: [{ type: 'main', value: hora, updatedAt: '' }],
    });

  it('la reunión especial empieza a su hora', () => {
    expect(
      horaFinDeSemana(conHora(Week.SPECIAL_MEETING, '18:00'), 'main', '18:30')
    ).toBe('18:00');
  });

  it('sin hora propia, la de siempre', () => {
    expect(horaFinDeSemana(semana(Week.SPECIAL_MEETING), 'main', '18:30')).toBe(
      '18:30'
    );
    expect(
      horaFinDeSemana(conHora(Week.SPECIAL_MEETING, ''), 'main', '18:30')
    ).toBe('18:30');
  });

  it('una hora mal escrita no manda', () => {
    expect(
      horaFinDeSemana(conHora(Week.SPECIAL_MEETING, '25:00'), 'main', '18:30')
    ).toBe('18:30');
    expect(esHoraValida('18:00')).toBe(true);
    expect(esHoraValida('8:00')).toBe(false);
    expect(esHoraValida(undefined)).toBe(false);
  });

  it('si la semana deja de ser especial, vuelve la hora de siempre', () => {
    // La hora se quedó guardada, pero el editor ya no la enseña: no puede
    // seguir mandando sin que nadie la vea.
    expect(
      horaFinDeSemana(conHora(Week.NORMAL, '18:00'), 'main', '18:30')
    ).toBe('18:30');
  });
});

describe('el título de la reunión especial', () => {
  it('tal como se anuncia, sin espacios de más', () => {
    expect(
      tituloReunionEspecial(
        semana(Week.SPECIAL_MEETING, {
          special_meeting: [
            {
              type: 'main',
              value:
                '  Visita del hermano Gajus Glockentin, representante de la central mundial ',
              updatedAt: '',
            },
          ],
        }),
        'main'
      )
    ).toBe(
      'Visita del hermano Gajus Glockentin, representante de la central mundial'
    );
    expect(tituloReunionEspecial(semana(Week.SPECIAL_MEETING), 'main')).toBe(
      ''
    );
  });
});

describe('lo guardado que no se entiende', () => {
  // El 22-nov-2026: móviles que recibieron la semana con la versión anterior
  // guardaron el título y la hora tal como viajan, cifrados. Ya actualizados,
  // `.find` sobre ese texto tiraba la app entera al abrir la semana.
  const CIFRADO = 'U2FsdGVkX1+abcdefghijklmnopqrstuvwxyz0123456789==';

  const rara = (valor: unknown) =>
    semana(Week.SPECIAL_MEETING, {
      special_meeting: valor,
      start_time: valor,
    } as unknown as Partial<SchedWeekType['weekend_meeting']>);

  it('no rompe nada: la hora de siempre y sin título', () => {
    for (const valor of [
      CIFRADO,
      '',
      42,
      true,
      { type: 'main', value: '18:00', updatedAt: '' },
      [null, 7, 'texto'],
      [{ type: 'main', value: 1800, updatedAt: '' }],
    ]) {
      expect(horaFinDeSemana(rara(valor), 'main', '18:30')).toBe('18:30');
      expect(horaPropiaFinDeSemana(rara(valor), 'main')).toBe('');
      expect(tituloReunionEspecial(rara(valor), 'main')).toBe('');
    }
  });

  it('un tipo de semana ilegible es una semana normal', () => {
    const semanaRara = {
      weekend_meeting: { week_type: CIFRADO },
    } as unknown as SchedWeekType;

    expect(tipoFinDeSemana(semanaRara, 'main')).toBe(Week.NORMAL);
    expect(horaFinDeSemana(semanaRara, 'main', '18:30')).toBe('18:30');
  });

  it('para editar, una lista vacía en vez del texto', () => {
    expect(listaFinDeSemana(CIFRADO as unknown as string[])).toEqual([]);
    expect(listaFinDeSemana(undefined)).toEqual([]);
    expect(listaFinDeSemana(null)).toEqual([]);

    const lista = [{ type: 'main', value: '18:00', updatedAt: '' }];
    expect(listaFinDeSemana(lista)).toBe(lista);
  });

  it('lo que sí se entiende sigue mandando', () => {
    const buena = semana(Week.SPECIAL_MEETING, {
      special_meeting: [{ type: 'main', value: ' Visita ', updatedAt: '' }],
      start_time: [{ type: 'main', value: '18:00', updatedAt: '' }],
    });

    expect(horaFinDeSemana(buena, 'main', '18:30')).toBe('18:00');
    expect(horaPropiaFinDeSemana(buena, 'main')).toBe('18:00');
    expect(tituloReunionEspecial(buena, 'main')).toBe('Visita');
  });
});
