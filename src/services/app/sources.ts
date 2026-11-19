import { loadPub } from 'meeting-schedules-parser';
import { extractJwpubDocids, JwpubDocids } from './jwpub_docid_extractor';
import { store } from '@states/index';
import {
  ApplyMinistryType,
  CongregationBibleStudyType,
  LivingAsChristiansType,
  SourceAssignmentType,
  SourceWeekIncomingType,
  SourceWeekType,
} from '@definition/sources';
import { AssignmentCode } from '@definition/assignment';
import { assignmentTypeAYFOnlyState } from '@states/assignment';
import {
  dbSourcesGetAll,
  dbSourcesPutLocalOnly,
  dbSourcesSave,
} from '@services/dexie/sources';
import { dbAssignmentTypesAYF } from '@services/dexie/assignment';
import { dbSchedCheck } from '@services/dexie/schedules';
import { cookiesConsentState } from '@states/app';
import { getTranslation } from '@services/i18n/translation';
import { MeetingType } from '@definition/app';
import {
  JWLangState,
  sourcesJWAutoImportFrequencyState,
  sourcesJWAutoImportState,
} from '@states/settings';
import { addWeeks, formatDate, getWeekDate } from '@utils/date';
import { STORAGE_KEY } from '@constants/index';

/**
 * Qué ha traído de verdad una importación.
 *
 * Sin esto, importar un .jwpub que no aporta nada y uno que trae cinco
 * semanas se ven EXACTAMENTE igual: "Importado correctamente". Cuando algo no
 * cuadra —el archivo equivocado, un idioma que no toca, una publicación que el
 * lector no reconoce— no hay forma de saberlo desde la aplicación.
 */
export type SourcesImportResult = {
  /** Semanas con programa de la Guía de actividades. */
  midweek: number;
  /** Semanas con artículo de estudio de La Atalaya. */
  weekend: number;
  /** De cuántas se pudo guardar el identificador de semana/artículo. */
  withDocid: number;
};

export const sourcesImportEPUB = async (
  fileEPUB
): Promise<SourcesImportResult> => {
  const [data, docids] = await Promise.all([
    loadPub(fileEPUB),
    extractJwpubDocids(fileEPUB),
  ]);

  return await sourcesFormatAndSaveData(data, docids);
};

export const sourcesImportJW = async (dataJw) => {
  const result = await sourcesFormatAndSaveData(dataJw);

  const isAutoImportEnabled = store.get(sourcesJWAutoImportState);
  const cookiesConsent = store.get(cookiesConsentState);

  const autoImportFrequency = store.get(sourcesJWAutoImportFrequencyState);

  if (cookiesConsent && isAutoImportEnabled) {
    const nextSync = addWeeks(new Date(), autoImportFrequency);

    localStorage.setItem(STORAGE_KEY.source_import, nextSync.toISOString());
  }

  return result;
};

/**
 * CÓMO SE RECONOCE CADA PARTE DE «SEAMOS MEJORES MAESTROS».
 *
 * El material no trae un código: trae el NOMBRE de la parte, y la app lo
 * compara con su propia traducción para saber de cuál se trata. Si no casa
 * ninguna, cae en 127 («Análisis con el auditorio»), que es una parte de
 * hermanos.
 *
 * EL FALLO QUE ESTO ARREGLA (2026-10-07): a partir del 2 de noviembre de 2026
 * la edición ESPAÑOLA cambió la redacción a primera persona del plural
 * —«Empecemos conversaciones» donde antes decía «Empiece conversaciones»—. Como
 * la comparación era exacta, dejaron de casar las tres partes de estudiante de
 * golpe y noviembre entero se convirtió en «Análisis con el auditorio»: no se
 * podía poner a NINGUNA hermana en toda la sección. Comprobado contra el
 * material: 40 partes afectadas entre noviembre de 2026 y febrero de 2027.
 *
 * El inglés no cambió, así que esto es cosa de la traducción y no del arreglo.
 * Si otra lengua hace lo mismo, se añade aquí su línea y ya está.
 */
const ETIQUETAS_RENOMBRADAS: Record<string, AssignmentCode> = {
  // Español, desde el 2 de noviembre de 2026.
  'empecemos conversaciones': AssignmentCode.MM_StartingConversation,
  'hagamos revisitas': AssignmentCode.MM_FollowingUp,
  'hagamos discipulos': AssignmentCode.MM_MakingDisciples,
  'expliquemos nuestras creencias': AssignmentCode.MM_ExplainingBeliefs,
};

