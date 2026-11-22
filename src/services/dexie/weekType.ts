import { getTranslation } from '@services/i18n/translation';
import { getListLanguages } from '@services/app';
import { Week, WeekType } from '@definition/week_type';
import { LANGUAGE_LIST } from '@constants/index';
import { dbReplaceTableIfChanged } from './rebuild';
import { localesListos } from '@services/i18n/ready';
import appDb from '@db/appDb';

export const dbWeekTypeUpdate = async () => {
  const translationMap = {
    normWeekObj: 'tr_normalWeek',
    coWeekObj: 'tr_circuitOverseerWeek',
    caWeekObj: 'tr_assemblyWeek',
    covWeekObj: 'tr_conventionWeek',
    memorialWeekObj: 'tr_memorialWeek',
    specialTalkWeekObj: 'tr_specialTalkWeek',
    noMeetingWeekObj: 'tr_noMeeting',
    treasuresObj: 'tr_treasuresPartOnly',
    studentsObj: 'tr_studentsAssignmentsOnly',
    livingObj: 'tr_livingPartOnly',
    treasuresStudentsObj: 'tr_treasuresStudentsParts',
    studentsLivingObj: 'tr_studentsLivingParts',
    publicTalkObj: 'tr_publicTalkOnly',
    wtStudyObj: 'tr_watchtowerStudyOnly',
    specialTalkOnlyObj: 'tr_specialTalkOnly',
    specialMeetingObj: 'tr_specialMeetingWeek',
  };

  const resultObjects: Record<string, Record<string, string>> = {};

  for (const key in translationMap) {
    resultObjects[key] = {};
  }

  const languages = await getListLanguages();

  // Sin todos los idiomas cargados, `getTranslation` caería en el idioma de
  // reserva y guardaría castellano en la casilla del inglés. Ver
  // services/i18n/ready.ts.
  const listos = await localesListos(languages.map((lang) => lang.locale));

  if (!listos) return;

  for (const lang of languages) {
    const locale = lang.locale;

    const isSource = LANGUAGE_LIST.find(
      (l) => l.threeLettersCode === lang.locale
    )?.source;

    for (const [objKey, translationKey] of Object.entries(translationMap)) {
      if (!isSource && resultObjects[objKey][lang.code]) continue;

      resultObjects[objKey][lang.code] = getTranslation({
        key: translationKey,
        language: locale,
      });
    }
  }

  const rows: WeekType[] = [
    {
      id: Week.NORMAL,
      sort_index: 1,
      language_group: false,
      meeting: ['midweek', 'weekend'],
      week_type_name: { ...resultObjects.normWeekObj },
    },
    {
      id: Week.CO_VISIT,
      sort_index: 2,
      language_group: false,
      meeting: ['midweek', 'weekend'],
      week_type_name: { ...resultObjects.coWeekObj },
    },
    {
      id: Week.ASSEMBLY,
      sort_index: 4,
      language_group: false,
      meeting: ['midweek', 'weekend'],
      week_type_name: { ...resultObjects.caWeekObj },
    },
    {
      id: Week.CONVENTION,
      sort_index: 3,
      language_group: false,
      meeting: ['midweek', 'weekend'],
      week_type_name: { ...resultObjects.covWeekObj },
    },
    {
      id: Week.MEMORIAL,
      sort_index: 5,
      language_group: false,
      meeting: ['midweek', 'weekend'],
      week_type_name: { ...resultObjects.memorialWeekObj },
    },
    {
      id: Week.SPECIAL_TALK,
      sort_index: 6,
      language_group: false,
      meeting: ['weekend'],
      week_type_name: { ...resultObjects.specialTalkWeekObj },
    },
    {
      id: Week.TREASURES_PART,
      sort_index: 7,
      language_group: true,
      meeting: ['midweek'],
      week_type_name: { ...resultObjects.treasuresObj },
    },
    {
      id: Week.TREASURES_STUDENTS,
      sort_index: 8,
      language_group: true,
      meeting: ['midweek'],
      week_type_name: { ...resultObjects.treasuresStudentsObj },
    },
    {
      id: Week.STUDENTS_ASSIGNMENTS,
      sort_index: 9,
      language_group: true,
      meeting: ['midweek'],
      week_type_name: { ...resultObjects.studentsObj },
    },
    {
      id: Week.STUDENTS_LIVING,
      sort_index: 10,
      language_group: true,
      meeting: ['midweek'],
      week_type_name: { ...resultObjects.studentsLivingObj },
    },
    {
      id: Week.LIVING_PART,
      sort_index: 11,
      language_group: true,
      meeting: ['midweek'],
      week_type_name: { ...resultObjects.livingObj },
    },

    {
      id: Week.PUBLIC_TALK,
      sort_index: 12,
      language_group: true,
      meeting: ['weekend'],
      week_type_name: { ...resultObjects.publicTalkObj },
    },
    {
      id: Week.SPECIAL_TALK_ONLY,
      sort_index: 13,
      language_group: true,
      meeting: ['weekend'],
      week_type_name: { ...resultObjects.specialTalkOnlyObj },
    },
    {
      id: Week.WATCHTOWER_STUDY,
      sort_index: 14,
      language_group: true,
      meeting: ['weekend'],
      week_type_name: { ...resultObjects.wtStudyObj },
    },

    {
      // Solo fin de semana. Ver `Week.SPECIAL_MEETING`.
      id: Week.SPECIAL_MEETING,
      sort_index: 15,
      language_group: false,
      meeting: ['weekend'],
      week_type_name: { ...resultObjects.specialMeetingObj },
    },
    {
      id: Week.NO_MEETING,
      sort_index: 20,
      language_group: false,
      meeting: ['midweek', 'weekend'],
      week_type_name: { ...resultObjects.noMeetingWeekObj },
    },
  ];

  // Se rehace en cada sincronización, pero el contenido sale de las
  // traducciones: solo cambia de verdad al cambiar de idioma o al actualizar
  // la app. Ver dbReplaceTableIfChanged.
  await dbReplaceTableIfChanged(appDb.week_type, rows, 'id');
};
