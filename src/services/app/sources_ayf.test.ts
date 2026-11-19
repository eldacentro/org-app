import { describe, expect, it } from 'vitest';
import { AssignmentCode } from '@definition/assignment';
import { SourceWeekType } from '@definition/sources';
import {
  repararTiposAYF,
  tipoDeParteAYF,
  tipoDeParteAYFSegura,
} from './sources';

/**
 * De qué tipo es cada parte de «Seamos mejores maestros».
 *
 * De esto depende que una parte de estudiante se pueda asignar a una hermana:
 * si no se reconoce, cae en «Análisis con el auditorio», que es de hermanos, y
 * la hermana deja de aparecer en la lista sin que nada lo explique. Pasó con
 * todo noviembre de 2026.
 */

/** Las etiquetas que la app tiene en español, tal cual las monta Dexie. */
const LISTA = [
  {
    label: 'Empiece conversaciones',
    value: AssignmentCode.MM_StartingConversation,
  },
  { label: 'Haga revisitas', value: AssignmentCode.MM_FollowingUp },
  { label: 'Haga discípulos', value: AssignmentCode.MM_MakingDisciples },
  {
    label: 'Explique sus creencias',
    value: AssignmentCode.MM_ExplainingBeliefs,
  },
  { label: 'Discurso', value: AssignmentCode.MM_Talk },
  { label: 'Análisis con el auditorio', value: AssignmentCode.MM_Discussion },
];

describe('el tipo de una parte de Seamos mejores maestros', () => {
  it('reconoce la redacción de siempre', () => {
    expect(tipoDeParteAYF('Empiece conversaciones', LISTA)).toBe(
      AssignmentCode.MM_StartingConversation
    );
    expect(tipoDeParteAYF('Discurso', LISTA)).toBe(AssignmentCode.MM_Talk);
  });

  // El material cambió de redacción el 2 de noviembre de 2026. Sin esto,
  // noviembre entero se volvía «Análisis con el auditorio» y no se podía poner
  // a ninguna hermana.
  it('reconoce la redacción nueva, en primera persona del plural', () => {
    expect(tipoDeParteAYF('Empecemos conversaciones', LISTA)).toBe(
      AssignmentCode.MM_StartingConversation
    );
    expect(tipoDeParteAYF('Hagamos revisitas', LISTA)).toBe(
      AssignmentCode.MM_FollowingUp
    );
    expect(tipoDeParteAYF('Hagamos discípulos', LISTA)).toBe(
      AssignmentCode.MM_MakingDisciples
    );
    expect(tipoDeParteAYF('Expliquemos nuestras creencias', LISTA)).toBe(
      AssignmentCode.MM_ExplainingBeliefs
    );
  });

  it('no se cae por una tilde, una mayúscula o un espacio de más', () => {
    expect(tipoDeParteAYF('  hagamos discipulos ', LISTA)).toBe(
      AssignmentCode.MM_MakingDisciples
    );
    expect(tipoDeParteAYF('HAGAMOS  REVISITAS', LISTA)).toBe(
      AssignmentCode.MM_FollowingUp
    );
  });

  it('se come el espacio de ancho cero que cuela el material', () => {
    expect(tipoDeParteAYF('Empecemos​ conversaciones', LISTA)).toBe(
      AssignmentCode.MM_StartingConversation
    );
  });

  // «¿Qué dirías?» es de verdad un análisis con el auditorio, así que el
  // comodín acierta. Lo que no puede es tragarse una parte de estudiante.
  it('lo que no reconoce sigue siendo análisis con el auditorio', () => {
    expect(tipoDeParteAYF('¿Qué dirías?', LISTA)).toBe(
      AssignmentCode.MM_Discussion
    );
    expect(tipoDeParteAYF('', LISTA)).toBe(AssignmentCode.MM_Discussion);
  });
});

/**
 * La reunión del 23 de diciembre de 2026 apareció con sus tres partes de
 * estudiante convertidas en «Análisis con el auditorio»: ponía «Hermano», no
 * salía la casilla del auxiliar y las hermanas asignadas no se veían. Lo cambió
 * una importación hecha con una app vieja o con datos malos.
 */