/**
 * Para comparar nombres de partes: sin tildes, sin mayúsculas, sin espacios de
 * más y sin el espacio de ancho cero que el material cuela a veces.
 */
const limpiarEtiqueta = (valor: string) =>
  (valor ?? '')
    .replace(/\u200B/g, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * De cómo el material llama a una parte, al código de asignación.
 *
 * Exportada para poder probarla: es la cuenta de la que depende que una parte
 * de estudiante se pueda asignar a una hermana.
 */
export const tipoDeParteAYF = (
  etiqueta: string,
  lista: { label: string; value: number }[]
): number => {
  const buscada = limpiarEtiqueta(etiqueta);

  if (buscada.length === 0) return AssignmentCode.MM_Discussion;

  const exacta = lista.find((tipo) => limpiarEtiqueta(tipo.label) === buscada);

  if (exacta) return exacta.value;

  // Lo último, igual que antes: una parte que no se reconoce se trata como
  // análisis con el auditorio.
  return ETIQUETAS_RENOMBRADAS[buscada] ?? AssignmentCode.MM_Discussion;
};

/** «4. Empecemos conversaciones» → «Empecemos conversaciones». */
const sinNumeroDeParte = (titulo: string) =>
  (titulo ?? '').replace(/^\s*\d+\s*[.)]\s*/, '');

/**
 * El tipo de una parte de estudiante sin que un dato malo la convierta en
 * «Análisis con el auditorio».
 *
 * Primero la etiqueta, como siempre. Si con ella sale análisis con el
 * auditorio —que es también lo que sale cuando la etiqueta llega vacía o no se
 * reconoce—, se mira el TÍTULO de la parte, que dice lo mismo con el número
 * delante. Una parte que de verdad es un análisis con el auditorio se llama así
 * o «¿Qué dirías?», su título no casa con ninguna otra y se queda como está.
 *
 * EL FALLO QUE ESTO EVITA (2026-11-18): la reunión del 23 de diciembre apareció
 * con sus tres partes de estudiante convertidas en análisis con el auditorio:
 * ponía «Hermano», no salía la casilla del auxiliar y las hermanas asignadas no
 * se veían. El 9 de noviembre estaba bien, y la app de ahora importa esa semana
 * bien por las dos vías (jw.org y .jwpub), así que la cambió una importación
 * hecha con una app vieja —de antes del arreglo del 7 de octubre— o con datos
 * que llegaron mal.
 */
export const tipoDeParteAYFSegura = (
  etiqueta: string,
  titulo: string,
  lista: { label: string; value: number }[]
): number => {
  const porEtiqueta = tipoDeParteAYF(etiqueta, lista);

  if (porEtiqueta !== AssignmentCode.MM_Discussion) return porEtiqueta;

  const porTitulo = tipoDeParteAYF(sinNumeroDeParte(titulo), lista);

  return porTitulo !== AssignmentCode.MM_Discussion ? porTitulo : porEtiqueta;
};

const remapAssignmentType = (week: string, type: number) => {
  if (week < '2024/01/01') {
    return type;
  }

  switch (type) {
    case 101:
      return 123;
    case 102:
      return 124;
    default:
      return type;
  }
};

const PARTES_AYF = [
  'ayf_part1',
  'ayf_part2',
  'ayf_part3',
  'ayf_part4',
] as const;

/**
 * Arregla una semana que tenga una parte de estudiante convertida en «Análisis
 * con el auditorio» cuando su título dice claramente lo que es (ver
 * `tipoDeParteAYFSegura`). Devuelve la semana arreglada, o `null` si no había
 * nada que arreglar.
 *
 * Solo toca el idioma de los materiales (`lang`), que es el de la lista de
 * tipos, y solo cambia un análisis con el auditorio por otra cosa: nunca al
 * revés ni entre dos partes de estudiante.
 */
export const repararTiposAYF = (
  source: SourceWeekType,
  lang: string,
  lista: { label: string; value: number }[]
): SourceWeekType | null => {
  const midweek = source?.midweek_meeting;

  if (!midweek) return null;

  let arreglada: SourceWeekType | null = null;

  for (const parte of PARTES_AYF) {
    const ayf = midweek[parte] as ApplyMinistryType | undefined;

    if (ayf?.type?.[lang] !== AssignmentCode.MM_Discussion) continue;

    const titulo = ayf.title?.[lang];

    if (!titulo) continue;

    const tipo = remapAssignmentType(
      source.weekOf,
      tipoDeParteAYFSegura('', titulo, lista)
    );

    if (tipo === AssignmentCode.MM_Discussion) continue;

    arreglada ??= structuredClone(source);

    (arreglada.midweek_meeting[parte] as ApplyMinistryType).type[lang] = tipo;
  }

  return arreglada;
};

