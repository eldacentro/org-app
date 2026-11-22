import { useEffect, useState, useMemo, cloneElement, useCallback } from 'react';
import { IconCalendarWeek } from '@components/icons';
import EmptyState from '@components/empty_state';
import { useNavigate } from 'react-router';
import { useAtomValue } from 'jotai';
import { Box } from '@mui/material';
import Typography from '@components/typography';
import {
  IconCheckCircle,
  IconInTerritory,
  IconCongregation,
  IconPodium,
  IconStats,
  IconSettings,
  IconTreasuresPart,
} from '@icons/index';
import { useAppTranslation, useCurrentUser } from '@hooks/index';
import {
  midweekMeetingWeekdayState,
  midweekMeetingTimeState,
  weekendMeetingWeekdayState,
  weekendMeetingTimeState,
  userDataViewState,
  userLocalUIDState,
  shortDateFormatState,
  departmentsConfigState,
} from '@states/settings';
import { isDeptWeekPublished } from '@services/app/departments_publish';
import {
  isMeetingDatePublished,
  meetingPublishKeyOfAssignment,
} from '@services/app/meetings_publish';
import {
  deptConfigForWeek,
  DEPT_LABEL,
  deptSlotsForMeeting,
} from '@services/app/departments_slots';
import { ALL_DEPARTMENT_TYPES } from '@definition/person';
import useUpcomingCircuitVisit from '@features/circuit_visit/shared/useUpcomingCircuitVisit';
import { fmtRangeEs } from '@features/circuit_visit/shared/fmtDayEs';
import { appLangState } from '@states/app';
import AvisoTerritorioInicio from '@features/territories/AvisoTerritorioInicio';
import useDashboard from './useDashboard';
import useSharedHook from './useSharedHook';
import Snackbar from '@components/snackbar';
import {
  LANGUAGE_LIST,
  WEEK_TYPE_NO_MEETING,
  UPCOMING_EVENT_ASSEMBLY_CATEGORIES,
  UPCOMING_EVENT_MEMORIAL_CATEGORIES,
} from '@constants/index';
import useFirstSyncPending from '@hooks/useFirstSyncPending';
import PageTitle from '@components/page_title';
import { getWeekDate, formatDate, getDatesBetweenDates } from '@utils/date';
import { schedulesGetMeetingDate } from '@services/app/schedules';
import {
  horaFinDeSemana,
  tituloReunionEspecial,
} from '@services/app/reunion_especial';
import { schedulesState, assignmentsHistoryState } from '@states/schedules';
import { deptScheduleState } from '@states/departments_schedule';
import { resolveAssignmentDate } from '@utils/assignments';
import { Week } from '@definition/week_type';
import { upcomingEventsActiveState } from '@states/upcoming_events';
import {
  eventPeriodProgress,
  formatDateRangeNoYear,
  isEventForUser,
  isEventPeriod,
  upcomingEventData,
} from '@services/app/upcoming_events';
import { decorationsForEvent } from '@features/activities/upcoming_events/decorations_for_event';
import {
  UpcomingEventCategory,
  UpcomingEventDuration,
  UpcomingEventType,
} from '@definition/upcoming_events';

const matchesDataView = (record: UpcomingEventType, dataView: string) => {
  if (dataView === 'main') return record.event_data.type === 'main';
  return (
    record.event_data.type === 'main' || record.event_data.type === dataView
  );
};

// Mientras dura una asamblea/congreso (cualquier día del evento cae dentro
// de esta semana de lunes a domingo), NO hay ni reunión de entre semana ni
// de fin de semana — sin necesitar que alguien además marque a mano el
// week_type de esa semana en el editor.
const isWeekSuppressedByAssembly = (
  events: UpcomingEventType[],
  dataView: string,
  weekStart: Date,
  weekEnd: Date
) => {
  return events.some((record) => {
    if (
      !UPCOMING_EVENT_ASSEMBLY_CATEGORIES.includes(record.event_data.category)
    ) {
      return false;
    }
    if (!matchesDataView(record, dataView)) return false;

    const eventStart = new Date(record.event_data.start);
    const eventEnd = new Date(record.event_data.end);

    return eventStart <= weekEnd && eventEnd >= weekStart;
  });
};

// La Conmemoración solo cancela la reunión concreta cuyo día coincide con
// su fecha (entre semana O fin de semana, no ambas).
const isMeetingDaySuppressedByMemorial = (
  events: UpcomingEventType[],
  dataView: string,
  meetingDate: Date
) => {
  const meetingDateStr = formatDate(meetingDate, 'yyyy/MM/dd');

  return events.some((record) => {
    if (
      !UPCOMING_EVENT_MEMORIAL_CATEGORIES.includes(record.event_data.category)
    ) {
      return false;
    }
    if (!matchesDataView(record, dataView)) return false;

    const startStr = formatDate(
      new Date(record.event_data.start),
      'yyyy/MM/dd'
    );
    const endStr = formatDate(new Date(record.event_data.end), 'yyyy/MM/dd');

    return meetingDateStr >= startStr && meetingDateStr <= endStr;
  });
};