describe('una parte de estudiante no se vuelve análisis con el auditorio', () => {
  it('si la etiqueta llega vacía o no se reconoce, manda el título', () => {
    expect(tipoDeParteAYFSegura('', '4. Empecemos conversaciones', LISTA)).toBe(
      AssignmentCode.MM_StartingConversation
    );
    expect(tipoDeParteAYFSegura('???', '5. Hagamos revisitas', LISTA)).toBe(
      AssignmentCode.MM_FollowingUp
    );
    expect(tipoDeParteAYFSegura('', '6. Discurso', LISTA)).toBe(
      AssignmentCode.MM_Talk
    );
  });

  it('un análisis con el auditorio de verdad se queda como está', () => {
    expect(tipoDeParteAYFSegura('¿Qué dirías?', '6. ¿Qué dirías?', LISTA)).toBe(
      AssignmentCode.MM_Discussion
    );
    expect(
      tipoDeParteAYFSegura(
        'Análisis con el auditorio',
        '6. Análisis con el auditorio',
        LISTA
      )
    ).toBe(AssignmentCode.MM_Discussion);
  });

  it('si la etiqueta ya dice lo que es, el título no la cambia', () => {
    expect(
      tipoDeParteAYFSegura('Discurso', '6. Hagamos discípulos', LISTA)
    ).toBe(AssignmentCode.MM_Talk);
  });
});

describe('una semana que llega con las partes de estudiante mal', () => {
  const parte = (titulo: string, tipo: number, tipoInglés = tipo) => ({
    src: { S: '' },
    time: { S: 3 },
    title: { S: titulo },
    type: { E: tipoInglés, S: tipo },
  });

  const semana = (
    partes: ReturnType<typeof parte>[],
    weekOf = '2026/12/21'
  ): SourceWeekType =>
    ({
      weekOf,
      midweek_meeting: {
        ayf_count: { S: partes.length },
        ...Object.fromEntries(
          partes.map((valor, indice) => [`ayf_part${indice + 1}`, valor])
        ),
        ayf_part4: { type: {}, title: {}, src: {}, time: {} },
      },
    }) as unknown as SourceWeekType;

  const D = AssignmentCode.MM_Discussion;

  it('el 23 de diciembre: las tres vuelven a ser de estudiante', () => {
    const mala = semana([
      parte('4. Empecemos conversaciones', D),
      parte('5. Hagamos revisitas', D),
      parte('6. Hagamos discípulos', D),
    ]);

    const arreglada = repararTiposAYF(mala, 'S', LISTA);

    expect(arreglada?.midweek_meeting.ayf_part1.type.S).toBe(
      AssignmentCode.MM_StartingConversation
    );
    expect(arreglada?.midweek_meeting.ayf_part2.type.S).toBe(
      AssignmentCode.MM_FollowingUp
    );
    expect(arreglada?.midweek_meeting.ayf_part3.type.S).toBe(
      AssignmentCode.MM_MakingDisciples
    );

    // La semana de partida no se toca: se devuelve una copia.
    expect(mala.midweek_meeting.ayf_part1.type.S).toBe(D);
  });

  it('solo el idioma de los materiales', () => {
    const arreglada = repararTiposAYF(
      semana([parte('4. Empecemos conversaciones', D, D)]),
      'S',
      LISTA
    );

    expect(arreglada?.midweek_meeting.ayf_part1.type.S).toBe(
      AssignmentCode.MM_StartingConversation
    );
    expect(arreglada?.midweek_meeting.ayf_part1.type.E).toBe(D);
  });

  it('el «¿Qué dirías?» del 14 de diciembre se queda como está', () => {
    expect(
      repararTiposAYF(
        semana(
          [
            parte(
              '4. Empecemos conversaciones',
              AssignmentCode.MM_StartingConversation
            ),
            parte('5. Hagamos revisitas', AssignmentCode.MM_FollowingUp),
            parte('6. ¿Qué dirías?', D),
          ],
          '2026/12/14'
        ),
        'S',
        LISTA
      )
    ).toBeNull();
  });

  it('nunca cambia una parte de estudiante por otra', () => {
    expect(
      repararTiposAYF(
        semana([
          parte('4. Hagamos revisitas', AssignmentCode.MM_StartingConversation),
        ]),
        'S',
        LISTA
      )
    ).toBeNull();
  });

  it('una semana sin reunión de entre semana no rompe nada', () => {
    expect(
      repararTiposAYF(
        { weekOf: '2026/12/21' } as unknown as SourceWeekType,
        'S',
        LISTA
      )
    ).toBeNull();
  });
});