/**
 * Pasa `repararTiposAYF` por todas las semanas guardadas en este dispositivo.
 * Se llama al terminar cada sincronización.
 *
 * Lo que arregla se queda en este dispositivo: no se marca para subir. Así no
 * hay forma de que dos móviles se pasen el arreglo de uno a otro sin fin, y lo
 * que tenga mal el servidor se corrige solo con la próxima importación de
 * cualquier móvil al día. Mientras tanto, cada móvil al día lo ve bien.
 *
 * Nunca lanza: un fallo aquí no puede dejar a medias el resto de lo que se
 * rehace al sincronizar.
 */
export const sourcesRepararTiposAYF = async () => {
  try {
    const lang = store.get(JWLangState);

    if (!lang) return 0;

    // La lista sale de la base y no del estado de la app, que al terminar de
    // sincronizar puede ir un instante por detrás.
    const lista = (await dbAssignmentTypesAYF()).map((tipo) => ({
      label: tipo.assignment_type_name?.[lang.toUpperCase()] ?? '',
      value: tipo.code,
    }));

    const semanas = await dbSourcesGetAll();

    const arregladas = semanas
      .map((semana) => repararTiposAYF(semana, lang, lista))
      .filter((semana): semana is SourceWeekType => semana !== null);

    if (arregladas.length === 0) return 0;

    await dbSourcesPutLocalOnly(arregladas);

    console.warn(
      `[materiales] ${arregladas.length} semana(s) con partes de estudiante convertidas en análisis con el auditorio: arregladas en este dispositivo.`,
      arregladas.map((semana) => semana.weekOf)
    );

    return arregladas.length;
  } catch (error) {
    console.error('[materiales] no se pudieron revisar las partes:', error);

    return 0;
  }
};