const Dashboard = () => {
  const navigate = useNavigate();
  const { t } = useAppTranslation();
  const appLang = useAtomValue(appLangState);
  const schedules = useAtomValue(schedulesState);
  const dataView = useAtomValue(userDataViewState);
  const upcomingEvents = useAtomValue(upcomingEventsActiveState);
  const userUID = useAtomValue(userLocalUIDState);
  const shortDateFormat = useAtomValue(shortDateFormatState);
  const assignmentsHistory = useAtomValue(assignmentsHistoryState);
  const deptSchedules = useAtomValue(deptScheduleState);
  const departmentsConfig = useAtomValue(departmentsConfigState);

  // La visita del superintendente, si cae en la semana que se está viendo.
  const upcomingVisit = useUpcomingCircuitVisit();

  // App settings atoms
  const midweekMeetingWeekday = useAtomValue(midweekMeetingWeekdayState);
  const midweekMeetingTime = useAtomValue(midweekMeetingTimeState);
  const weekendMeetingWeekday = useAtomValue(weekendMeetingWeekdayState);
  const weekendMeetingTime = useAtomValue(weekendMeetingTimeState);

  const {
    isPublisher,
    isElder,
    isPioneer,
    isAttendanceEditor,
    isGroupOverseer,
    isWeekendEditor,
    isPublicTalkCoordinator,
    isSecretary,
  } = useCurrentUser();

  const { showMidweek, showWeekend, showMeetingCard } = useSharedHook();

  // Un móvil recién estrenado no sabe todavía lo que hay. Mientras no lo sepa,
  // el panel no puede enseñar cifras: un 0 se lee como "no te toca nada".
  const primeraDescarga = useFirstSyncPending();

  // La primera descarga termina cuando ha bajado TODO, pero el programa —y con
  // él las asignaciones— llega mucho antes. Hasta ahora la tarjeta seguía
  // diciendo «descargando tus asignaciones» con las asignaciones ya visibles en
  // su propia página: confundía, y hacía pensar que se había colgado.
  //
  // En cuanto hay una sola semana de programa ya se sabe la respuesta, así que
  // se dice. La tira de arriba se queda, porque el resto sí sigue viniendo,
  // pero pasa a decir la verdad de lo que falta.
  const hayProgramaYa = schedules.length > 0;

  const {
    firstName,
    handleOpenMyAssignments,
    countFutureAssignments,
    handleCloseNewCongNotice,
    newCongSnack,
  } = useDashboard();

  const todayStr = useMemo(() => {
    // Find the current language item from LANGUAGE_LIST based on appLang code
    const langItem = LANGUAGE_LIST.find(
      (lang) => lang.code === appLang || lang.threeLettersCode === appLang
    );
    const locale = langItem ? langItem.locale : 'es-ES';
    const dateStr = new Date()
      .toLocaleDateString(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      })
      .toLowerCase();

    return dateStr.charAt(0).toUpperCase() + dateStr.slice(1);
  }, [appLang]);

  // Dynamic day/month values for the meeting bubbles of "this week"
  const monday = useMemo(() => {
    return getWeekDate(new Date());
  }, []);

  const weekOf = useMemo(() => {
    return formatDate(monday, 'yyyy/MM/dd');
  }, [monday]);

  // Delimit the week (Monday to Sunday)
  const startOfWeek = useMemo(() => {
    const d = new Date(monday);
    d.setHours(0, 0, 0, 0);
    return d;
  }, [monday]);

  const endOfWeek = useMemo(() => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + 6);
    d.setHours(23, 59, 59, 999);
    return d;
  }, [monday]);

  const currentWeekSchedule = useMemo(() => {
    return schedules.find((record) => record.weekOf === weekOf);
  }, [schedules, weekOf]);

  const midweekWeekType = useMemo(() => {
    if (!currentWeekSchedule) return Week.NORMAL;
    return (
      currentWeekSchedule.midweek_meeting.week_type.find(
        (record) => record.type === dataView
      )?.value ?? Week.NORMAL
    );
  }, [currentWeekSchedule, dataView]);

  const weekendWeekType = useMemo(() => {
    if (!currentWeekSchedule) return Week.NORMAL;
    return (
      currentWeekSchedule.weekend_meeting.week_type.find(
        (record) => record.type === dataView
      )?.value ?? Week.NORMAL
    );
  }, [currentWeekSchedule, dataView]);

  const isMidweekSuspended = useMemo(() => {
    return WEEK_TYPE_NO_MEETING.includes(midweekWeekType);
  }, [midweekWeekType]);

  const isWeekendSuspended = useMemo(() => {
    return WEEK_TYPE_NO_MEETING.includes(weekendWeekType);
  }, [weekendWeekType]);

  const midweekMeetingDate = useMemo(() => {
    const info = schedulesGetMeetingDate({ week: weekOf, meeting: 'midweek' });
    if (info && info.date) {
      const parts = info.date.split('/');
      if (parts.length === 3) {
        return new Date(
          parseInt(parts[0], 10),
          parseInt(parts[1], 10) - 1,
          parseInt(parts[2], 10)
        );
      }
    }
    // Fallback to default calculation if schedule or date not found
    const d = new Date(monday);
    d.setDate(monday.getDate() + midweekMeetingWeekday);
    return d;
  }, [weekOf, monday, midweekMeetingWeekday]);

  const weekendMeetingDate = useMemo(() => {
    const info = schedulesGetMeetingDate({ week: weekOf, meeting: 'weekend' });
    if (info && info.date) {
      const parts = info.date.split('/');
      if (parts.length === 3) {
        return new Date(
          parseInt(parts[0], 10),
          parseInt(parts[1], 10) - 1,
          parseInt(parts[2], 10)
        );
      }
    }
    // Fallback to default calculation if schedule or date not found
    const d = new Date(monday);
    d.setDate(monday.getDate() + weekendMeetingWeekday);
    return d;
  }, [weekOf, monday, weekendMeetingWeekday]);

  const isWeekSuppressedByAssemblyEvent = useMemo(
    () =>
      isWeekSuppressedByAssembly(
        upcomingEvents,
        dataView,
        startOfWeek,
        endOfWeek
      ),
    [upcomingEvents, dataView, startOfWeek, endOfWeek]
  );

  const isMidweekSuppressedByMemorial = useMemo(
    () =>
      isMeetingDaySuppressedByMemorial(
        upcomingEvents,
        dataView,
        midweekMeetingDate
      ),
    [upcomingEvents, dataView, midweekMeetingDate]
  );

  const isWeekendSuppressedByMemorial = useMemo(
    () =>
      isMeetingDaySuppressedByMemorial(
        upcomingEvents,
        dataView,
        weekendMeetingDate
      ),
    [upcomingEvents, dataView, weekendMeetingDate]
  );

  const showMidweekRow =
    showMidweek &&
    !isMidweekSuspended &&
    !isWeekSuppressedByAssemblyEvent &&
    !isMidweekSuppressedByMemorial;
  const showWeekendRow =
    showWeekend &&
    !isWeekendSuspended &&
    !isWeekSuppressedByAssemblyEvent &&
    !isWeekendSuppressedByMemorial;

  const midweekDayNum = midweekMeetingDate.getDate();
  const midweekMonthStr = useMemo(() => {
    const langItem = LANGUAGE_LIST.find(
      (lang) => lang.code === appLang || lang.threeLettersCode === appLang
    );
    const locale = langItem ? langItem.locale : 'es-ES';
    return midweekMeetingDate
      .toLocaleDateString(locale, { month: 'short' })
      .slice(0, 3)
      .toLowerCase();
  }, [midweekMeetingDate, appLang]);

  const weekendDayNum = weekendMeetingDate.getDate();
  const weekendMonthStr = useMemo(() => {
    const langItem = LANGUAGE_LIST.find(
      (lang) => lang.code === appLang || lang.threeLettersCode === appLang
    );
    const locale = langItem ? langItem.locale : 'es-ES';
    return weekendMeetingDate
      .toLocaleDateString(locale, { month: 'short' })
      .slice(0, 3)
      .toLowerCase();
  }, [weekendMeetingDate, appLang]);

  const midweekDescription = useMemo(() => {
    if (midweekWeekType === Week.CO_VISIT) {
      return t('tr_coVisit', 'Visita del superintendente de circuito');
    }
    return '';
  }, [midweekWeekType, t]);

  const weekendDescription = useMemo(() => {
    if (weekendWeekType === Week.CO_VISIT) {
      return t('tr_coVisit', 'Visita del superintendente de circuito');
    }
    if (weekendWeekType === Week.SPECIAL_MEETING) {
      const nombre = t('tr_specialMeetingWeek', 'Reunión especial');
      const titulo = tituloReunionEspecial(currentWeekSchedule, dataView);
      return titulo ? `${nombre}: «${titulo}»` : nombre;
    }
    return '';
  }, [weekendWeekType, t, currentWeekSchedule, dataView]);

  // La reunión especial puede empezar a otra hora esa semana. Ver
  // `horaFinDeSemana`.
  const weekendMeetingTimeSemana = useMemo(
    () => horaFinDeSemana(currentWeekSchedule, dataView, weekendMeetingTime),
    [currentWeekSchedule, dataView, weekendMeetingTime]
  );

  // Qué tiene la persona en la reunión de esta semana (si tiene algo) — solo
  // partes de la reunión y roles de departamento, que son lo que de verdad
  // ocurre DURANTE la reunión. Salidas de predicación/exhibidores/limpieza no
  // cuentan aquí aunque caigan el mismo día, porque no son "la reunión" en sí.
  const midweekMeetingDateStr = useMemo(
    () => formatDate(midweekMeetingDate, 'yyyy/MM/dd'),
    [midweekMeetingDate]
  );
  const weekendMeetingDateStr = useMemo(
    () => formatDate(weekendMeetingDate, 'yyyy/MM/dd'),
    [weekendMeetingDate]
  );

  const { midweekAssignmentTitles, weekendAssignmentTitles } = useMemo(() => {
    const midweekTitles: string[] = [];
    const weekendTitles: string[] = [];

    if (userUID) {
      for (const record of assignmentsHistory) {
        if (record.assignment.person !== userUID) continue;

        // Mes en BORRADOR: mismo criterio que en "Mis asignaciones" y en el
        // programa semanal. Lo que se está repartiendo no es una decisión.
        if (
          !isMeetingDatePublished(
            schedules,
            record.weekOf,
            meetingPublishKeyOfAssignment(record.assignment.key),
            record.assignment.dataView
          )
        ) {
          continue;
        }

        const resolved = resolveAssignmentDate(record, shortDateFormat);
        if (resolved.weekOf === midweekMeetingDateStr) {
          midweekTitles.push(record.assignment.title);
        } else if (resolved.weekOf === weekendMeetingDateStr) {
          weekendTitles.push(record.assignment.title);
        }
      }

      // Los puestos de departamento salen de la configuración: pueden cubrir
      // toda la semana (lo de siempre, y entonces valen para las dos
      // reuniones) o ser distintos en cada reunión. De eso se encarga
      // deptSlotsForMeeting, así que aquí no hay claves escritas a mano.
      const deptWeek = deptSchedules.find((w) => w?.weekOf === weekOf);

      // Semana en BORRADOR: lo que autocompletar propone no es una decisión
      // hasta que el responsable la publica.
      if (deptWeek && isDeptWeekPublished(deptWeek)) {
        const rows = [
          {
            meeting: 'midweek' as const,
            titles: midweekTitles,
            show: showMidweekRow,
          },
          {
            meeting: 'weekend' as const,
            titles: weekendTitles,
            show: showWeekendRow,
          },
        ];

        for (const dept of ALL_DEPARTMENT_TYPES) {
          const deptData = deptWeek[dept] as
            | Record<string, { value: string }>
            | undefined;
          if (!deptData) continue;

          for (const { meeting, titles, show } of rows) {
            if (!show) continue;

            for (const slot of deptSlotsForMeeting(
              deptConfigForWeek(departmentsConfig, deptWeek.weekOf),
              dept,
              meeting
            )) {
              if (deptData[slot.key]?.value !== userUID) continue;

              titles.push(`${DEPT_LABEL[dept]} (${slot.label})`);
            }
          }
        }
      }
    }

    return {
      midweekAssignmentTitles: midweekTitles,
      weekendAssignmentTitles: weekendTitles,
    };
  }, [
    assignmentsHistory,
    userUID,
    shortDateFormat,
    midweekMeetingDateStr,
    weekendMeetingDateStr,
    deptSchedules,
    departmentsConfig,
    schedules,
    weekOf,
    showMidweekRow,
    showWeekendRow,
  ]);

  const handleTileClick = (path: string) => {
    navigate(path);
  };

  const esSemanaDeVisita = !!upcomingVisit && upcomingVisit.weekOf === weekOf;

  const handleVisitClick = useCallback(() => {
    localStorage.setItem('organized_weekly_schedules', 'circuit_visit');
    navigate('/weekly-schedules');
  }, [navigate]);

  const handleMidweekClick = useCallback(() => {
    localStorage.setItem('organized_weekly_schedules', 'midweek');
    navigate('/weekly-schedules');
  }, [navigate]);

  const handleWeekendClick = useCallback(() => {
    localStorage.setItem('organized_weekly_schedules', 'weekend');
    navigate('/weekly-schedules');
  }, [navigate]);

  const locale = useMemo(() => {
    const langItem = LANGUAGE_LIST.find(
      (lang) => lang.code === appLang || lang.threeLettersCode === appLang
    );
    return langItem ? langItem.locale : 'es-ES';
  }, [appLang]);

  // Filter events belonging to this week
  const thisWeekEvents = useMemo(() => {
    return upcomingEvents
      .filter((record) => {
        // La semana de la visita del CO ya se indica en las propias filas
        // de reunión (midweekDescription/weekendDescription) — mostrar
        // además el evento de 6 días completo aquí sería redundante.
        // Las reuniones con precursores y con ancianos/SM sí se quedan,
        // son informativas por sí solas.
        if (
          record.event_data.category ===
          UpcomingEventCategory.CircuitOverseerWeek
        ) {
          return false;
        }

        // La reunión de precursores y ancianos solo sale en el programa de
        // quien va. La misma llamada está en la página de Próximos eventos:
        // taparla en una sola de las dos pantallas es peor que no taparla.
        if (!isEventForUser(record, { isElder, isPioneer })) return false;

        // Un periodo —una campaña de un mes— no es una cita, así que no baja
        // a los renglones: se pinta como tira encima de ellos. Aquí es donde
        // dejaba de ser un renglón que se ordenaba el primero, por su fecha
        // de inicio, y empujaba a las dos reuniones hacia abajo cinco semanas
        // seguidas repitiendo siempre el mismo «1 sep».
        if (isEventPeriod(record)) return false;

        // filter by type / dataView
        if (dataView === 'main') {
          if (record.event_data.type !== 'main') return false;
        } else {
          if (
            record.event_data.type !== 'main' &&
            record.event_data.type !== dataView
          )
            return false;
        }

        // filter by week overlap
        const eventStart = new Date(record.event_data.start);
        const eventEnd = new Date(record.event_data.end);
        return eventStart <= endOfWeek && eventEnd >= startOfWeek;
      })
      .map((record) => {
        // Parse event details
        const details = upcomingEventData(record);
        const eventDateObj = new Date(record.event_data.start);
        const eventDayNum = eventDateObj.getDate();
        const eventMonthStr = eventDateObj
          .toLocaleDateString(locale, { month: 'short' })
          .slice(0, 3)
          .toLowerCase();

        const eventDecoration =
          record.event_data.category !== undefined &&
          record.event_data.category !== null &&
          record.event_data.category < decorationsForEvent.length
            ? decorationsForEvent[record.event_data.category]
            : decorationsForEvent[decorationsForEvent.length - 1];

        const eventTitle =
          record.event_data.category !== UpcomingEventCategory.Custom
            ? t(eventDecoration.translationKey)
            : record.event_data.custom;

        const isMultiDay =
          record.event_data.duration === UpcomingEventDuration.MultipleDays;

        // Línea informativa breve: para eventos de varios días, cuántos
        // días abarca (ej. "3 días"), más el Tema si se puso — así una
        // asamblea regional se entiende de un vistazo sin abrir la página
        // de "Próximos eventos".
        const eventDaysLabel = isMultiDay
          ? t('tr_days', {
              daysCount: getDatesBetweenDates(
                record.event_data.start,
                record.event_data.end
              ).length,
            })
          : '';

        const description = [
          eventDaysLabel,
          record.event_data.topic,
          record.event_data.description,
        ]
          .filter(Boolean)
          .join(' · ');

        return {
          id: record.event_uid,
          type: 'event' as const,
          date: eventDateObj,
          endDate: new Date(record.event_data.end),
          dayNum: eventDayNum,
          monthStr: eventMonthStr,
          title: eventTitle,
          description,
          time: isMultiDay ? '' : details.time,
          decoration: eventDecoration,
        };
      });
  }, [
    upcomingEvents,
    dataView,
    startOfWeek,
    endOfWeek,
    locale,
    t,
    isElder,
    isPioneer,
  ]);

  /**
   * El periodo que cruza esta semana — una campaña de un mes, por ejemplo.
   *
   * Se pinta como una TIRA fina encima de los renglones, con la misma forma
   * que la de la visita del superintendente, que es este mismo problema ya
   * resuelto una vez: algo que dura toda la semana y no es una cita a la que
   * se va a una hora. Por eso no lleva bloque de día ni píldora de hora — un
   * periodo no tiene una hora — y sí lleva lo único que aporta: cuánto le
   * queda.
   *
   * PENDIENTE DE DECISIÓN (ver PROPUESTA-8.md): si coinciden dos periodos,
   * aquí solo se enseña UNO, el que termine antes. Apilar dos era una
   * propuesta, no algo acordado, así que no se inventa: el segundo sigue
   * entero en Próximos eventos.
   */
  const periodoDeLaSemana = useMemo(() => {
    const hoy = new Date();

    const periodos = upcomingEvents
      .filter((record) => {
        if (!isEventPeriod(record)) return false;

        // La semana del superintendente ya tiene su propia tira, justo
        // encima. Hoy dura seis días y no llega a periodo, pero si alguien
        // creara una más larga saldrían DOS tiras de lo mismo.
        if (
          record.event_data.category ===
          UpcomingEventCategory.CircuitOverseerWeek
        ) {
          return false;
        }

        if (!isEventForUser(record, { isElder, isPioneer })) return false;
        if (!matchesDataView(record, dataView)) return false;

        const inicio = new Date(record.event_data.start);
        const fin = new Date(record.event_data.end);

        return inicio <= endOfWeek && fin >= startOfWeek;
      })
      .sort(
        (a, b) =>
          new Date(a.event_data.end).getTime() -
          new Date(b.event_data.end).getTime()
      );

    const periodo = periodos.at(0);

    if (!periodo) return null;

    const decoracion =
      periodo.event_data.category !== undefined &&
      periodo.event_data.category !== null &&
      periodo.event_data.category < decorationsForEvent.length
        ? decorationsForEvent[periodo.event_data.category]
        : decorationsForEvent[decorationsForEvent.length - 1];

    const titulo =
      periodo.event_data.category !== UpcomingEventCategory.Custom
        ? t(decoracion.translationKey)
        : periodo.event_data.custom;

    const progreso = eventPeriodProgress(periodo, hoy);

    // Los plurales se escriben enteros, no se concatenan: «quedan 1 días» era
    // el fallo que este proyecto ya ha tenido en cuatro sitios a la vez.
    let restante: string;

    if (progreso.state === 'upcoming') {
      restante =
        progreso.days === 1
          ? t('tr_periodStartsTomorrow', 'empieza mañana')
          : t('tr_periodStartsIn', {
              defaultValue: 'empieza en {{daysCount}} días',
              daysCount: progreso.days,
            });
    } else if (progreso.state === 'lastDay') {
      restante = t('tr_periodLastDay', 'último día');
    } else if (progreso.state === 'finished') {
      restante = t('tr_periodFinished', 'terminado');
    } else {
      restante =
        progreso.days === 1
          ? t('tr_periodOneDayLeft', 'queda 1 día')
          : t('tr_periodDaysLeft', {
              defaultValue: 'quedan {{daysCount}} días',
              daysCount: progreso.days,
            });
    }

    const rango = formatDateRangeNoYear(
      new Date(periodo.event_data.start),
      new Date(periodo.event_data.end)
    );

    return {
      title: titulo,
      // «1-30 de septiembre · quedan 12 días»
      subtitle: [rango, restante].filter(Boolean).join(' · '),
      decoration: decoracion,
      isPast: progreso.state === 'finished',
    };
  }, [upcomingEvents, dataView, startOfWeek, endOfWeek, t, isElder, isPioneer]);

  // Combina una fecha (solo día) con una hora "HH:MM" para saber si ese
  // momento ya pasó — así la fila se puede atenuar en vez de desaparecer.
  // Las reuniones no guardan hora de fin, así que se asume una duración de
  // 2 horas desde el inicio en vez de atenuar justo a la hora de inicio.
  const isDateTimePast = (date: Date, time: string, now: Date) => {
    const [hrs, mins] = time.split(':').map(Number);
    const target = new Date(date);
    if (!Number.isNaN(hrs) && !Number.isNaN(mins)) {
      target.setHours(hrs, mins, 0, 0);
      target.setTime(target.getTime() + 2 * 60 * 60 * 1000);
    } else {
      target.setHours(23, 59, 59, 999);
    }
    return target.getTime() < now.getTime();
  };

  const agendaItems = useMemo(() => {
    const items = [];
    const now = new Date();

    if (showMidweekRow) {
      const midweekAssignmentText =
        midweekAssignmentTitles.length > 0
          ? `${t('tr_youHave', 'Tienes')}: ${midweekAssignmentTitles.join(', ')}`
          : '';
      items.push({
        id: 'midweek',
        type: 'midweek' as const,
        date: midweekMeetingDate,
        dayNum: midweekDayNum,
        monthStr: midweekMonthStr,
        title: t('tr_midweekMeeting', 'Reunión de entre semana'),
        description: [midweekDescription, midweekAssignmentText]
          .filter(Boolean)
          .join(' · '),
        hasAssignment: midweekAssignmentTitles.length > 0,
        time: midweekMeetingTime,
        isPast: isDateTimePast(midweekMeetingDate, midweekMeetingTime, now),
        onClick: handleMidweekClick,
      });
    }

    if (showWeekendRow) {
      const weekendAssignmentText =
        weekendAssignmentTitles.length > 0
          ? `${t('tr_youHave', 'Tienes')}: ${weekendAssignmentTitles.join(', ')}`
          : '';
      items.push({
        id: 'weekend',
        type: 'weekend' as const,
        date: weekendMeetingDate,
        dayNum: weekendDayNum,
        monthStr: weekendMonthStr,
        title: t('tr_weekendMeeting', 'Reunión de fin de semana'),
        description: [weekendDescription, weekendAssignmentText]
          .filter(Boolean)
          .join(' · '),
        hasAssignment: weekendAssignmentTitles.length > 0,
        time: weekendMeetingTimeSemana,
        isPast: isDateTimePast(
          weekendMeetingDate,
          weekendMeetingTimeSemana,
          now
        ),
        onClick: handleWeekendClick,
      });
    }

    for (const ev of thisWeekEvents) {
      items.push({
        id: ev.id,
        type: 'event' as const,
        date: ev.date,
        dayNum: ev.dayNum,
        monthStr: ev.monthStr,
        title: ev.title,
        description: ev.description,
        hasAssignment: false,
        time: ev.time,
        // Los eventos sí guardan su hora de fin real (event_data.end), así
        // que se atenúan cuando esa hora pasa, no la de inicio — y para los
        // de varios días, cuando pasa el ÚLTIMO día, no el primero.
        isPast: ev.endDate.getTime() < now.getTime(),
        decoration: ev.decoration,
        onClick: () => navigate('/activities/upcoming-events'),
      });
    }

    // Sort ascending by date
    return items.sort((a, b) => a.date.getTime() - b.date.getTime());
  }, [
    showMidweekRow,
    midweekMeetingDate,
    midweekDayNum,
    midweekMonthStr,
    midweekDescription,
    midweekAssignmentTitles,
    midweekMeetingTime,
    showWeekendRow,
    weekendMeetingDate,
    weekendDayNum,
    weekendMonthStr,
    weekendDescription,
    weekendAssignmentTitles,
    weekendMeetingTimeSemana,
    thisWeekEvents,
    handleMidweekClick,
    handleWeekendClick,
    t,
    navigate,
  ]);

  // Live countdown to next meeting
  const [countdownText, setCountdownText] = useState(
    t('tr_loading', 'cargando…')
  );

  useEffect(() => {
    const updateCountdown = () => {
      const now = new Date();

      if (!showMidweekRow && !showWeekendRow) {
        setCountdownText(
          t('tr_noMeetingsThisWeek', 'Sin reuniones esta semana')
        );
        return;
      }

      // Determine candidates that are in the future
      const candidates: Date[] = [];

      if (showMidweekRow) {
        const [midHrs, midMins] = midweekMeetingTime.split(':').map(Number);
        const midTarget = new Date(midweekMeetingDate);
        midTarget.setHours(midHrs, midMins, 0, 0);
        if (midTarget.getTime() > now.getTime()) {
          candidates.push(midTarget);
        }
      }

      if (showWeekendRow) {
        const [wkndHrs, wkndMins] = weekendMeetingTimeSemana
          .split(':')
          .map(Number);
        const wkndTarget = new Date(weekendMeetingDate);
        wkndTarget.setHours(wkndHrs, wkndMins, 0, 0);
        if (wkndTarget.getTime() > now.getTime()) {
          candidates.push(wkndTarget);
        }
      }

      let targetMeeting: Date | null = null;

      if (candidates.length > 0) {
        // Sort candidates ascending and pick the earliest future one
        candidates.sort((a, b) => a.getTime() - b.getTime());
        targetMeeting = candidates[0];
      } else {
        // Fallback to the standard next-occurrence calculation if both this week's meetings are in the past
        const getNextOccurrence = (weekday: number, timeStr: string) => {
          const [hrs, mins] = timeStr.split(':').map(Number);
          const target = new Date();
          target.setHours(hrs, mins, 0, 0);

          const jsWeekday = (weekday + 1) % 7;
          const currentDay = now.getDay();

          let daysDiff = jsWeekday - currentDay;
          if (
            daysDiff < 0 ||
            (daysDiff === 0 && now.getTime() >= target.getTime())
          ) {
            daysDiff += 7;
          }

          const res = new Date(now);
          res.setDate(now.getDate() + daysDiff);
          res.setHours(hrs, mins, 0, 0);
          return res;
        };

        const nextMidweek = getNextOccurrence(
          midweekMeetingWeekday,
          midweekMeetingTime
        );
        const nextWeekend = getNextOccurrence(
          weekendMeetingWeekday,
          weekendMeetingTime
        );

        targetMeeting =
          nextMidweek.getTime() < nextWeekend.getTime()
            ? nextMidweek
            : nextWeekend;
      }

      const diffMs = targetMeeting.getTime() - now.getTime();
      if (diffMs <= 0) {
        setCountdownText(t('tr_inProgress', 'En curso'));
        return;
      }

      const diffSecs = Math.floor(diffMs / 1000);
      const d = Math.floor(diffSecs / 86400);
      const h = Math.floor((diffSecs % 86400) / 3600);
      const m = Math.floor((diffSecs % 3600) / 60);

      if (d > 0) {
        setCountdownText(
          t('tr_countdownDays', {
            defaultValue: `Faltan ${d} d ${h} h`,
            days: d,
            hours: h,
          })
        );
      } else if (h > 0) {
        setCountdownText(
          t('tr_countdownHours', {
            defaultValue: `Faltan ${h} h ${m} min`,
            hours: h,
            minutes: m,
          })
        );
      } else {
        setCountdownText(
          t('tr_countdownMinutes', {
            defaultValue: `Faltan ${m} min`,
            minutes: m,
          })
        );
      }
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 60000);
    return () => clearInterval(interval);
  }, [
    midweekMeetingWeekday,
    midweekMeetingTime,
    weekendMeetingWeekday,
    weekendMeetingTime,
    weekendMeetingTimeSemana,
    midweekMeetingDate,
    weekendMeetingDate,
    showMidweekRow,
    showWeekendRow,
    t,
  ]);

  return (
    <Box
      sx={{
        width: '100%',
        maxWidth: 'var(--dash-measure)',
        margin: '0 auto',
        paddingTop: '16px',
      }}
    >
      <PageTitle />

      {/* GREETING */}
      <div className="hello-greeting">
        <h1>
          {t('tr_greeting', {
            defaultValue: 'Hola, {{firstName}}',
            firstName: firstName || 'Carlos',
          })}{' '}
          <span className="waving-hand">👋</span>
        </h1>
        <div className="date-string">{todayStr}</div>
      </div>

      {/* Un solo renglón mientras baja la primera tanda de datos. Va aquí y no
          repartido por cada tarjeta porque el panel entero está a medias: sin
          esto se ve un panel vacío y no hay nada que explique por qué.
          NO bloquea la pantalla: quien ya tiene datos en el dispositivo tiene
          que poder usar la app sin esperar a nadie. */}
      {primeraDescarga.pending && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '12px 16px',
            marginBottom: '16px',
            borderRadius: 'var(--shape-sm)',
            border: '1px solid var(--line)',
            backgroundColor: 'var(--card)',
          }}
        >
          {!primeraDescarga.offline && (
            <Box
              sx={{
                flexShrink: 0,
                width: '8px',
                height: '8px',
                borderRadius: 'var(--shape-full)',
                backgroundColor: 'var(--brand)',
                // `pulse` es global (index.css) y es la misma señal de "vivo"
                // que la cuenta atrás de la tarjeta del programa. `eldaPulse`
                // NO vale aquí: solo existe mientras el logotipo de carga está
                // montado, y este renglón se dibuja con el panel ya cargado.
                animation: 'pulse 2s infinite',
              }}
            />
          )}
          <Typography className="body-small-regular" color="var(--ink-2)">
            {primeraDescarga.offline
              ? 'Sin conexión. El programa y tus asignaciones se descargarán en cuanto vuelvas a tener internet.'
              : hayProgramaYa
                ? 'Tus asignaciones ya están. Seguimos trayendo el resto de los datos; puedes usar la aplicación mientras tanto.'
                : 'Estamos descargando el programa y tus asignaciones. Tardará unos segundos.'}
          </Typography>
        </Box>
      )}

      {/* Un territorio atrasado del que ya te han avisado. Va aquí arriba
          porque la campanita y el aviso del móvil se le pueden escapar a
          cualquiera — ver el propio componente. No pinta nada si no hay
          ningún aviso pendiente. */}
      <AvisoTerritorioInicio />

      {/* MY ASSIGNMENTS SHORTCUT */}
      <button
        type="button"
        className="assign-card active-press"
        onClick={handleOpenMyAssignments}
      >
        <div className="ic">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 11l3 3L22 4" />
            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
          </svg>
        </div>
        <div className="txt">
          <div className="lab">{t('tr_myAssignments', 'Mis asignaciones')}</div>
          <div className="big">
            {primeraDescarga.pending && !hayProgramaYa
              ? primeraDescarga.offline
                ? 'Sin conexión. Se descargarán al volver'
                : 'Descargando tus asignaciones…'
              : countFutureAssignments === 0
                ? t(
                    'tr_noMeetingAssignments',
                    'No tienes asignaciones pendientes'
                  )
                : t('tr_pendingAssignments', 'Tienes asignaciones pendientes')}
          </div>
        </div>
        {/* Sin número mientras no se sepa: un 0 aquí no significa "ninguna",
            significa "todavía no lo sé", y se leen igual. */}
        {(!primeraDescarga.pending || hayProgramaYa) && (
          <div className="count-val">{countFutureAssignments}</div>
        )}
        <svg
          className="chev-icon"
          viewBox="0 0 24 24"
          fill="none"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>

      {/* PROGRAM SECTION */}
      {showMeetingCard && (
        <>
          <div className="section-label">
            <div className="t">{t('tr_thisWeek', 'Esta semana')}</div>
          </div>
          <div className="week-card">
            <div className="week-head-section">
              <div className="ttl">{t('tr_schedule', 'Programa')}</div>
              <div className="count-pill">
                <span className="pulse-indicator"></span>
                <span>{countdownText}</span>
              </div>
            </div>

            {/* Semana de la visita del superintendente. Va DENTRO de la
                tarjeta del programa, junto a las reuniones, porque es de lo
                mismo: qué pasa esta semana. */}
            {esSemanaDeVisita && (
              <Box
                onClick={handleVisitClick}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  margin: '12px',
                  padding: '12px 14px',
                  borderRadius: 'var(--shape-lg)',
                  // El azul de marca estaba CONGELADO aquí. La app deja
                  // elegir esquema de color —azul, verde, morado, naranja,
                  // rojo— y este trozo se quedaba azul con cualquiera de los
                  // otros cuatro. Con `color-mix` sobre el acento sigue al
                  // que esté puesto.
                  background:
                    'color-mix(in srgb, var(--accent-main) 6%, transparent)',
                  border: '1px solid var(--accent-200)',
                  cursor: 'pointer',
                  transition:
                    'background var(--motion-fast) var(--ease-standard)',
                  '&:hover': {
                    background:
                      'color-mix(in srgb, var(--accent-main) 12%, transparent)',
                  },
                }}
              >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    className="body-regular-semibold"
                    sx={{ color: 'var(--ink)' }}
                  >
                    Visita del superintendente de circuito
                  </Typography>
                  <Typography
                    className="label-small-regular"
                    sx={{ color: 'var(--ink-2)' }}
                  >
                    {fmtRangeEs(
                      upcomingVisit.date_start,
                      upcomingVisit.date_end
                    )}
                  </Typography>
                </Box>

                <Typography
                  className="label-small-semibold"
                  sx={{ color: 'var(--accent-main)', flexShrink: 0 }}
                >
                  Ver programa →
                </Typography>
              </Box>
            )}

            {/* Un PERIODO —una campaña de un mes— con la misma forma que la
                tira de la visita: es el mismo caso, algo que dura más que un
                día y no es una cita. Sin bloque de día y sin píldora de hora,
                porque un periodo no tiene una hora; lo que aporta es cuánto
                le queda. */}
            {periodoDeLaSemana && (
              <Box
                onClick={() => navigate('/activities/upcoming-events')}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  margin: '12px',
                  padding: '12px 14px',
                  borderRadius: 'var(--shape-lg)',
                  background:
                    'color-mix(in srgb, var(--accent-main) 6%, transparent)',
                  border: '1px solid var(--accent-200)',
                  cursor: 'pointer',
                  // Terminado pero todavía dentro de esta semana: se atenúa,
                  // igual que un renglón de reunión que ya pasó, en vez de
                  // desaparecer a media semana.
                  opacity: periodoDeLaSemana.isPast ? 0.55 : 1,
                  transition:
                    'background var(--motion-fast) var(--ease-standard)',
                  '&:hover': {
                    background:
                      'color-mix(in srgb, var(--accent-main) 12%, transparent)',
                  },
                }}
              >
                {periodoDeLaSemana.decoration &&
                  cloneElement(periodoDeLaSemana.decoration.icon, {
                    color: 'var(--accent-main)',
                    style: { width: '20px', height: '20px', flexShrink: 0 },
                  })}

                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    className="body-regular-semibold"
                    sx={{ color: 'var(--ink)' }}
                  >
                    {periodoDeLaSemana.title}
                  </Typography>
                  <Typography
                    className="label-small-regular"
                    sx={{ color: 'var(--ink-2)' }}
                  >
                    {periodoDeLaSemana.subtitle}
                  </Typography>
                </Box>
              </Box>
            )}

            {agendaItems.length === 0 ? (
              /* Era el único de los siete con el borde en
                 `rgba(59,114,196,.15)`: el azul del tema por defecto
                 CONGELADO — con cualquier otro tema el recuadro se quedaba
                 azul. Y el icono era un `<svg>` escrito a mano en vez de uno
                 de los 308 de la app. */
              <EmptyState
                icon={<IconCalendarWeek color="var(--accent-dark)" />}
                title={t(
                  'tr_noMeetingsScheduled',
                  'No hay reuniones programadas'
                )}
                description={t(
                  'tr_noMeetingsScheduledDesc',
                  'Esta semana no hay reuniones debido a eventos especiales o asambleas.'
                )}
              />
            ) : (
              <>
                {agendaItems.map((item) => {
                  const isMidweek = item.type === 'midweek';
                  const isWeekend = item.type === 'weekend';
                  const isEvent = item.type === 'event';

                  let badgeClass = 'day-badge';
                  if (isMidweek) badgeClass += ' mid';
                  if (isWeekend) badgeClass += ' wknd';
                  if (isEvent) badgeClass += ' ev';

                  return (
                    <button
                      type="button"
                      key={item.id}
                      className={`meeting-row active-press${item.isPast ? ' past' : ''}`}
                      onClick={item.onClick}
                    >
                      <div className={badgeClass}>
                        <span className="d">{item.dayNum}</span>
                        <span className="m">{item.monthStr}</span>
                      </div>
                      <div className="meeting-info">
                        <div
                          className="nm"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                          }}
                        >
                          {isEvent &&
                            item.decoration &&
                            cloneElement(item.decoration.icon, {
                              color: 'var(--ink)',
                              style: {
                                width: '16px',
                                height: '16px',
                                flexShrink: 0,
                              },
                            })}
                          <span>{item.title}</span>
                          {item.hasAssignment && (
                            <span
                              className="assignment-dot"
                              title={t('tr_youHaveSomething', 'Tienes algo')}
                            />
                          )}
                        </div>
                        {item.description && (
                          <div className="sub">{item.description}</div>
                        )}
                      </div>
                      {item.time && (
                        <div className="meeting-time">{item.time}</div>
                      )}
                    </button>
                  );
                })}
              </>
            )}

            <button
              className="week-cta-btn active-press"
              onClick={() => handleTileClick('/weekly-schedules')}
            >
              {t('tr_viewAssignmentsSchedule', 'Ver programa completo')}
              <svg
                viewBox="0 0 24 24"
                fill="none"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          </div>
        </>
      )}

      {/* EXPLORE MENU GRID */}
      <div className="section-label">
        <div className="t">{t('tr_explore', 'Explorar')}</div>
      </div>
      <div className="tile-grid">
        {/* 1. REUNIONES (Always visible) */}
        <button
          type="button"
          className="tile-item c-blue active-press"
          style={{ animationDelay: '0.26s' }}
          onClick={() => handleTileClick('/dashboard/meetings')}
        >
          <div className="ti">
            <IconTreasuresPart color="var(--brand)" width={22} height={22} />
          </div>
          <div>
            <div className="tile-name">{t('tr_meetings', 'Reuniones')}</div>
          </div>
        </button>

        {/* 2. PREDICACIÓN (Visible if publisher) */}
        {isPublisher && (
          <button
            type="button"
            className="tile-item c-blue active-press"
            style={{ animationDelay: '0.3s' }}
            onClick={() => handleTileClick('/dashboard/ministry')}
          >
            <div className="ti">
              <IconInTerritory color="var(--brand)" width={22} height={22} />
            </div>
            <div>
              <div className="tile-name">{t('tr_ministry', 'Predicación')}</div>
            </div>
          </button>
        )}

        {/* 3. CONGREGACIÓN (Always visible) */}
        <button
          type="button"
          className="tile-item c-blue active-press"
          style={{ animationDelay: '0.34s' }}
          onClick={() => handleTileClick('/dashboard/congregation')}
        >
          <div className="ti">
            <IconCongregation color="var(--brand)" width={22} height={22} />
          </div>
          <div>
            <div className="tile-name">
              {t('tr_congregation', 'Congregación')}
            </div>
          </div>
        </button>

        {/* 4. DISCURSOS (Visible if weekend meeting is shown and authorized) */}
        {showWeekend &&
          (isElder || isWeekendEditor || isPublicTalkCoordinator) && (
            <button
              type="button"
              className="tile-item c-blue active-press"
              style={{ animationDelay: '0.38s' }}
              onClick={() => handleTileClick('/dashboard/talks')}
            >
              <div className="ti">
                <IconPodium color="var(--brand)" width={22} height={22} />
              </div>
              <div>
                <div className="tile-name">
                  {t('tr_publicTalks', 'Discursos')}
                </div>
              </div>
            </button>
          )}

        {/* 5. INFORMES (Full width, visible for elders, secretaries, attendance/group overseers) */}
        {(isElder || isAttendanceEditor || isGroupOverseer || isSecretary) && (
          <button
            type="button"
            className="tile-item c-blue full-width active-press"
            style={{ animationDelay: '0.42s' }}
            onClick={() => handleTileClick('/dashboard/reports')}
          >
            <div className="ti">
              <IconStats color="var(--brand)" width={22} height={22} />
            </div>
            <div className="tile-body">
              <div className="tile-name">{t('tr_reports', 'Informes')}</div>
            </div>
            <svg
              className="chev-icon"
              viewBox="0 0 24 24"
              fill="none"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        )}

        {/* 6. CONFIGURACIÓN (Full width, always visible) */}
        <button
          type="button"
          className="tile-item c-blue full-width active-press"
          style={{ animationDelay: '0.46s' }}
          onClick={() => handleTileClick('/dashboard/settings')}
        >
          <div className="ti">
            <IconSettings color="var(--brand)" width={22} height={22} />
          </div>
          <div className="tile-body">
            <div className="tile-name">{t('tr_settings', 'Configuración')}</div>
          </div>
          <svg
            className="chev-icon"
            viewBox="0 0 24 24"
            fill="none"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      </div>

      {/* SNACKBARS / NOTICES */}
      {newCongSnack && (
        <Snackbar
          open={newCongSnack}
          variant="success"
          messageIcon={<IconCheckCircle color="var(--always-white)" />}
          messageHeader={t(
            'tr_welcomeCongregationTitle',
            '¡Te damos la bienvenida!'
          )}
          message={t(
            'tr_welcomeCongregationDesc',
            'Te has conectado con éxito a tu congregación. Ahora puedes empezar a usar Elda Centro.'
          )}
          onClose={handleCloseNewCongNotice}
        />
      )}
    </Box>
  );
};

export default Dashboard;