const sourcesFormatAndSaveData = async (
  data: SourceWeekIncomingType[],
  docids?: JwpubDocids
): Promise<SourcesImportResult> => {
  const source_lang = store.get(JWLangState);
  const assTypeList = store.get(assignmentTypeAYFOnlyState);

  // De dónde viene esta importación. Los identificadores de semana solo los
  // trae el .jwpub, así que su presencia distingue las dos vías.
  const origen = {
    type: (docids ? 'jwpub' : 'jw') as 'jw' | 'jwpub',
    updatedAt: new Date().toISOString(),
    // Un .jwpub trae UN número, así que todas sus semanas comparten éste. Va
    // aquí y no en la semana porque es una propiedad de la importación: quién
    // trajo este material y de qué número.
    ...(docids?.numero && { issue: docids.numero }),
  };

  // Cada archivo trae una publicación: la Guía va por su cuenta y La Atalaya
  // por la suya. Se lleva la cuenta por separado para que el índice de los
  // identificadores cuadre con las semanas de ESA publicación.
  let indiceMWB = 0;
  let indiceW = 0;

  const result: SourcesImportResult = { midweek: 0, weekend: 0, withDocid: 0 };

  for (const src of data) {
    const obj = {} as SourceWeekType;

    const isMWB = Object.keys(src).includes('mwb_week_date_locale');
    const isW = Object.keys(src).includes('w_study_date_locale');

    obj.weekOf = src.mwb_week_date || src.w_study_date || src.week_date;

    const mondayDate = formatDate(
      getWeekDate(new Date(obj.weekOf)),
      'yyyy/MM/dd'
    );

    if (mondayDate === obj.weekOf) {
      if (isMWB) {
        let assType: number;

        obj.midweek_meeting = {} as SourceWeekType['midweek_meeting'];

        obj.midweek_meeting.week_date_locale = {
          [source_lang]: src.mwb_week_date_locale,
        };
        obj.midweek_meeting.weekly_bible_reading = {
          [source_lang]: src.mwb_weekly_bible_reading,
        };
        obj.midweek_meeting.song_first = {
          [source_lang]: src.mwb_song_first.toString(),
        };
        obj.midweek_meeting.tgw_talk = {
          src: { [source_lang]: src.mwb_tgw_talk_title },
          time: { default: 10, override: [] },
        };
        obj.midweek_meeting.tgw_gems = {
          title: { [source_lang]: src.mwb_tgw_gems_title },
          time: { default: 10, override: [] },
        };
        obj.midweek_meeting.tgw_bible_reading = {
          src: { [source_lang]: src.mwb_tgw_bread },
          title: { [source_lang]: src.mwb_tgw_bread_title },
        };

        const cnAYF = src.mwb_ayf_count;
        obj.midweek_meeting.ayf_count = { [source_lang]: src.mwb_ayf_count };

        assType = tipoDeParteAYFSegura(
          src.mwb_ayf_part1_type,
          src.mwb_ayf_part1_title,
          assTypeList
        );

        assType = remapAssignmentType(obj.weekOf, assType);

        obj.midweek_meeting.ayf_part1 = {
          src: { [source_lang]: src.mwb_ayf_part1 },
          time: { [source_lang]: src.mwb_ayf_part1_time },
          title: { [source_lang]: src.mwb_ayf_part1_title },
          type: { [source_lang]: assType },
        };

        if (cnAYF > 1) {
          assType = tipoDeParteAYFSegura(
            src.mwb_ayf_part2_type,
            src.mwb_ayf_part2_title,
            assTypeList
          );

          assType = remapAssignmentType(obj.weekOf, assType);

          obj.midweek_meeting.ayf_part2 = {
            src: { [source_lang]: src.mwb_ayf_part2 },
            time: { [source_lang]: src.mwb_ayf_part2_time },
            title: { [source_lang]: src.mwb_ayf_part2_title },
            type: { [source_lang]: assType },
          };
        }

        if (cnAYF > 2) {
          assType = tipoDeParteAYFSegura(
            src.mwb_ayf_part3_type,
            src.mwb_ayf_part3_title,
            assTypeList
          );

          assType = remapAssignmentType(obj.weekOf, assType);

          obj.midweek_meeting.ayf_part3 = {
            src: { [source_lang]: src.mwb_ayf_part3 },
            time: { [source_lang]: src.mwb_ayf_part3_time },
            title: { [source_lang]: src.mwb_ayf_part3_title },
            type: { [source_lang]: assType },
          };
        }

        if (cnAYF > 3) {
          assType = tipoDeParteAYFSegura(
            src.mwb_ayf_part4_type,
            src.mwb_ayf_part4_title,
            assTypeList
          );

          assType = remapAssignmentType(obj.weekOf, assType);

          obj.midweek_meeting.ayf_part4 = {
            src: { [source_lang]: src.mwb_ayf_part4 },
            time: { [source_lang]: src.mwb_ayf_part4_time },
            title: { [source_lang]: src.mwb_ayf_part4_title },
            type: { [source_lang]: assType },
          };
        }

        obj.midweek_meeting.song_middle = {
          [source_lang]: src.mwb_song_middle.toString(),
        };
        obj.midweek_meeting.lc_count = {
          default: { [source_lang]: src.mwb_lc_count },
          override: [],
        };
        obj.midweek_meeting.lc_part1 = {
          title: {
            default: { [source_lang]: src.mwb_lc_part1_title },
            override: [],
          },
          time: {
            default: { [source_lang]: src.mwb_lc_part1_time },
            override: [],
          },
          desc: {
            default: { [source_lang]: src.mwb_lc_part1_content },
            override: [],
          },
        };

        if (src.mwb_lc_count > 1) {
          obj.midweek_meeting.lc_part2 = {
            title: {
              default: { [source_lang]: src.mwb_lc_part2_title },
              override: [],
            },
            time: {
              default: { [source_lang]: src.mwb_lc_part2_time },
              override: [],
            },
            desc: {
              default: { [source_lang]: src.mwb_lc_part2_content },
              override: [],
            },
          };
        }

        obj.midweek_meeting.lc_cbs = {
          src: { [source_lang]: src.mwb_lc_cbs },
          time: { default: 30, override: [] },
          title: {
            default: { [source_lang]: src.mwb_lc_cbs_title },
            override: [],
          },
        };
        obj.midweek_meeting.song_conclude = {
          default: { [source_lang]: src.mwb_song_conclude.toString() },
          override: [],
        };
      }

      if (isW) {
        obj.weekend_meeting = {} as SourceWeekType['weekend_meeting'];

        obj.weekend_meeting.song_first = [];
        obj.weekend_meeting.public_talk = [];
        obj.weekend_meeting.co_talk_title = {
          public: { src: '', updatedAt: '' },
          service: { src: '', updatedAt: '' },
        };
        obj.weekend_meeting.song_middle = {
          [source_lang]: src.w_study_opening_song.toString(),
        };
        obj.weekend_meeting.w_study = { [source_lang]: src.w_study_title };
        obj.weekend_meeting.song_conclude = {
          default: { [source_lang]: src.w_study_concluding_song.toString() },
          override: [],
        };
      }

      if (isMWB) {
        const docid = docids?.mwb?.[indiceMWB];
        if (docid !== undefined) {
          obj.mwb_week_docid = docid;
          result.withDocid++;
        }

        indiceMWB++;
        obj.import_source = { midweek: origen };
        result.midweek++;
      }

      if (isW) {
        const docid = docids?.w?.[indiceW];
        if (docid !== undefined) {
          obj.w_study_docid = docid;
          result.withDocid++;
        }

        indiceW++;
        obj.import_source = { ...obj.import_source, weekend: origen };
        result.weekend++;
      }

      await dbSourcesSave(obj);

      // check if record exists in sched table
      await dbSchedCheck(obj.weekOf);
    }
  }

  return result;
};

export const sourcesCheckAYFExplainBeliefsAssignment = (
  source: string,
  language: string
) => {
  if (source) {
    const boundary = '(?:^|\\s|$)';
    const talk = getTranslation({ key: 'tr_talk', language });
    const demonstration = getTranslation({ key: 'tr_demonstration', language });
    const searchKey = `${boundary}${talk}|${boundary}${demonstration}`;
    const regex = new RegExp(searchKey, 'i');
    const result = source.match(regex);

    if (result?.length > 0) {
      const isTalk = result[0].toLowerCase() === talk.toLowerCase();

      return isTalk;
    }
  }

  return false;
};

export const sourcesCheckLCElderAssignment = (
  source: string,
  desc: string,
  language: string
) => {
  if (source) {
    let isElderPart = false;

    const elderVariations = getTranslation({
      key: 'tr_lcSourceElderVariations',
      language,
    });

    const search = `(${elderVariations})`;
    const regex = new RegExp(search.toLowerCase());
    const array = regex.exec(source.toLowerCase());
    isElderPart = Array.isArray(array);

    if (!isElderPart && desc) {
      const contentVariations = getTranslation({
        key: 'tr_lcContentElderVariations',
        language,
      });

      const search = `(${contentVariations})`;
      const regex = new RegExp(search.toLowerCase());
      const array = regex.exec(desc.toLowerCase());
      isElderPart = Array.isArray(array);
    }

    return isElderPart;
  }

  return false;
};

export const sourcesCheckLCAssignments = (source: string, language: string) => {
  if (source) {
    const noAssigned = getTranslation({
      key: 'tr_lcNoAssignedVariations',
      language,
    });

    const search = `(${noAssigned})`;
    const regex = new RegExp(search.toLowerCase());
    const array = regex.exec(source.toLowerCase());

    return Array.isArray(array);
  }

  return false;
};

/**
 * ¿Hay que poner a alguien en esta parte de «Nuestra vida cristiana»?
 *
 * Dos partes se reconocen por su título —«Logros de la organización» y el
 * «Informe del Cuerpo Gobernante»— y normalmente NO llevan a nadie: son un
 * vídeo o un informe que presenta quien preside. Pero eso no vale para todas
 * las congregaciones: donde se llevan como análisis con el auditorio hay que
 * asignar a alguien, y hasta ahora no había forma — la casilla ni salía.
 *
 * De ahí el ajuste. Vive aquí, en una sola función, porque la misma respuesta
 * la necesitan dos sitios que TIENEN que decir lo mismo: la casilla del editor y
 * el autocompletado. Si se separaran, la aplicación pediría un hermano en
 * pantalla y el autocompletado se saltaría esa parte para siempre.
 */
export const sourcesLCPartNeedsAssignee = (
  title: string,
  language: string,
  specialPartsAssigned: boolean
) => {
  if (specialPartsAssigned) return true;

  return !sourcesCheckLCAssignments(title, language);
};

export const sourcesPartTiming = (
  source: SourceWeekType,
  type: SourceAssignmentType,
  dataView: string,
  lang: string
) => {
  if (type === 'tgw_talk') {
    const part = source.midweek_meeting.tgw_talk;
    const timeOverride =
      part.time.override.find((record) => record.type === dataView)?.value || 0;
    const timeDefault = part.time.default as number;
    const time = timeOverride > 0 ? timeOverride : timeDefault;

    return time;
  }

  if (type === 'tgw_gems') {
    const part = source.midweek_meeting.tgw_gems;
    const timeOverride =
      part.time.override.find((record) => record.type === dataView)?.value || 0;
    const timeDefault = part.time.default as number;
    const time = timeOverride > 0 ? timeOverride : timeDefault;

    return time;
  }

  if (type === 'lc_part1') {
    const part = source.midweek_meeting.lc_part1;
    const timeOverride =
      part.time.override.find((record) => record.type === dataView)?.value || 0;
    const timeDefault = part.time.default[lang];
    const time = timeOverride > 0 ? timeOverride : timeDefault;

    return time;
  }

  if (type === 'lc_part2') {
    const part = source.midweek_meeting.lc_part2;
    const timeOverride =
      part.time.override.find((record) => record.type === dataView)?.value || 0;
    const timeDefault = part.time.default[lang];
    const time = timeOverride > 0 ? timeOverride : timeDefault;

    return time;
  }

  if (type === 'lc_part3') {
    const part = source.midweek_meeting.lc_part3;
    const time =
      part.time.find((record) => record.type === dataView)?.value || 0;

    return time;
  }

  if (type === 'lc_cbs') {
    const part = source.midweek_meeting.lc_cbs;
    const timeOverride =
      part.time.override.find((record) => record.type === dataView)?.value || 0;
    const timeDefault = part.time.default as number;
    const time = timeOverride > 0 ? timeOverride : timeDefault;

    return time;
  }

  if (type.includes('ayf_part')) {
    const part = source.midweek_meeting[type] as ApplyMinistryType;
    const time = part.time[lang];

    return time;
  }
};

export const sourcesCountLC = (
  source: SourceWeekType,
  dataView: string,
  lang: string
) => {
  const countDefault = source.midweek_meeting.lc_count.default[lang];
  const countOverride =
    source.midweek_meeting.lc_count.override.find(
      (record) => record.type === dataView
    )?.value || 0;

  const count = countOverride > 0 ? countOverride : countDefault;

  return count;
};

export const sourcesLCGetTitle = (
  lcPart: LivingAsChristiansType,
  dataView: string,
  lang: string
) => {
  const titleDefault = lcPart.title.default[lang];
  const titleOverride =
    lcPart.title.override.find((record) => record.type === dataView)?.value ||
    '';

  const title = titleOverride.length > 0 ? titleOverride : titleDefault;

  return title;
};

export const sourcesCBSGetTitle = (
  cbs: CongregationBibleStudyType,
  dataView: string,
  lang: string
) => {
  const titleDefault = cbs.title.default[lang];
  const titleOverride =
    cbs.title.override.find((record) => record.type === dataView)?.value || '';

  const title = titleOverride.length > 0 ? titleOverride : titleDefault;

  return title;
};

export const sourcesSongConclude = ({
  dataView,
  lang,
  meeting,
  source,
}: {
  meeting: MeetingType;
  source: SourceWeekType;
  dataView: string;
  lang: string;
}) => {
  let song: string;

  if (meeting === 'midweek') {
    const songDefault = source.midweek_meeting.song_conclude.default[lang];
    const songOverride =
      source.midweek_meeting.song_conclude.override.find(
        (record) => record.type === dataView
      )?.value || '';

    song = songOverride.length > 0 ? songOverride : songDefault;
  }

  if (meeting === 'weekend') {
    const songDefault = source.weekend_meeting.song_conclude.default[lang];
    const songOverride =
      source.weekend_meeting.song_conclude.override.find(
        (record) => record.type === dataView
      )?.value || '';

    song = songOverride.length > 0 ? songOverride : songDefault;
  }

  return song;
};

export const sourcesLCGet = (
  part: LivingAsChristiansType,
  dataView: string,
  lang: string
) => {
  const srcOverride = part.title.override.find(
    (record) => record.type === dataView
  );

  const srcDefault = part.title.default[lang];
  const src = srcOverride?.value.length > 0 ? srcOverride.value : srcDefault;

  const descOverride = part.desc.override.find(
    (record) => record.type === dataView
  );

  const descDefault = part.desc.default[lang];
  const desc =
    descOverride?.value.length > 0 ? descOverride.value : descDefault;

  return { src, desc };
};
