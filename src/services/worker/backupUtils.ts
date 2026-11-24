// to minimize the size of the worker file, we recreate all its needed functions in this file

import appDb from '@db/appDb';
import { FullnameOption } from '@definition/settings';
import {
  syncFromRemote,
  getObjectLatestUpdate,
  isSameRecord,
  buildMetadataRecord,
} from './merge';
import { BackupDataType, CongUserType } from './backupType';
import {
  buildSpeakerCongregationMap,
  buildSpeakerNameMap,
  stampSpeakerInfo,
} from '@services/app/speaker_congregation';
import {
  decryptData,
  decryptObject,
  encryptData,
  encryptObject,
  generateKey,
} from '@services/encryption';
import { PersonType, PrivilegeType } from '@definition/person';
import {
  OutgoingTalkExportScheduleType,
  SchedWeekType,
} from '@definition/schedules';
import { DeptWeekType } from '@definition/departments_schedule';
import { ServiceOutingWeekType } from '@definition/service_outings';
import { mergeCircuitVisits } from './circuitVisitMerge';
import { mergeOutgoingTalks } from './outgoingTalksMerge';
import { repararCifradoSueltoFinDeSemana } from './cifradoSuelto';
import { ExhibitorWeekType } from '@definition/exhibitors';
import { CircuitVisitType } from '@definition/circuit_visit';
import { ResponsabilidadesType } from '@definition/responsabilidades';
import { AsuntoAncianosType } from '@definition/asuntos_ancianos';
import { LimpiezaConfig } from '@definition/limpieza';
import { PlanEvacuacion } from '@definition/evacuacion';
import { PublicTalkOverrideType } from '@definition/public_talks';
import { applyPublicTalksOverride } from '@utils/public_talks';
import { SongOverrideType } from '@definition/songs';
import { applySongsOverride } from '@utils/songs';
import { SpeakersCongregationsType } from '@definition/speakers_congregations';
import { VisitingSpeakerType } from '@definition/visiting_speakers';
import { SettingsType } from '@definition/settings';
import { SourceWeekType } from '@definition/sources';
import { FieldServiceGroupType } from '@definition/field_service_groups';
import { UserBibleStudyType } from '@definition/user_bible_studies';
import { UserFieldServiceReportType } from '@definition/user_field_service_reports';
import { CongFieldServiceReportType } from '@definition/cong_field_service_reports';
import { BranchFieldServiceReportType } from '@definition/branch_field_service_reports';
import { BranchCongAnalysisType } from '@definition/branch_cong_analysis';
import { MeetingAttendanceType } from '@definition/meeting_attendance';
import { MetadataRecordType } from '@definition/metadata';
import {
  nextExportState,
  PAYLOAD_TO_METADATA_KEY,
  PAYLOAD_KEYS_WITHOUT_FLAG,
} from './export_state';
import { DelegatedFieldServiceReportType } from '@definition/delegated_field_service_reports';
import { UpcomingEventType } from '@definition/upcoming_events';
import { formatDate } from '@utils/date';
import {
  currentActivityMonth,
  personWasPublisherBy,
} from '@services/app/publisher_status';
import { APP_READ_ONLY_ROLES } from '@constants/index';
import { applyPersonsPurge } from '@services/app/persons_trash';
import {
  reconcileOutgoingSpeakerLinks,
  remapOutgoingTalkAssignments,
  resolveLocalCongId,
  tokenize,
} from '@services/app/visiting_speakers_reconcile';

const personIsMS = (person: PersonType) => {
  const hasActive = person?.person_data.privileges?.find(
    (record) =>
      record.privilege === 'ms' &&
      record.end_date === null &&
      record._deleted === false
  );

  return hasActive ? true : false;
};

const personIsPrivilegeActive = (
  person: PersonType,
  privilege: PrivilegeType,
  month?: string
) => {
  if (!month) {
    const isActive = person.person_data.privileges.some(
      (record) =>
        record.privilege === privilege &&
        record.end_date === null &&
        record._deleted === false
    );

    return isActive;
  }

  const history = person.person_data.privileges.filter(
    (record) =>
      record._deleted === false &&
      record.privilege === privilege &&
      record.start_date?.length > 0
  );

  const isActive = history.some((record) => {
    const startDate = new Date(record.start_date);
    const endDate = record.end_date
      ? new Date(record.end_date)
      : new Date(`${month}/01`);

    const startMonth = formatDate(startDate, 'yyyy/MM');
    const endMonth = formatDate(endDate, 'yyyy/MM');

    return month >= startMonth && month <= endMonth;
  });

  return isActive;
};

export const dbGetSettings = async () => {
  const settings = await appDb.app_settings.get(1);

  return settings;
};

export const isMondayDate = (date: string) => {
  if (!date) return false;
  const separator = date.includes('/') ? '/' : '-';
  const parts = date.split(separator);
  if (parts.length < 3) return false;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return false;
  const inputDate = new Date(year, month - 1, day);
  return inputDate.getDay() === 1;
};

export const dbGetMetadata = async () => {
  const metadata = await appDb.metadata.get(1);

  if (!metadata) return {};

  const result = {} as Record<string, string>;

  for (const [key, value] of Object.entries(metadata.metadata)) {
    result[key] = value.version;
  }

  const settings = await dbGetSettings();
  const accountType = settings.user_settings.account_type;
  const userRole = settings.user_settings.cong_role;

  const isSecretary = userRole.includes('secretary');
  const isCoordinator = userRole.includes('coordinator');
  const isAdmin = userRole.includes('admin') || isSecretary || isCoordinator;
  const isPublisher = isAdmin || userRole.includes('publisher');
  const isGroupOverseer = isAdmin || userRole.includes('group_overseers');
  const isLanguageGroupOverseer =
    isAdmin || userRole.includes('language_group_overseers');
  const isElder =
    accountType === 'vip' && (isAdmin || userRole.includes('elder'));
  const isScheduleEditor =
    isAdmin ||
    isGroupOverseer ||
    userRole.some(
      (role) =>
        role === 'midweek_schedule' ||
        role === 'weekend_schedule' ||
        role === 'public_talk_schedule'
    );

  const isServiceCommittee = isAdmin || userRole.includes('service_overseer');
  const isPersonViewer = isScheduleEditor || isElder || isServiceCommittee;
  const isPersonMinimal = !isPersonViewer;

  const isAttendanceTracker =
    isAdmin || userRole.some((role) => role === 'attendance_tracking');

  if (!isPublisher) {
    delete result.user_bible_studies;
    delete result.user_field_service_reports;
    delete result.delegated_field_service_reports;
    delete result.cong_field_service_reports;
  }

  // Schedule editors/viewers (not only elders) need the visiting speakers so
  // the weekend schedule can resolve their names. Keep these tables in the
  // sync metadata for them so delta sync works.
  if (!isElder && !isScheduleEditor) {
    delete result.speakers_congregations;
    delete result.visiting_speakers;
  }

  if (isPersonViewer) {
    delete result.public_sources;
    delete result.public_schedules;
  }

  if (isPersonMinimal) {
    delete result.sources;
    delete result.schedules;
    // departments_schedule is kept: the read-only Departments tab in weekly
    // schedules is visible to every publisher (the editor page is role-gated
    // separately in the router).
  }

  if (!isPersonViewer) {
    delete result.persons;
  }

  if (!isAttendanceTracker && !isLanguageGroupOverseer) {
    delete result.meeting_attendance;
  }

  // Los informes que manda un publicador los recoge y los convierte el
  // dispositivo que se los descarga. Estaba limitado al rol LITERAL de
  // secretario, así que si el secretario no abría la app el informe se quedaba
  // en el servidor y no lo veía nadie —ni el administrador— aunque estuviera
  // entregado. Ahora también los recogen administrador y coordinador: es el
  // mismo trabajo, hecho por quien llegue primero, y así no depende de una
  // sola persona.
  //
  // Las NOTIFICACIONES de informe siguen siendo solo del secretario: las
  // decide `useUnverifiedReports` con `secretaryRoleState`, que sí mira el rol
  // literal, y eso no se toca.
  if (!isAdmin) {
    delete result.incoming_reports;
  }

  if (!isAdmin) {
    delete result.branch_cong_analysis;
    delete result.branch_field_service_reports;
  }

  return result;
};

const dbGetTableData = async () => {
  return await appDb.transaction('r', appDb.tables, async () => {
    const settings = await dbGetSettings();
    const persons = await appDb.persons.toArray();
    const cong_field_service_reports =
      await appDb.cong_field_service_reports.toArray();
    const field_service_groups = await appDb.field_service_groups.toArray();
    const visiting_speakers = await appDb.visiting_speakers.toArray();
    const speakers_congregations = await appDb.speakers_congregations.toArray();
    const user_bible_studies = await appDb.user_bible_studies.toArray();
    const user_field_service_reports =
      await appDb.user_field_service_reports.toArray();
    const delegated_field_service_reports =
      await appDb.delegated_field_service_reports.toArray();
    const branch_cong_analysis = await appDb.branch_cong_analysis.toArray();
    const branch_field_service_reports =
      await appDb.branch_field_service_reports.toArray();
    const sched = await appDb.sched.toArray();
    const departments_schedule = await appDb.departments_schedule.toArray();
    const service_outings = await appDb.service_outings.toArray();
    const exhibitors = await appDb.exhibitors.toArray();
    const responsabilidades = await appDb.responsabilidades.toArray();
    const sources = await appDb.sources.toArray();
    const meeting_attendance = await appDb.meeting_attendance.toArray();
    const upcoming_events = await appDb.upcoming_events.toArray();
    const limpieza_config = await appDb.limpieza_config.get('1');
    const evacuacion_config = await appDb.evacuacion_config.get('1');
    const public_talks_override = await appDb.public_talks_override.get('1');
    const songs_override = await appDb.songs_override.get('1');
    const metadata = await appDb.metadata.get(1);

    const territories = await appDb.territories.toArray();
    const territory_zones = await appDb.territory_zones.toArray();
    const territory_tags = await appDb.territory_tags.toArray();
    const territory_assignments = await appDb.territory_assignments.toArray();
    const territory_campaigns = await appDb.territory_campaigns.toArray();
    const territory_notices = await appDb.territory_notices.toArray();
    const territory_requests = await appDb.territory_requests.toArray();
    const territory_settings = await appDb.territory_settings.toArray();
    const circuit_overseer_visits =
      await appDb.circuit_overseer_visits.toArray();
    const asuntos_ancianos = await appDb.asuntos_ancianos.toArray();

    const congId = speakers_congregations.find(
      (record) =>
        record.cong_data.cong_name.value === settings.cong_settings.cong_name
    )?.id;

    const outgoing_speakers = visiting_speakers
      .filter((record) => {
        const person = persons.find((p) => p.person_uid === record.person_uid);

        if (!person || !person.person_data.privileges) return false;

        const isElder = person.person_data.privileges.some(
          (p) => p.privilege === 'elder' && p._deleted === false
        );

        if (isElder) return true;

        return personIsMS(person);
      })
      .map((record) => {
        return {
          person_uid: record.person_uid,
          speaker_data: {
            ...record.speaker_data,
            local: { value: true, updatedAt: '' },
            cong_id: congId,
          },
        } as VisitingSpeakerType;
      });

    return {
      settings,
      persons,
      outgoing_speakers,
      speakers_congregations,
      visiting_speakers,
      user_bible_studies,
      user_field_service_reports,
      cong_field_service_reports,
      field_service_groups,
      branch_cong_analysis,
      branch_field_service_reports,
      sched,
      departments_schedule,
      service_outings,
      exhibitors,
      responsabilidades,
      asuntos_ancianos,
      sources,
      meeting_attendance,
      metadata,
      delegated_field_service_reports,
      upcoming_events,
      limpieza_config,
      evacuacion_config,
      public_talks_override,
      songs_override,
      territories,
      territory_zones,
      territory_tags,
      territory_assignments,
      territory_campaigns,
      territory_notices,
      territory_requests,
      territory_settings,
      circuit_overseer_visits,
    };
  });
};

const dbInsertOutgoingTalks = async (
  talks: OutgoingTalkExportScheduleType[]
) => {
  if (!Array.isArray(talks)) return;

  try {
    // La reconciliación vive en outgoingTalksMerge (módulo puro, con pruebas):
    // qué se quita, qué se añade, qué gana por fecha y qué semanas hay que
    // escribir de verdad. Aquí solo se lee la tabla y se guarda el resultado.
    const schedules = await appDb.sched.toArray();
    const schedulesToUpdate = mergeOutgoingTalks(schedules, talks);

    if (schedulesToUpdate.length > 0) {
      await appDb.sched.bulkPut(schedulesToUpdate);
    }
  } catch (error) {
    throw new Error(`outgoing_talks: ${error}`);
  }
};

const convertObjectToArray = (settings: SettingsType) => {
  if (
    settings?.cong_settings?.display_name_enabled &&
    !Array.isArray(settings.cong_settings.display_name_enabled)
  ) {
    const dateA =
      settings.cong_settings.display_name_enabled['meetings']['updatedAt'];

    const dateB =
      settings.cong_settings.display_name_enabled['others']['updatedAt'];

    const meetings =
      settings.cong_settings.display_name_enabled['meetings']['value'];

    settings.cong_settings.display_name_enabled = [
      {
        type: 'main',
        _deleted: false,
        // Se sigue mirando la fecha del `others` del formato viejo aunque el
        // campo ya no exista: es la marca de tiempo que decide qué registro
        // gana en la fusión, y rebajarla haría que este perdiera contra uno
        // más antiguo. Lo que desaparece es el VALOR, no la fecha.
        updatedAt: dateA > dateB ? dateA : dateB,
        meetings,
      },
    ];
  }

  if (
    settings?.cong_settings?.schedule_exact_date_enabled &&
    !Array.isArray(settings.cong_settings.schedule_exact_date_enabled)
  ) {
    const updatedAt =
      settings.cong_settings.schedule_exact_date_enabled['updatedAt'];

    const value = settings.cong_settings.schedule_exact_date_enabled['value'];

    settings.cong_settings.schedule_exact_date_enabled = [
      {
        type: 'main',
        _deleted: false,
        updatedAt,
        value,
      },
    ];
  }

  if (
    settings?.cong_settings?.attendance_online_record &&
    !Array.isArray(settings.cong_settings.attendance_online_record)
  ) {
    const updatedAt =
      settings.cong_settings.attendance_online_record['updatedAt'];

    const value = settings.cong_settings.attendance_online_record['value'];

    settings.cong_settings.attendance_online_record = [
      {
        type: 'main',
        _deleted: false,
        updatedAt,
        value,
      },
    ];
  }

  if (typeof settings?.user_settings?.data_view === 'string') {
    settings.user_settings.data_view = {
      value: settings.user_settings.data_view,
      updatedAt: new Date().toISOString(),
    };
  }

  if (typeof settings?.cong_settings.cong_number === 'string') {
    settings.cong_settings.cong_number = {
      value: settings.cong_settings.cong_number,
      updatedAt: new Date().toISOString(),
    };
  }

  return settings;
};

const dbRestoreSettings = async (
  backupData: BackupDataType,
  accessCode: string,
  masterKey?: string
) => {
  try {
    if (!backupData.app_settings) return;

    const remoteSettings = backupData.app_settings as SettingsType;

    delete remoteSettings.cong_settings.cong_master_key;
    delete remoteSettings.cong_settings.cong_access_code;

    decryptObject({
      data: remoteSettings,
      table: 'app_settings',
      accessCode,
      masterKey,
    });

    const settings = await appDb.app_settings.get(1);

    const localSettings = structuredClone(settings);

    convertObjectToArray(remoteSettings);
    convertObjectToArray(localSettings);

    syncFromRemote(localSettings, remoteSettings);

    if (backupData.metadata.user_settings) {
      localSettings.user_settings.cong_role =
        remoteSettings.user_settings.cong_role;
      localSettings.user_settings.user_local_uid =
        remoteSettings.user_settings.user_local_uid;
      localSettings.user_settings.user_members_delegate =
        remoteSettings.user_settings.user_members_delegate;
    }

    if (
      backupData.metadata.cong_settings &&
      localSettings.user_settings.account_type === 'vip'
    ) {
      // force to use local value
      localSettings.cong_settings.cong_new = settings.cong_settings.cong_new;
      localSettings.cong_settings.cong_migrated =
        settings.cong_settings.cong_migrated ?? false;

      if (localSettings?.cong_settings['source_material_auto_import']) {
        delete localSettings.cong_settings['source_material_auto_import'];
      }

      const midweekSettings =
        localSettings?.cong_settings.midweek_meeting || [];

      for (const midweekSetting of midweekSettings) {
        if (midweekSetting['opening_prayer_auto_assigned']) {
          delete midweekSetting['opening_prayer_auto_assigned'];
        }

        if (midweekSetting['closing_prayer_auto_assigned']) {
          delete midweekSetting['closing_prayer_auto_assigned'];
        }
      }
    }

    if (
      backupData.metadata.cong_settings &&
      localSettings.user_settings.account_type === 'pocket'
    ) {
      for (const [key, value] of Object.entries(remoteSettings.cong_settings)) {
        localSettings.cong_settings[key] = value;
      }
    }

    if (!backupData.metadata.user_settings) {
      delete localSettings.user_settings;
    }

    if (!backupData.metadata.cong_settings) {
      delete localSettings.cong_settings;
    }

    // `update` es una mezcla por clave de primer nivel (las claves borradas
    // arriba significan "no toques eso"), así que se compara exactamente lo
    // que se iba a escribir. Si ninguna clave cambia, no se escribe: los
    // ajustes los observa toda la app, y reescribirlos idénticos en cada
    // vuelta del sync redibujaba la pantalla entera. Ver isSameRecord.
    const savedSettings = settings as unknown as Record<string, unknown>;
    const mergedSettings = localSettings as unknown as Record<string, unknown>;

    const settingsChanged = Object.keys(mergedSettings).some(
      (key) => !isSameRecord(savedSettings[key], mergedSettings[key])
    );

    if (settingsChanged) {
      await appDb.app_settings.update(1, localSettings);
    }
  } catch (error) {
    throw new Error(`settings: ${error.message}`);
  }
};

const dbRestorePersons = async (
  backupData: BackupDataType,
  accessCode: string,
  masterKey?: string
) => {
  try {
    if (!backupData.persons) return;

    const remotePersons = (backupData.persons as object[]).map(
      (person: PersonType) => {
        decryptObject({
          data: person,
          table: 'persons',
          accessCode,
          masterKey,
        });

        // remove old key
        delete person.person_data.categories;

        // clean up keys
        if (
          person.person_data.family_members &&
          typeof person.person_data.family_members === 'string'
        ) {
          delete person.person_data.family_members;
        }

        return person;
      }
    );

    remotePersons.forEach((person) => {
      const assignments = person.person_data.assignments;

      if (assignments && assignments.length === 0) {
        person.person_data.assignments.push({
          type: 'main',
          updatedAt: '',
          values: [],
        });
      }

      if (
        assignments &&
        assignments.length > 0 &&
        'code' in assignments.at(0)
      ) {
        const codes: number[] = assignments
          .filter((a) => !a['_deleted'])
          .map((a) => a['code']);

        person.person_data.assignments.length = 0;
        person.person_data.assignments = [
          {
            type: 'main',
            updatedAt: new Date().toISOString(),
            values: codes.filter((code) => code !== undefined),
          },
        ];
      }

      if (assignments) {
        person.person_data.assignments = person.person_data.assignments.filter(
          (record) => 'code' in record === false
        );
      }
    });

    const persons = await appDb.persons.toArray();

    const personToUpdate: PersonType[] = [];

    for (const remotePerson of remotePersons) {
      const localPerson = persons.find(
        (record) => record.person_uid === remotePerson.person_uid
      );

      if (!localPerson) {
        personToUpdate.push(remotePerson);
      }

      if (localPerson) {
        const newPerson = structuredClone(localPerson);
        syncFromRemote(newPerson, remotePerson);

        // Si la fusión no ha cambiado NADA, no se guarda. Escribir un registro
        // idéntico al que ya está en Dexie no cambia el dato, pero despierta a
        // los observadores de la tabla y redibuja la pantalla entera: es el
        // parpadeo que aparecía solo cada pocos minutos (el ciclo de sync
        // reescribía todas las tablas en cada vuelta). Ver isSameRecord.
        if (!isSameRecord(localPerson, newPerson)) {
          personToUpdate.push(newPerson);
        }
      }
    }

    if (personToUpdate.length > 0) {
      await appDb.persons.bulkPut(personToUpdate);
    }
  } catch (error) {
    throw new Error(`persons: ${error.message}`);
  }
};

const dbRestoreUpcomingEvents = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.upcoming_events) return;

    const remoteEvents = (
      backupData.upcoming_events as UpcomingEventType[]
    ).map((event: UpcomingEventType) => {
      decryptObject({
        data: event,
        table: 'upcoming_events',
        accessCode,
      });

      // clean up keys
      if (event.updatedAt) {
        event.event_data._deleted = event._deleted;
        event.event_data.updatedAt = event.updatedAt;

        delete event._deleted;
        delete event.updatedAt;
      }

      return event;
    });

    const events = await appDb.upcoming_events.toArray();

    const eventToUpdate: UpcomingEventType[] = [];

    for (const remoteEvent of remoteEvents) {
      const localEvent = events.find(
        (record) => record.event_uid === remoteEvent.event_uid
      );

      if (!localEvent) {
        eventToUpdate.push(remoteEvent);
      }

      if (localEvent) {
        const newEvent = structuredClone(localEvent);
        syncFromRemote(newEvent, remoteEvent);

        // Solo se guarda lo que ha cambiado de verdad: ver isSameRecord.
        if (!isSameRecord(localEvent, newEvent)) {
          eventToUpdate.push(newEvent);
        }
      }
    }

    if (eventToUpdate.length > 0) {
      await appDb.upcoming_events.bulkPut(eventToUpdate);
    }
  } catch (error) {
    throw new Error(`upcoming_events: ${error.message}`);
  }
};

const dbRestoreSpeakersCongregations = async (
  backupData: BackupDataType,
  accessCode: string,
  masterKey?: string,
  forceReplace = false
) => {
  try {
    if (!backupData.speakers_congregations) return;

    // Misma tolerancia por registro que en visiting_speakers: un registro
    // indescifrable no puede abortar la restauración entera (decryptData
    // lanza al fallar). Se omite y el resto continúa.
    const remoteCongregations: SpeakersCongregationsType[] = [];

    for (const congregation of backupData.speakers_congregations as SpeakersCongregationsType[]) {
      try {
        decryptObject({
          data: congregation,
          table: 'speakers_congregations',
          accessCode,
          masterKey,
        });

        remoteCongregations.push(congregation);
      } catch (err) {
        console.error(
          '[backup] speakers_congregations: registro indescifrable, se omite:',
          err
        );
      }
    }

    const congregations = await appDb.speakers_congregations.toArray();

    const congsToUpdate: SpeakersCongregationsType[] = [];

    for (const remoteCongregation of remoteCongregations) {
      if (!remoteCongregation || !remoteCongregation.id) continue;

      // Reemplazo forzado (admin restauró un snapshot de servidor): se toma la
      // versión del servidor TAL CUAL, sin fusionar ni mirar fechas. Es lo que
      // hace que la restauración AGUANTE: sin esto, una lápida local más nueva
      // ganaba el merge por "último updatedAt" y volvía a borrar el registro
      // recién restaurado en el siguiente ciclo (incidente 2026-07-13).
      if (forceReplace) {
        // Sigue pisando lo local si difiere; solo se ahorra la reescritura de
        // un registro ya idéntico al del servidor. Ver isSameRecord.
        const sameAsLocal = congregations.find(
          (record) => record.id === remoteCongregation.id
        );

        if (!isSameRecord(sameAsLocal, remoteCongregation)) {
          congsToUpdate.push(remoteCongregation);
        }

        continue;
      }

      const localCongregation = congregations.find(
        (record) => record.id === remoteCongregation.id
      );

      if (!localCongregation) {
        congsToUpdate.push(remoteCongregation);
      }

      if (localCongregation) {
        const newCongregation = structuredClone(localCongregation);
        syncFromRemote(newCongregation, remoteCongregation);

        // Solo se guarda lo que ha cambiado de verdad: ver isSameRecord.
        if (!isSameRecord(localCongregation, newCongregation)) {
          congsToUpdate.push(newCongregation);
        }
      }
    }

    if (congsToUpdate.length > 0) {
      await appDb.speakers_congregations.bulkPut(congsToUpdate);
    }
  } catch (error) {
    throw new Error(`speakers_congregations: ${error.message}`);
  }
};

const dbRestoreVisitingSpeakers = async (
  backupData: BackupDataType,
  accessCode: string,
  masterKey?: string,
  forceReplace = false
) => {
  try {
    if (!backupData.visiting_speakers) return [];

    // Tolerancia por registro: el blob del servidor puede traer registros
    // indescifrables (el propio backend los reconoce y preserva — ver
    // circuit_sync_controller, "undecryptableSpeakersRaw"). decryptData
    // LANZA al fallar, y sin este try/catch un solo registro corrupto
    // abortaba la transacción ENTERA de dbRestoreFromBackup en cada sync,
    // en silencio: ninguna tabla se restauraba y la reconciliación de
    // oradores nunca llegaba a ejecutarse (los huérfanos del Sheet quedaban
    // huérfanos para siempre). El registro malo se omite y el resto sigue.
    const decryptedSpeakers: VisitingSpeakerType[] = [];

    for (const speaker of backupData.visiting_speakers as VisitingSpeakerType[]) {
      try {
        decryptObject({
          data: speaker,
          table: 'visiting_speakers',
          accessCode,
          masterKey,
        });

        decryptedSpeakers.push(speaker);
      } catch (err) {
        console.error(
          '[backup] visiting_speakers: registro indescifrable, se omite:',
          err
        );
      }
    }

    // La sincronización diaria del circuito (Google Sheets → API → esta
    // restauración) no conoce el person_uid interno de la app y genera el
    // suyo propio para nuestros discursantes salientes. Se reconecta aquí,
    // en cada restauración, con su Persona real por nombre — es el punto de
    // entrada real de esos datos (a diferencia de la importación manual de
    // un backup JSON, que es otro camino distinto y mucho menos frecuente).
    const persons = await appDb.persons.toArray();
    const activePersons = persons.filter((person) => {
      if (person._deleted.value) return false;
      return !(person.person_data.archived?.value ?? false);
    });

    const congregations = await appDb.speakers_congregations.toArray();
    const settings = await appDb.app_settings.get(1);
    const localCongId = resolveLocalCongId(
      congregations,
      settings?.cong_settings.cong_name ?? '',
      settings?.cong_settings.cong_number.value ?? ''
    );

    // Ids de las congregaciones que existen como registro: lo que no esté aquí
    // es un cong_id phantom que reconcile sanea a la congregación de casa (así
    // un orador saliente nuestro que quedó apuntando a una congregación
    // inexistente vuelve a aparecer en el catálogo en la restauración diaria).
    const validCongIds = new Set(congregations.map((record) => record.id));

    const {
      speakers: remoteSpeakers,
      reconciledUids,
      healedCongUids,
    } = reconcileOutgoingSpeakerLinks(
      decryptedSpeakers,
      activePersons,
      localCongId,
      validCongIds
    );

    const healedCongSet = new Set(healedCongUids);

    const speakers = await appDb.visiting_speakers.toArray();

    const speakersToUpdate: VisitingSpeakerType[] = [];

    // Si ya existía localmente un registro huérfano bajo el person_uid
    // antiguo (de una sincronización previa a esta reconciliación), se le
    // pone LÁPIDA (_deleted) en vez de borrarlo en duro. Con el borrado
    // duro, la eliminación no viajaba nunca al servidor: su copia del
    // huérfano seguía viva y volvía a bajar en la siguiente descarga,
    // resucitándolo una y otra vez (y la deduplicación por nombre, al ver
    // huérfano fresco + enlazado con el mismo nombre, a veces mataba al
    // enlazado — "borra a ciertos hermanos"). La lápida sube con la tabla
    // y mata la copia del servidor de una vez.
    for (const { oldUid } of reconciledUids) {
      const stale = speakers.find((record) => record.person_uid === oldUid);

      if (stale && !stale._deleted.value) {
        speakersToUpdate.push({
          ...stale,
          _deleted: { value: true, updatedAt: new Date().toISOString() },
        });
      }
    }

    for (const remoteSpeaker of remoteSpeakers) {
      if (!remoteSpeaker || !remoteSpeaker.person_uid) continue;

      // Reemplazo forzado (admin restauró un snapshot de servidor): se toma la
      // versión del servidor TAL CUAL (ya reconciliada arriba), sin fusionar ni
      // mirar fechas. Es lo que hace que la restauración AGUANTE: sin esto, una
      // lápida local más nueva ganaba el merge por "último updatedAt" y volvía
      // a borrar al orador recién restaurado en el siguiente ciclo (que es
      // exactamente lo que Carlos vio: "no sirvió el respaldo del servidor").
      if (forceReplace) {
        // Sigue pisando lo local si difiere; solo se ahorra la reescritura de
        // un registro ya idéntico al del servidor. Ver isSameRecord.
        const sameAsLocal = speakers.find(
          (record) => record.person_uid === remoteSpeaker.person_uid
        );

        if (!isSameRecord(sameAsLocal, remoteSpeaker)) {
          speakersToUpdate.push(remoteSpeaker);
        }

        continue;
      }

      const localSpeaker = speakers.find(
        (record) => record.person_uid === remoteSpeaker.person_uid
      );

      if (!localSpeaker) {
        speakersToUpdate.push(remoteSpeaker);
      }

      if (localSpeaker) {
        const newSpeaker = structuredClone(localSpeaker);
        syncFromRemote(newSpeaker, remoteSpeaker);

        // El cong_id es un campo denormalizado plano (sin updatedAt), así que
        // syncFromRemote podría no arrastrar el sanado; se fuerza aquí para el
        // que reconcile marcó como phantom, garantizando que vuelva a la
        // congregación de casa.
        if (localCongId && healedCongSet.has(remoteSpeaker.person_uid)) {
          newSpeaker.speaker_data.cong_id = localCongId;
        }

        // Se compara DESPUÉS del sanado del cong_id, que también es un cambio
        // que hay que guardar. Solo se escribe lo que ha cambiado de verdad.
        if (!isSameRecord(localSpeaker, newSpeaker)) {
          speakersToUpdate.push(newSpeaker);
        }
      }
    }

    if (speakersToUpdate.length > 0) {
      await appDb.visiting_speakers.bulkPut(speakersToUpdate);
    }

    return reconciledUids;
  } catch (error) {
    throw new Error(`visiting_speakers: ${error.message}`);
  }
};

const dbRestoreFieldGroups = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.field_service_groups) return;

    const remoteGroups = (backupData.field_service_groups as object[]).map(
      (group: FieldServiceGroupType) => {
        decryptObject({
          data: group,
          table: 'field_service_groups',
          accessCode,
        });

        return group;
      }
    );

    const groups = await appDb.field_service_groups.toArray();

    const groupsToUpdate: FieldServiceGroupType[] = [];

    for (const remoteGroup of remoteGroups) {
      const localGroup = groups.find(
        (record) => record.group_id === remoteGroup.group_id
      );

      if (!localGroup) {
        groupsToUpdate.push(remoteGroup);
      }

      if (localGroup) {
        const newGroup = structuredClone(localGroup);
        syncFromRemote(newGroup, remoteGroup);

        // Solo se guarda lo que ha cambiado de verdad: ver isSameRecord.
        if (!isSameRecord(localGroup, newGroup)) {
          groupsToUpdate.push(newGroup);
        }
      }
    }

    if (groupsToUpdate.length > 0) {
      await appDb.field_service_groups.bulkPut(groupsToUpdate);
    }
  } catch (error) {
    throw new Error(`field_service_groups: ${error.message}`);
  }
};

const dbRestoreUserStudies = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.user_bible_studies) return;

    const remoteData = (backupData.user_bible_studies as object[]).map(
      (data: UserBibleStudyType) => {
        decryptObject({
          data,
          table: 'user_bible_studies',
          accessCode,
        });

        return data;
      }
    );

    const localData = await appDb.user_bible_studies.toArray();

    const dataToUpdate: UserBibleStudyType[] = [];

    for (const remoteItem of remoteData) {
      const localItem = localData.find(
        (record) => record.person_uid === remoteItem.person_uid
      );

      if (!localItem) {
        dataToUpdate.push(remoteItem);
      }

      if (localItem) {
        const newItem = structuredClone(localItem);
        syncFromRemote(newItem, remoteItem);

        // Solo se guarda lo que ha cambiado de verdad: ver isSameRecord.
        if (!isSameRecord(localItem, newItem)) {
          dataToUpdate.push(newItem);
        }
      }
    }

    if (dataToUpdate.length > 0) {
      await appDb.user_bible_studies.bulkPut(dataToUpdate);
    }
  } catch (error) {
    throw new Error(`user_bible_studies: ${error.message}`);
  }
};

const dbRestoreUserReports = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.user_field_service_reports) return;

    const remoteData = (
      backupData.user_field_service_reports as UserFieldServiceReportType[]
    ).map((data) => {
      decryptObject({
        data,
        table: 'user_field_service_reports',
        accessCode,
      });

      return data;
    });

    const localData = await appDb.user_field_service_reports.toArray();

    const dataToUpdate: UserFieldServiceReportType[] = [];

    for (const remoteItem of remoteData) {
      const localItem = localData.find(
        (record) => record.report_date === remoteItem.report_date
      );

      if (!localItem) {
        dataToUpdate.push(remoteItem);
      }

      if (localItem) {
        const newItem = structuredClone(localItem);
        syncFromRemote(newItem, remoteItem);

        // Solo se guarda lo que ha cambiado de verdad: ver isSameRecord.
        if (!isSameRecord(localItem, newItem)) {
          dataToUpdate.push(newItem);
        }
      }
    }

    if (dataToUpdate.length > 0) {
      await appDb.user_field_service_reports.bulkPut(dataToUpdate);
    }
  } catch (error) {
    throw new Error(`user_field_service_reports: ${error.message}`);
  }
};

const dbRestoreCongReports = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.cong_field_service_reports) return;

    const settings = await appDb.app_settings.get(1);

    const userRole = settings.user_settings.cong_role;

    const secretaryRole = userRole.includes('secretary');
    const coordinatorRole = userRole.includes('coordinator');
    const adminRole =
      userRole.includes('admin') || secretaryRole || coordinatorRole;
    const publisherRole = userRole.includes('publisher');

    const allowRestore = adminRole || publisherRole;

    if (allowRestore) {
      const remoteData = (
        backupData.cong_field_service_reports as CongFieldServiceReportType[]
      ).map((data) => {
        decryptObject({
          data,
          table: 'cong_field_service_reports',
          accessCode,
        });

        return data;
      });

      const localData = await appDb.cong_field_service_reports.toArray();

      const dataToUpdate: CongFieldServiceReportType[] = [];

      for (const remoteItem of remoteData) {
        const localItem = localData.find(
          (record) => record.report_id === remoteItem.report_id
        );

        if (!localItem) {
          dataToUpdate.push(remoteItem);
        }

        if (localItem) {
          const newItem = structuredClone(localItem);
          syncFromRemote(newItem, remoteItem);

          // Solo se guarda lo que ha cambiado de verdad: ver isSameRecord.
          if (!isSameRecord(localItem, newItem)) {
            dataToUpdate.push(newItem);
          }
        }
      }

      if (dataToUpdate.length > 0) {
        await appDb.cong_field_service_reports.bulkPut(dataToUpdate);
      }
    }
  } catch (error) {
    throw new Error(`cong_field_service_reports: ${error.message}`);
  }
};

const dbRestoreBranchReports = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.branch_field_service_reports) return;

    const remoteData = (
      backupData.branch_field_service_reports as BranchFieldServiceReportType[]
    ).map((data) => {
      decryptObject({
        data,
        table: 'branch_field_service_reports',
        accessCode,
      });

      return data;
    });

    const localData = await appDb.branch_field_service_reports.toArray();

    const dataToUpdate: BranchFieldServiceReportType[] = [];

    for (const remoteItem of remoteData) {
      const localItem = localData.find(
        (record) => record.report_date === remoteItem.report_date
      );

      if (!localItem) {
        dataToUpdate.push(remoteItem);
      }

      if (localItem) {
        const newItem = structuredClone(localItem);
        syncFromRemote(newItem, remoteItem);

        // Solo se guarda lo que ha cambiado de verdad: ver isSameRecord.
        if (!isSameRecord(localItem, newItem)) {
          dataToUpdate.push(newItem);
        }
      }
    }

    if (dataToUpdate.length > 0) {
      await appDb.branch_field_service_reports.bulkPut(dataToUpdate);
    }
  } catch (error) {
    throw new Error(`branch_field_service_reports: ${error.message}`);
  }
};

const dbRestoreBranchCongAnalysis = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.branch_cong_analysis) return;

    const remoteData = (
      backupData.branch_cong_analysis as BranchCongAnalysisType[]
    ).map((data) => {
      decryptObject({
        data,
        table: 'branch_cong_analysis',
        accessCode,
      });

      return data;
    });

    const localData = await appDb.branch_cong_analysis.toArray();

    const dataToUpdate: BranchCongAnalysisType[] = [];

    for (const remoteItem of remoteData) {
      const localItem = localData.find(
        (record) => record.report_date === remoteItem.report_date
      );

      if (!localItem) {
        dataToUpdate.push(remoteItem);
      }

      if (localItem) {
        const newItem = structuredClone(localItem);
        syncFromRemote(newItem, remoteItem);

        // Solo se guarda lo que ha cambiado de verdad: ver isSameRecord.
        if (!isSameRecord(localItem, newItem)) {
          dataToUpdate.push(newItem);
        }
      }
    }

    if (dataToUpdate.length > 0) {
      await appDb.branch_cong_analysis.bulkPut(dataToUpdate);
    }
  } catch (error) {
    throw new Error(`branch_cong_analysis: ${error.message}`);
  }
};

const dbRestoreMeetingAttendance = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.meeting_attendance) return;

    const remoteData = (
      backupData.meeting_attendance as MeetingAttendanceType[]
    ).map((data) => {
      decryptObject({
        data,
        table: 'meeting_attendance',
        accessCode,
      });

      return data;
    });

    const localData = await appDb.meeting_attendance.toArray();

    const dataToUpdate: MeetingAttendanceType[] = [];

    for (const remoteItem of remoteData) {
      const localItem = localData.find(
        (record) => record.month_date === remoteItem.month_date
      );

      if (!localItem) {
        dataToUpdate.push(remoteItem);
      }

      if (localItem) {
        const newItem = structuredClone(localItem);
        syncFromRemote(newItem, remoteItem);

        // Solo se guarda lo que ha cambiado de verdad: ver isSameRecord.
        if (!isSameRecord(localItem, newItem)) {
          dataToUpdate.push(newItem);
        }
      }
    }

    if (dataToUpdate.length > 0) {
      await appDb.meeting_attendance.bulkPut(dataToUpdate);
    }
  } catch (error) {
    throw new Error(`meeting_attendance: ${error.message}`);
  }
};

const dbRestoreSources = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.sources) return;

    const remoteData = (backupData.sources as SourceWeekType[]).map((data) => {
      decryptObject({
        data,
        table: 'sources',
        accessCode,
      });

      return data;
    });

    const localData = await appDb.sources.toArray();

    const validRemoteData = remoteData.filter((record) =>
      isMondayDate(record.weekOf)
    );

    // Algunas semanas (legadas/incompletas) llegan sin midweek_meeting o
    // weekend_meeting del todo — antes esto reventaba toda la transacción de
    // restauración (incluyendo programas, departamentos, exhibidores, etc.)
    // para CUALQUIER usuario que recibiera esa semana, no solo la afectada.
    validRemoteData.forEach((source) => {
      const midweekEvent = source.midweek_meeting?.event_name;

      if (typeof midweekEvent === 'object' && !Array.isArray(midweekEvent)) {
        source.midweek_meeting.event_name = [
          {
            type: 'main',
            value: midweekEvent['value'],
            updatedAt: midweekEvent['updatedAt'],
          },
        ];
      }

      const weekendEvent = source.weekend_meeting?.event_name;

      if (typeof weekendEvent === 'object' && !Array.isArray(weekendEvent)) {
        source.weekend_meeting.event_name = [
          {
            type: 'main',
            value: weekendEvent['value'],
            updatedAt: weekendEvent['updatedAt'],
          },
        ];
      }
    });

    const dataToUpdate: SourceWeekType[] = [];

    for (const remoteItem of validRemoteData) {
      const localItem = localData.find(
        (record) => record.weekOf === remoteItem.weekOf
      );

      if (!localItem) {
        dataToUpdate.push(remoteItem);
      }

      if (localItem) {
        const newItem = structuredClone(localItem);

        if (!Array.isArray(newItem.midweek_meeting?.event_name)) {
          delete newItem.midweek_meeting?.event_name;
        }

        if (!Array.isArray(newItem.weekend_meeting?.event_name)) {
          delete newItem.weekend_meeting?.event_name;
        }

        syncFromRemote(newItem, remoteItem);

        // Solo se guarda lo que ha cambiado de verdad: ver isSameRecord. La
        // comparación es contra el registro TAL CUAL está en la base, así que
        // la limpieza de `event_name` de aquí arriba cuenta como cambio.
        if (!isSameRecord(localItem, newItem)) {
          dataToUpdate.push(newItem);
        }
      }
    }

    const invalidLocalData = localData.filter(
      (record) => !isMondayDate(record.weekOf)
    );

    if (invalidLocalData.length > 0) {
      const weeks = invalidLocalData.map((record) => record.weekOf);
      await appDb.sources.bulkDelete(weeks);
    }

    if (dataToUpdate.length > 0) {
      await appDb.sources.bulkPut(dataToUpdate);
    }
  } catch (error) {
    throw new Error(`sources: ${error.message}`);
  }
};

const dbRestoreDepartmentsSchedule = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.departments_schedule) return;

    const remoteData = (backupData.departments_schedule as DeptWeekType[]).map(
      (data) => {
        decryptObject({
          data,
          table: 'departments_schedule',
          accessCode,
        });

        return data;
      }
    );

    const localData = await appDb.departments_schedule.toArray();

    const validRemoteData = remoteData.filter((record) =>
      isMondayDate(record.weekOf)
    );

    const dataToUpdate: DeptWeekType[] = [];

    for (const remoteItem of validRemoteData) {
      const localItem = localData.find(
        (record) => record.weekOf === remoteItem.weekOf
      );

      if (!localItem) {
        dataToUpdate.push(remoteItem);
      } else {
        const remoteUpdated = remoteItem.updatedAt || '';
        const localUpdated = localItem.updatedAt || '';

        if (remoteUpdated > localUpdated) {
          const newItem = structuredClone(localItem);
          syncFromRemote(newItem, remoteItem);

          // Solo se guarda lo que ha cambiado de verdad: ver isSameRecord.
          if (!isSameRecord(localItem, newItem)) {
            dataToUpdate.push(newItem);
          }
        }
      }
    }

    const invalidLocalData = localData.filter(
      (record) => !isMondayDate(record.weekOf)
    );

    if (invalidLocalData.length > 0) {
      const weeks = invalidLocalData.map((record) => record.weekOf);
      await appDb.departments_schedule.bulkDelete(weeks);
    }

    if (dataToUpdate.length > 0) {
      await appDb.departments_schedule.bulkPut(dataToUpdate);
    }
  } catch (error) {
    throw new Error(`departments_schedule: ${error.message}`);
  }
};

const dbRestoreServiceOutings = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.service_outings) return;

    const remoteData = (
      backupData.service_outings as ServiceOutingWeekType[]
    ).map((data) => {
      decryptObject({
        data,
        table: 'service_outings',
        accessCode,
      });

      return data;
    });

    const localData = await appDb.service_outings.toArray();
    const validRemoteData = remoteData.filter(
      (record) => isMondayDate(record.weekOf) || record.weekOf === 'settings'
    );

    const dataToUpdate: ServiceOutingWeekType[] = [];

    for (const remoteItem of validRemoteData) {
      const localItem = localData.find(
        (record) => record.weekOf === remoteItem.weekOf
      );

      if (!localItem) {
        dataToUpdate.push(remoteItem);
      } else {
        const remoteUpdated = remoteItem.updatedAt || '';
        const localUpdated = localItem.updatedAt || '';

        if (remoteUpdated > localUpdated) {
          // El registro 'settings' guarda availability como un mapa plano
          // {person_uid: string[]} — syncFromRemote empareja arrays por
          // 'id'/'type'/'talk_number', y un array de strings no tiene
          // ninguno de esos, así que un cambio de disponibilidad de un
          // publicador se descartaba en silencio si el mapa ya existía
          // localmente. El registro 'settings' comparte un solo updatedAt
          // para todo, así que no hace falta fusionar campo por campo: si el
          // remoto es más nuevo, gana entero (igual que en exhibitors).
          // En ambas ramas se guarda solo si el resultado difiere de lo que ya
          // está en la base: ver isSameRecord.
          //
          // LAS SEMANAS TAMBIÉN GANAN ENTERAS. Antes pasaban por
          // `syncFromRemote`, que aquí no aporta nada —el registro lleva UNA
          // sola fecha, no una por campo, así que no hay nada que decidir campo
          // a campo— y en cambio tiene un filo: nunca quita lo que solo está en
          // local. O sea, que todo lo que se QUITABA en un dispositivo no
          // llegaba nunca a los demás que ya lo tuvieran: retirar a un
          // conductor dejaba al hermano viendo su salida en Mis asignaciones
          // para siempre, y quitar una hora a medida o un turno añadido a la
          // semana del superintendente de circuito no se enteraba nadie.
          //
          // Es lo mismo que ya hacen Exhibidores (aquí abajo) y el servidor al
          // fusionar esta tabla: la semana más nueva gana entera.
          if (!isSameRecord(localItem, remoteItem)) {
            dataToUpdate.push(remoteItem);
          }
        }
      }
    }

    const invalidLocalData = localData.filter(
      (record) => !isMondayDate(record.weekOf) && record.weekOf !== 'settings'
    );

    if (invalidLocalData.length > 0) {
      const weeks = invalidLocalData.map((record) => record.weekOf);
      await appDb.service_outings.bulkDelete(weeks);
    }

    if (dataToUpdate.length > 0) {
      await appDb.service_outings.bulkPut(dataToUpdate);
    }
  } catch (error) {
    throw new Error(`service_outings: ${error.message}`);
  }
};

const dbRestoreExhibitors = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.exhibitors) return;

    const remoteData = (backupData.exhibitors as ExhibitorWeekType[]).map(
      (data) => {
        decryptObject({
          data,
          table: 'exhibitors',
          accessCode,
        });

        return data;
      }
    );

    const localData = await appDb.exhibitors.toArray();
    const validRemoteData = remoteData.filter(
      (record) => isMondayDate(record.weekOf) || record.weekOf === 'settings'
    );

    const dataToUpdate: ExhibitorWeekType[] = [];

    for (const remoteItem of validRemoteData) {
      const localItem = localData.find(
        (record) => record.weekOf === remoteItem.weekOf
      );

      if (!localItem) {
        dataToUpdate.push(remoteItem);
      } else {
        const remoteUpdated = remoteItem.updatedAt || '';
        const localUpdated = localItem.updatedAt || '';

        // syncFromRemote fusiona arrays emparejando por 'id'/'type'/
        // 'talk_number' — pero ExhibitorWeekTurnType usa turnId+date, así
        // que nunca encontraba coincidencia y descartaba en silencio los
        // turnos nuevos/editados del remoto (mientras igual actualizaba
        // updatedAt, aparentando que sí se sincronizó). Como todo el
        // registro de la semana comparte un solo updatedAt, no hace falta
        // fusionar campo por campo: si el remoto es más nuevo, gana entero.
        // Solo se guarda lo que ha cambiado de verdad: ver isSameRecord.
        if (
          remoteUpdated > localUpdated &&
          !isSameRecord(localItem, remoteItem)
        ) {
          dataToUpdate.push(remoteItem);
        }
      }
    }

    const invalidLocalData = localData.filter(
      (record) => !isMondayDate(record.weekOf) && record.weekOf !== 'settings'
    );

    if (invalidLocalData.length > 0) {
      const weeks = invalidLocalData.map((record) => record.weekOf);
      await appDb.exhibitors.bulkDelete(weeks);
    }

    if (dataToUpdate.length > 0) {
      await appDb.exhibitors.bulkPut(dataToUpdate);
    }
  } catch (error) {
    throw new Error(`exhibitors: ${error.message}`);
  }
};

/**
 * Descifra lo que este móvil guardó cifrado en los programas cuando aún no
 * conocía esos campos. Ver `repararCifradoSueltoFinDeSemana`.
 *
 * Corre en CADA ciclo y no solo con programas nuevos del servidor: lo que hay
 * que arreglar ya está en la base, y el servidor no vuelve a mandar una semana
 * que para él este móvil ya tiene. No escribe nada si no hay nada que arreglar
 * (ver la regla de `isSameRecord` en CLAUDE.md), y no marca nada para subir: no
 * es una edición.
 *
 * NUNCA lanza. Lo peor que puede pasar es que se quede como estaba, y eso la
 * app ya lo sabe leer; un fallo aquí no puede costarle a nadie la bajada del
 * resto, ni el aviso de «datos listos» (`lastRestoreFailedCategories`).
 */
const dbRepararCifradoSueltoSched = async (accessCode: string) => {
  try {
    const semanas = await appDb.sched.toArray();

    const reparadas: SchedWeekType[] = [];

    for (const semana of semanas) {
      const reparada = repararCifradoSueltoFinDeSemana(semana, accessCode);

      if (reparada) reparadas.push(reparada);
    }

    if (reparadas.length > 0) {
      await appDb.sched.bulkPut(reparadas);

      console.info(
        '[backup] descifrado lo que quedó cifrado en los programas:',
        reparadas.map((semana) => semana.weekOf).join(', ')
      );
    }
  } catch (error) {
    console.error(
      '[backup] no se pudo descifrar lo que quedó cifrado en los programas:',
      error
    );
  }
};

const dbRestoreSchedules = async (
  backupData: BackupDataType,
  accessCode: string,
  forceReplace = false
) => {
  try {
    if (!backupData.sched) return;

    const remoteData = (backupData.sched as SchedWeekType[]).map((data) => {
      decryptObject({
        data,
        table: 'sched',
        accessCode,
      });

      // Lo que llega con una capa de más (lo subió un móvil que lo tenía
      // guardado cifrado) se descifra ANTES de fusionar. Si no, la fusión ve
      // un texto, lo copia sin mirar fechas encima de la lista de aquí y se
      // lleva por delante una edición más nueva — la reparación de después
      // ya solo puede devolver la versión vieja. Ver `cifradoSuelto.ts`.
      return repararCifradoSueltoFinDeSemana(data, accessCode) ?? data;
    });

    const localData = await appDb.sched.toArray();

    const validRemoteData = remoteData.filter((record) =>
      isMondayDate(record.weekOf)
    );

    const dataToUpdate: SchedWeekType[] = [];

    for (const remoteItem of validRemoteData) {
      const localItem = localData.find(
        (record) => record.weekOf === remoteItem.weekOf
      );

      if (typeof remoteItem.midweek_meeting?.aux_fsg === 'string') {
        delete remoteItem.midweek_meeting.aux_fsg;
      }

      // Reemplazo forzado (admin pulsó "forzar re-descarga de programas"):
      // se toma la versión del servidor TAL CUAL, sin fusionar ni mirar
      // fechas. Es la garantía anti-bucle: descarta cualquier copia local
      // mala de esa semana, gane o no en fecha. Solo afecta a programas.
      if (forceReplace) {
        // El reemplazo forzado sigue mandando: si la copia local difiere en
        // algo, se pisa. Lo único que se evita es reescribir una semana que ya
        // es idéntica a la del servidor (ver isSameRecord), que no cambiaría el
        // dato pero sí redibujaría la pantalla entera.
        if (!isSameRecord(localItem, remoteItem)) {
          dataToUpdate.push(remoteItem);
        }

        continue;
      }

      if (!localItem) {
        dataToUpdate.push(remoteItem);
      }

      if (localItem) {
        const newItem = structuredClone(localItem);
        syncFromRemote(newItem, remoteItem);

        // Semanas legadas/incompletas pueden no tener midweek_meeting del
        // todo — sin esta guarda, una sola semana así reventaba la
        // transacción completa de restauración para todo el que la recibiera.
        const midweek = newItem.midweek_meeting;
        const localMidweek = localItem.midweek_meeting;

        if (midweek && localMidweek) {
          if (Array.isArray(midweek.chairman?.aux_class_1)) {
            midweek.chairman.aux_class_1 = localMidweek.chairman.aux_class_1;
          }

          if (Array.isArray(midweek.tgw_bible_reading?.aux_class_1)) {
            midweek.tgw_bible_reading.aux_class_1 =
              localMidweek.tgw_bible_reading.aux_class_1;
          }

          if (Array.isArray(midweek.tgw_bible_reading?.aux_class_2)) {
            midweek.tgw_bible_reading.aux_class_2 =
              localMidweek.tgw_bible_reading.aux_class_2;
          }

          if (Array.isArray(midweek.ayf_part1?.aux_class_1)) {
            midweek.ayf_part1.aux_class_1 = localMidweek.ayf_part1.aux_class_1;
          }

          if (Array.isArray(midweek.ayf_part1?.aux_class_2)) {
            midweek.ayf_part1.aux_class_2 = localMidweek.ayf_part1.aux_class_2;
          }

          if (Array.isArray(midweek.ayf_part2?.aux_class_1)) {
            midweek.ayf_part2.aux_class_1 = localMidweek.ayf_part2.aux_class_1;
          }

          if (Array.isArray(midweek.ayf_part2?.aux_class_2)) {
            midweek.ayf_part2.aux_class_2 = localMidweek.ayf_part2.aux_class_2;
          }

          if (Array.isArray(midweek.ayf_part3?.aux_class_1)) {
            midweek.ayf_part3.aux_class_1 = localMidweek.ayf_part3.aux_class_1;
          }

          if (Array.isArray(midweek.ayf_part3?.aux_class_2)) {
            midweek.ayf_part3.aux_class_2 = localMidweek.ayf_part3.aux_class_2;
          }

          if (Array.isArray(midweek.ayf_part4?.aux_class_1)) {
            midweek.ayf_part4.aux_class_1 = localMidweek.ayf_part4.aux_class_1;
          }

          if (Array.isArray(midweek.ayf_part4?.aux_class_2)) {
            midweek.ayf_part4.aux_class_2 = localMidweek.ayf_part4.aux_class_2;
          }
        }

        // Se compara DESPUÉS de las correcciones de aux_class de aquí arriba,
        // que también son cambios que hay que guardar. Si la semana queda
        // exactamente igual que en la base, no se escribe: ver isSameRecord.
        // Es el caso más visible del parpadeo — la Reunión de entre semana
        // depende de esta tabla y se redibujaba entera en cada sync.
        if (!isSameRecord(localItem, newItem)) {
          dataToUpdate.push(newItem);
        }
      }
    }

    const invalidLocalData = localData.filter(
      (record) => !isMondayDate(record.weekOf)
    );

    if (invalidLocalData.length > 0) {
      const weeks = invalidLocalData.map((record) => record.weekOf);
      await appDb.sched.bulkDelete(weeks);
    }

    if (dataToUpdate.length > 0) {
      await appDb.sched.bulkPut(dataToUpdate);
    }
  } catch (error) {
    throw new Error(`schedules: ${error.message}`);
  }
};

const dbRestoreDelegatedReports = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.delegated_field_service_reports) return;

    const remoteData = (
      backupData.delegated_field_service_reports as DelegatedFieldServiceReportType[]
    ).map((data) => {
      decryptObject({
        data,
        table: 'delegated_field_service_reports',
        accessCode,
      });

      return data;
    });

    const localData = await appDb.delegated_field_service_reports.toArray();

    const dataToUpdate: DelegatedFieldServiceReportType[] = [];

    for (const remoteItem of remoteData) {
      const localItem = localData.find(
        (record) =>
          record.report_data.report_date ===
            remoteItem.report_data.report_date &&
          record.report_data.person_uid === remoteItem.report_data.person_uid
      );

      if (!localItem) {
        dataToUpdate.push(remoteItem);
      }

      if (localItem) {
        const newItem = structuredClone(localItem);
        syncFromRemote(newItem, remoteItem);

        // Solo se guarda lo que ha cambiado de verdad: ver isSameRecord.
        if (!isSameRecord(localItem, newItem)) {
          dataToUpdate.push(newItem);
        }
      }
    }

    if (dataToUpdate.length > 0) {
      await appDb.delegated_field_service_reports.bulkPut(dataToUpdate);
    }
  } catch (error) {
    throw new Error(`delegated_field_service_reports: ${error.message}`);
  }
};

const dbRestoreCircuitVisits = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.circuit_overseer_visits) return;

    const remoteData = (
      backupData.circuit_overseer_visits as CircuitVisitType[]
    ).map((data) => {
      decryptObject({ data, table: 'circuit_overseer_visits', accessCode });
      return data;
    });

    // NO usar syncFromRemote aquí: la visita es una entidad PLANA (updatedAt
    // hermano de los datos) y syncFromRemote solo protege payloads anidados
    // con updatedAt propio — la copia del servidor pisaba SIEMPRE la edición
    // local recién guardada, y como este restore corre ANTES de construir la
    // subida, la revertía y re-subía la vieja (bug real, 2026-07-21).
    // mergeCircuitVisits aplica last-write-wins por registro entero.
    const localData = await appDb.circuit_overseer_visits.toArray();
    const dataToUpdate = mergeCircuitVisits(localData, remoteData);

    if (dataToUpdate.length > 0) {
      await appDb.circuit_overseer_visits.bulkPut(dataToUpdate);
    }
  } catch (error) {
    throw new Error(`circuit_overseer_visits: ${error.message}`);
  }
};

/**
 * El tablón del cuerpo de ancianos, al bajar.
 *
 * Fusión por REGISTRO con lo más nuevo ganando entero, igual que las visitas
 * del superintendente: cada asunto lleva su `updatedAt` hermano de sus datos, y
 * `syncFromRemote` solo sabe proteger cargas anidadas con fecha propia — aquí
 * pisaría la edición local recién hecha.
 *
 * Sin llave maestra no se toca NADA. Pasa en una cuenta de publicador: el
 * servidor no le manda esta tabla, pero si por lo que fuera le llegara, sin la
 * llave el contenido se queda cifrado y guardarlo sería meter basura en su base
 * de datos y, peor, re-subirla.
 */
const dbRestoreAsuntosAncianos = async (
  backupData: BackupDataType,
  accessCode: string,
  masterKey?: string
) => {
  try {
    if (!backupData.asuntos_ancianos) return;

    if (!masterKey) return;

    const remotos = (
      backupData.asuntos_ancianos as AsuntoAncianosType[]
    ).map((data) => {
      decryptObject({
        data,
        table: 'asuntos_ancianos',
        accessCode,
        masterKey,
      });

      return data;
    });

    const locales = await appDb.asuntos_ancianos.toArray();

    const aGuardar = remotos.filter((remoto) => {
      const local = locales.find((record) => record.id === remoto.id);

      if (!local) return true;

      // Lo más nuevo gana entero. Y si no cambia nada, no se escribe: un `put`
      // idéntico despierta a `useLiveQuery` y redibuja el tablón entero.
      if ((local.updatedAt ?? '') >= (remoto.updatedAt ?? '')) return false;

      return !isSameRecord(local, remoto);
    });

    if (aGuardar.length > 0) {
      await appDb.asuntos_ancianos.bulkPut(aGuardar);
    }
  } catch (error) {
    throw new Error(`asuntos_ancianos: ${error.message}`);
  }
};

const dbInsertMetadata = async (metadata: Record<string, string>) => {
  const oldMetadata = await appDb.metadata.get(1);

  // buildMetadataRecord conserva los campos sueltos del registro (las marcas
  // de reemplazo forzado ya aplicado) además de las versiones por categoría:
  // `put` reemplaza el registro entero, y este insert es lo ÚLTIMO que corre
  // en la transacción de restauración. Ver su comentario en merge.ts.
  const toSave = buildMetadataRecord(oldMetadata, metadata);

  if (oldMetadata && isSameRecord(oldMetadata, toSave)) return;

  await appDb.metadata.put(toSave);
};

const dbDeduplicateSpeakers = async () => {
  const speakers = await appDb.visiting_speakers.toArray();
  const allCongregations = await appDb.speakers_congregations.toArray();
  // Un discursante con un cong_id que no apunta a ninguna congregación real
  // (huérfano — la causa típica: una sync externa que generó un cong_id
  // nuevo en vez de reusar el existente) no debe tratarse como un grupo
  // aparte solo porque su cong_id es distinto. Por eso ya no se agrupa por
  // nombre+cong_id, sino por nombre, y luego se decide cómo fusionar según
  // cuántos cong_id válidos distintos aparecen en el grupo (ver abajo).
  const validCongIds = new Set(
    allCongregations
      .filter(
        (cong) =>
          cong._deleted &&
          typeof cong._deleted === 'object' &&
          cong._deleted.value === false
      )
      .map((cong) => cong.id)
  );

  // Un mismo orador puede quedar duplicado con nombres que NO calzan
  // carácter por carácter — el Sheet trae el nombre legal completo
  // ("Carlos Saca Miranda") mientras la app guarda uno abreviado para
  // mostrar ("Carlos Saca M."). Agrupar por la cadena completa normalizada
  // no detectaba estos pares como duplicados; ahora se agrupa por la
  // primera palabra del nombre y la primera palabra del apellido (el
  // paterno) — mismo criterio que matchSpeakerToPerson.
  const groupKey = (firstNameVal: string, lastNameVal: string) => {
    const firstTokens = tokenize(firstNameVal);
    const lastTokens = tokenize(lastNameVal);
    if (firstTokens.length === 0 || lastTokens.length === 0) return null;
    return `${firstTokens[0]}|${lastTokens[0]}`;
  };

  // Necesario para dos cosas más abajo: (1) nunca fusionar a ciegas dos
  // registros que ya están enlazados a dos Personas reales distintas, y
  // (2) preferir como sobreviviente al que sí tiene un enlace real.
  const persons = await appDb.persons.toArray();
  const activePersonUids = new Set(
    persons
      .filter((person) => {
        if (person._deleted.value) return false;
        return !(person.person_data.archived?.value ?? false);
      })
      .map((person) => person.person_uid)
  );

  const groups = new Map<string, VisitingSpeakerType[]>();

  for (const speaker of speakers) {
    if (
      !speaker._deleted ||
      typeof speaker._deleted !== 'object' ||
      speaker._deleted.value === undefined
    ) {
      continue;
    }
    if (speaker._deleted.value) continue;

    if (!speaker.speaker_data || typeof speaker.speaker_data !== 'object') {
      continue;
    }

    const firstNameVal = speaker.speaker_data.person_firstname?.value || '';
    const lastNameVal = speaker.speaker_data.person_lastname?.value || '';

    const key = groupKey(firstNameVal, lastNameVal);
    if (!key) continue;

    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key)!.push(speaker);
  }

  const speakersToUpdate: VisitingSpeakerType[] = [];
  const dedupedUids: { oldUid: string; newUid: string }[] = [];

  for (const group of groups.values()) {
    if (group.length <= 1) continue;

    const distinctValidCongIds = new Set(
      group
        .map((speaker) => speaker.speaker_data.cong_id)
        .filter((congId) => validCongIds.has(congId))
    );

    // 2+ cong_id válidos y distintos: probablemente son personas reales
    // distintas que comparten nombre en congregaciones distintas, no
    // duplicados — no se fusionan a ciegas para no mezclar a dos hermanos.
    if (distinctValidCongIds.size > 1) continue;

    // 2+ personas reales y activas distintas ya enlazadas dentro del mismo
    // grupo: agrupar solo por la primera palabra de nombre y apellido es
    // más permisivo que una coincidencia exacta, así que puede juntar a dos
    // hermanos de verdad distintos (p. ej. "Carlos Saca M." y "Carlos Saca
    // Jr.", cada uno ya enlazado a su propia Persona) — nunca se fusionan a
    // ciegas en ese caso.
    const distinctLinkedPersonUids = new Set(
      group
        .map((speaker) => speaker.person_uid)
        .filter((uid) => activePersonUids.has(uid))
    );
    if (distinctLinkedPersonUids.size > 1) continue;

    group.sort((a, b) => {
      // El que ya está enlazado a una Persona real va primero — preservar
      // ese enlace es más importante que la fecha, porque si se pierde no
      // se recupera solo (bug real confirmado: la reconciliación no vuelve
      // a tocar un registro huérfano recién fusionado con el enlace bueno).
      const aLinked = activePersonUids.has(a.person_uid) ? 1 : 0;
      const bLinked = activePersonUids.has(b.person_uid) ? 1 : 0;
      if (aLinked !== bLinked) return bLinked - aLinked;

      // El que tiene un cong_id que sí resuelve a una congregación real va
      // primero — preferirlo como sobreviviente es lo que corrige el caso
      // reportado (una copia sin congregación visible, las demás con ella).
      const aValid = validCongIds.has(a.speaker_data.cong_id) ? 1 : 0;
      const bValid = validCongIds.has(b.speaker_data.cong_id) ? 1 : 0;
      if (aValid !== bValid) return bValid - aValid;

      const dateA = getObjectLatestUpdate(a);
      const dateB = getObjectLatestUpdate(b);
      return dateB.localeCompare(dateA);
    });

    // El sobreviviente es el enlazado a la Persona real (si lo hay), pero
    // sus bosquejos (talks) no necesariamente son el conjunto completo — la
    // sync con el catálogo externo de oradores a veces crea un duplicado en
    // vez de añadir un bosquejo nuevo al existente, y cada copia termina
    // con bosquejos distintos. Antes esto se descartaba sin más al borrar
    // el duplicado; ahora se fusionan los bosquejos de todas las copias en
    // el sobreviviente antes de borrar el resto.
    const survivor = group[0];
    const mergedTalks = new Map(
      survivor.speaker_data.talks.map((talk) => [talk.talk_number, talk])
    );

    for (let i = 1; i < group.length; i++) {
      for (const talk of group[i].speaker_data.talks) {
        const existing = mergedTalks.get(talk.talk_number);

        if (!existing) {
          mergedTalks.set(talk.talk_number, talk);
          continue;
        }

        // El Sheet del circuito nunca aporta canciones — tomar "el más
        // reciente" a ciegas podría borrar talk_songs ya puestas a mano si
        // el duplicado más reciente viene sin ellas.
        const winner = talk.updatedAt > existing.updatedAt ? talk : existing;
        const talk_songs =
          existing.talk_songs.length > 0
            ? existing.talk_songs
            : talk.talk_songs;

        mergedTalks.set(talk.talk_number, { ...winner, talk_songs });
      }
    }

    survivor.speaker_data.talks = Array.from(mergedTalks.values());

    // El nombre denormalizado del sobreviviente se actualiza al del
    // duplicado cuyo nombre se tocó más recientemente (normalmente el que
    // acaba de traer el sync del Sheet) — si el sobreviviente se queda con
    // la forma abreviada de la app mientras el Sheet sigue mandando la
    // forma completa, el próximo sync no lo reconoce y vuelve a duplicarlo
    // (bug real confirmado 2026-07-06: el mismo ciclo se repetía cada día).
    const nameDonor = group.reduce((freshest, speaker) => {
      const speakerNameUpdatedAt =
        speaker.speaker_data.person_lastname?.updatedAt ?? '';
      const freshestNameUpdatedAt =
        freshest.speaker_data.person_lastname?.updatedAt ?? '';
      return speakerNameUpdatedAt > freshestNameUpdatedAt ? speaker : freshest;
    }, group[0]);

    if (nameDonor !== survivor) {
      survivor.speaker_data.person_firstname =
        nameDonor.speaker_data.person_firstname;
      survivor.speaker_data.person_lastname =
        nameDonor.speaker_data.person_lastname;
    }

    speakersToUpdate.push(survivor);

    for (let i = 1; i < group.length; i++) {
      const speaker = group[i];
      // Los programas que ya tenían asignado a este duplicado en Discursos
      // salientes deben reapuntar al sobreviviente — si no, la asignación
      // queda huérfana en cuanto el duplicado se marca borrado.
      dedupedUids.push({
        oldUid: speaker.person_uid,
        newUid: survivor.person_uid,
      });

      speaker._deleted = { value: true, updatedAt: new Date().toISOString() };
      speakersToUpdate.push(speaker);
    }
  }

  if (speakersToUpdate.length > 0) {
    await appDb.visiting_speakers.bulkPut(speakersToUpdate);

    const metadata = await appDb.metadata.get(1);
    if (metadata) {
      metadata.metadata.visiting_speakers = {
        ...metadata.metadata.visiting_speakers,
        send_local: true,
      };
      await appDb.metadata.put(metadata);
    }
  }

  return dedupedUids;
};

const dbDeduplicateCongregations = async () => {
  const congregations = await appDb.speakers_congregations.toArray();
  const normalize = (str: string) =>
    str
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

  const groups = new Map<string, SpeakersCongregationsType[]>();

  for (const cong of congregations) {
    if (
      !cong._deleted ||
      typeof cong._deleted !== 'object' ||
      cong._deleted.value === undefined
    ) {
      continue;
    }
    if (cong._deleted.value) continue;

    if (!cong.cong_data || typeof cong.cong_data !== 'object') {
      continue;
    }

    const nameVal = cong.cong_data.cong_name?.value || '';
    const numberVal = cong.cong_data.cong_number?.value || '';

    const name = normalize(nameVal);
    const number = normalize(numberVal);
    const key = `${name}|${number}`;

    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key)!.push(cong);
  }

  const congsToUpdate: SpeakersCongregationsType[] = [];
  // Cong duplicada (id) -> id de la que sobrevive, para reapuntar a los
  // discursantes que referenciaban la duplicada antes de borrarla.
  const congIdRemap = new Map<string, string>();

  for (const group of groups.values()) {
    if (group.length > 1) {
      group.sort((a, b) => {
        const dateA = getObjectLatestUpdate(a);
        const dateB = getObjectLatestUpdate(b);
        return dateB.localeCompare(dateA);
      });

      const survivorId = group[0].id;

      for (let i = 1; i < group.length; i++) {
        const cong = group[i];
        cong._deleted = { value: true, updatedAt: new Date().toISOString() };
        congsToUpdate.push(cong);
        congIdRemap.set(cong.id, survivorId);
      }
    }
  }

  if (congsToUpdate.length > 0) {
    await appDb.speakers_congregations.bulkPut(congsToUpdate);

    const metadata = await appDb.metadata.get(1);
    if (metadata) {
      metadata.metadata.speakers_congregations = {
        ...metadata.metadata.speakers_congregations,
        send_local: true,
      };
      await appDb.metadata.put(metadata);
    }
  }

  // Sin esto, un discursante que apuntaba a la congregación duplicada
  // (ahora borrada) queda con un cong_id huérfano para siempre: nunca
  // calza con su gemelo real en dbDeduplicateSpeakers, porque la clave de
  // agrupación incluye cong_id y ahora difieren.
  if (congIdRemap.size > 0) {
    const speakers = await appDb.visiting_speakers.toArray();
    const speakersToRemap = speakers.filter((speaker) =>
      congIdRemap.has(speaker.speaker_data?.cong_id)
    );

    if (speakersToRemap.length > 0) {
      for (const speaker of speakersToRemap) {
        speaker.speaker_data.cong_id = congIdRemap.get(
          speaker.speaker_data.cong_id
        );
      }
      await appDb.visiting_speakers.bulkPut(speakersToRemap);
    }
  }
};

const dbRestoreResponsabilidades = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.responsabilidades) return;

    const remoteRecord = structuredClone(
      backupData.responsabilidades
    ) as ResponsabilidadesType;

    decryptObject({
      data: remoteRecord,
      table: 'responsabilidades',
      accessCode,
    });

    const localRecord = await appDb.responsabilidades.get('main');
    const remoteUpdated = remoteRecord.updatedAt || '';
    const localUpdated = localRecord?.updatedAt || '';

    if (!localRecord || remoteUpdated > localUpdated) {
      await appDb.responsabilidades.put({ ...remoteRecord, id: 'main' });
    }
  } catch (error) {
    throw new Error(`responsabilidades: ${error.message}`);
  }
};

const dbRestoreLimpiezaConfig = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.limpieza_config) return;

    const remoteRecord = structuredClone(backupData.limpieza_config) as Record<
      string,
      unknown
    >;

    decryptObject({
      data: remoteRecord,
      table: 'limpieza_config',
      accessCode,
    });

    const localRecord = await appDb.limpieza_config.get('1');
    const remoteUpdated = remoteRecord.updatedAt || '';
    const localUpdated = localRecord?.updatedAt || '';

    if (!localRecord || remoteUpdated > localUpdated) {
      await appDb.limpieza_config.put({
        ...remoteRecord,
        id: '1',
      } as unknown as LimpiezaConfig);
    }
  } catch (error) {
    throw new Error(`limpieza_config: ${error.message}`);
  }
};

const dbRestoreEvacuacionConfig = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.evacuacion_config) return;

    const remoteRecord = structuredClone(
      backupData.evacuacion_config
    ) as Record<string, unknown>;

    decryptObject({
      data: remoteRecord,
      table: 'evacuacion_config',
      accessCode,
    });

    const localRecord = await appDb.evacuacion_config.get('1');
    const remoteUpdated = remoteRecord.updatedAt || '';
    const localUpdated = localRecord?.updatedAt || '';

    if (!localRecord || remoteUpdated > localUpdated) {
      await appDb.evacuacion_config.put({
        ...remoteRecord,
        id: '1',
      } as unknown as PlanEvacuacion);
    }
  } catch (error) {
    throw new Error(`evacuacion_config: ${error.message}`);
  }
};

const dbRestorePublicTalksOverride = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.public_talks_override) return;

    const remoteRecord = structuredClone(
      backupData.public_talks_override
    ) as Record<string, unknown>;

    decryptObject({
      data: remoteRecord,
      table: 'public_talks_override',
      accessCode,
    });

    const localRecord = await appDb.public_talks_override.get('1');
    const remoteUpdated = (remoteRecord.updatedAt as string) || '';
    const localUpdated = localRecord?.updatedAt || '';

    if (!localRecord || remoteUpdated > localUpdated) {
      const newOverride = {
        ...remoteRecord,
        id: '1',
      } as unknown as PublicTalkOverrideType;

      await appDb.public_talks_override.put(newOverride);

      // No se usa dbPublicTalkUpdate() aquí — ese reconstruye desde
      // getI18n(), que no existe en este Web Worker. Se aplica el override
      // directamente sobre lo que ya hay en `public_talks`, sin tocar i18n.
      const talks = await appDb.public_talks.toArray();
      applyPublicTalksOverride(talks, newOverride);
      await appDb.public_talks.bulkPut(talks);
    }
  } catch (error) {
    throw new Error(`public_talks_override: ${error.message}`);
  }
};

/**
 * El cancionero importado a mano, que baja a todos los dispositivos.
 *
 * Mismo trato que los bosquejos de discursos públicos, y por el mismo motivo:
 * `songs` es una tabla DERIVADA que se rehace entera desde las traducciones al
 * terminar cada sincronización. Lo importado vive aparte y se vuelve a aplicar
 * por encima en cada reconstrucción.
 */
const dbRestoreSongsOverride = async (
  backupData: BackupDataType,
  accessCode: string
) => {
  try {
    if (!backupData.songs_override) return;

    const remoteRecord = structuredClone(backupData.songs_override) as Record<
      string,
      unknown
    >;

    decryptObject({
      data: remoteRecord,
      table: 'songs_override',
      accessCode,
    });

    const localRecord = await appDb.songs_override.get('1');
    const remoteUpdated = (remoteRecord.updatedAt as string) || '';
    const localUpdated = localRecord?.updatedAt || '';

    if (!localRecord || remoteUpdated > localUpdated) {
      const newOverride = {
        ...remoteRecord,
        id: '1',
      } as unknown as SongOverrideType;

      await appDb.songs_override.put(newOverride);

      // No se llama a dbSongUpdate() aquí: ese reconstruye desde getI18n(),
      // que no existe dentro de este Web Worker. Se aplica lo importado
      // directamente sobre lo que ya hay en `songs`, sin tocar i18n.
      const songs = await appDb.songs.toArray();
      applySongsOverride(songs, newOverride);
      await appDb.songs.bulkPut(songs);
    }
  } catch (error) {
    throw new Error(`songs_override: ${error.message}`);
  }
};

// Un registro legado/malformado en CUALQUIER categoría (ya nos pasó con
// sources, sched y exhibitors) reventaba toda la transacción — incluyendo
// dbInsertMetadata al final. Como ese insert nunca llegaba a correr, la
// versión local de TODAS las categorías se quedaba congelada para siempre,
// así que cada sync posterior volvía a mandar metadata vieja y el servidor
// la rechazaba con error_api_sync-conflict en un bucle sin salida — aunque
// el conflicto reportado fuera por una categoría sin relación con la que
// realmente tenía el dato malo.
//
// Cada una de estas categorías es independiente (tabla propia, sin
// dependencias cruzadas), así que un fallo aislado se registra y se omite
// en vez de tirar abajo el resto — el resto de categorías y el avance de
// versión siguen su curso con normalidad.
const restoreCategorySafely = async (
  name: string,
  fn: () => Promise<void>,
  failedCategories: Set<string>
) => {
  try {
    await fn();
  } catch (error) {
    console.error(
      `[backup] restore "${name}" falló, se omite esta categoría:`,
      error
    );
    failedCategories.add(name);
  }
};

/**
 * Categorías que fallaron en la última bajada, o vacío si entró todo limpio.
 *
 * La restauración confirma la transacción A PROPÓSITO aunque una categoría
 * falle: bloquear el ciclo entero por una tabla dejaría a la congregación
 * chocando con 409. Pero entonces `dbExportDataBackup` devuelve con toda
 * normalidad y quien lo llama no tiene forma de saber que falta algo — y hay
 * una decisión que depende justo de eso: anunciar la primera bajada como hecha.
 * Hacerlo sin programas cambiaría «no sé todavía» por un 0 grande y falso.
 */
let categoriasFallidasUltimaBajada: string[] = [];

export const lastRestoreFailedCategories = () => categoriasFallidasUltimaBajada;

/**
 * Tablas que esta cuenta NO puede subir por su rol, sea cual sea su estado.
 *
 * Se calcula al construir el envío, con los mismos booleanos que usan las
 * puertas de rol, y sirve para poder limpiar su marca de pendiente: una tabla
 * que este dispositivo no va a enviar jamás no puede quedarse esperando a
 * enviarse. Ver `puedeSubirTabla` en `dbExportDataBackup`.
 */
let tablasBloqueadasPorRol: string[] = [];

export const lastRoleBlockedTables = () => tablasBloqueadasPorRol;

const dbRestoreFromBackup = async (
  backupData: BackupDataType,
  accessCode: string,
  masterKey?: string
): Promise<string[]> => {
  try {
    return await appDb.transaction('rw', appDb.tables, async () => {
      await dbRestoreSettings(backupData, accessCode, masterKey);

      await dbRestorePersons(backupData, accessCode, masterKey);

      // "Restaurar snapshot de servidor": igual que con programas, si el
      // servidor trae una marca de reset más nueva que la ya aplicada por este
      // dispositivo, se reemplaza la copia local por la del servidor SIN
      // fusionar — así la restauración aguanta contra las lápidas locales más
      // nuevas (antes las lápidas ganaban el merge y re-borraban lo restaurado:
      // "no sirvió el respaldo del servidor", 2026-07-13).
      const resetMetadata = await appDb.metadata.get(1);

      const vsResetAt = backupData.visiting_speakers_reset_at ?? '';
      const forceReplaceSpeakers =
        vsResetAt !== '' &&
        vsResetAt > (resetMetadata?.visiting_speakers_reset_applied ?? '');

      const scResetAt = backupData.speakers_congregations_reset_at ?? '';
      const forceReplaceSpeakersCongs =
        scResetAt !== '' &&
        scResetAt > (resetMetadata?.speakers_congregations_reset_applied ?? '');

      await dbRestoreSpeakersCongregations(
        backupData,
        accessCode,
        masterKey,
        forceReplaceSpeakersCongs
      );

      const reconciledFromRestore = await dbRestoreVisitingSpeakers(
        backupData,
        accessCode,
        masterKey,
        forceReplaceSpeakers
      );

      // Se registra la marca aplicada dentro de la misma transacción: si algo
      // más abajo lanza, todo revierte junto y se reintentará el próximo ciclo.
      if (
        resetMetadata &&
        (forceReplaceSpeakers || forceReplaceSpeakersCongs)
      ) {
        if (forceReplaceSpeakers) {
          resetMetadata.visiting_speakers_reset_applied = vsResetAt;
        }
        if (forceReplaceSpeakersCongs) {
          resetMetadata.speakers_congregations_reset_applied = scResetAt;
        }
        await appDb.metadata.put(resetMetadata);
      }

      // Las congregaciones se desduplican (y los discursantes huérfanos se
      // reapuntan) ANTES de desduplicar discursantes — si no, un discursante
      // que apuntaba a una congregación duplicada nunca calza con su gemelo
      // real, porque sus cong_id siguen siendo distintos.
      await dbDeduplicateCongregations();

      const reconciledFromDedup = await dbDeduplicateSpeakers();
      const allReconciledUids = [
        ...(reconciledFromRestore ?? []),
        ...(reconciledFromDedup ?? []),
      ];

      const failedCategories = new Set<string>();
      const safe = (name: string, fn: () => Promise<void>) =>
        restoreCategorySafely(name, fn, failedCategories);

      await safe('field_service_groups', () =>
        dbRestoreFieldGroups(backupData, accessCode)
      );

      await safe('cong_field_service_reports', () =>
        dbRestoreCongReports(backupData, accessCode)
      );

      // Borrados definitivos de la papelera. Va DESPUÉS de bajar los ajustes
      // —de donde sale la lista—, las personas y los informes, porque lo que
      // acaba de bajar puede traer de vuelta a quien otro dispositivo ya borró
      // para siempre: el dispositivo de un editor que llevaba semanas cerrado
      // sube su tabla entera y lo resucita en el servidor.
      //
      // No deduce el borrado de una ausencia —así es como se pierden datos—:
      // retira exactamente los identificadores apuntados, y no escribe nada si
      // no hay ninguno. Ver `applyPersonsPurge`.
      await safe('persons_purge', async () => {
        await applyPersonsPurge();
      });

      await safe('branch_field_service_reports', () =>
        dbRestoreBranchReports(backupData, accessCode)
      );

      await safe('branch_cong_analysis', () =>
        dbRestoreBranchCongAnalysis(backupData, accessCode)
      );

      await safe('meeting_attendance', () =>
        dbRestoreMeetingAttendance(backupData, accessCode)
      );

      await safe('sources', () => dbRestoreSources(backupData, accessCode));

      // "Forzar re-descarga de programas": si el servidor trae una marca de
      // reset más nueva que la que este dispositivo ya aplicó, se reemplaza la
      // copia local de programas por la del servidor SIN fusionar (garantía
      // anti-bucle — descarta cualquier copia local mala). Solo programas.
      const serverResetAt = backupData.schedules_reset_at ?? '';
      const metadataRecord = await appDb.metadata.get(1);
      const appliedResetAt = metadataRecord?.schedules_reset_applied ?? '';
      const forceReplaceSchedules =
        serverResetAt !== '' && serverResetAt > appliedResetAt;

      await safe('schedules', () =>
        dbRestoreSchedules(backupData, accessCode, forceReplaceSchedules)
      );

      // Se registra la marca aplicada solo si la restauración de programas no
      // falló (no está en failedCategories) — si falló, se reintentará en el
      // siguiente ciclo en vez de darla por aplicada.
      if (
        forceReplaceSchedules &&
        metadataRecord &&
        !failedCategories.has('schedules')
      ) {
        metadataRecord.schedules_reset_applied = serverResetAt;
        await appDb.metadata.put(metadataRecord);
      }

      // Se reapuntan las asignaciones de Discursos salientes DESPUÉS de
      // fusionar los programas remotos de este ciclo — si se hiciera antes,
      // un merge remoto posterior (de otro dispositivo, con el uid viejo
      // todavía sin reconciliar) podría deshacer el reapunte.
      if (allReconciledUids.length > 0) {
        const schedules = await appDb.sched.toArray();
        const changedSchedules = remapOutgoingTalkAssignments(
          schedules,
          allReconciledUids
        );

        if (changedSchedules.length > 0) {
          await appDb.sched.bulkPut(changedSchedules);
        }
      }

      await safe('departments_schedule', () =>
        dbRestoreDepartmentsSchedule(backupData, accessCode)
      );

      await safe('service_outings', () =>
        dbRestoreServiceOutings(backupData, accessCode)
      );
      await safe('exhibitors', () =>
        dbRestoreExhibitors(backupData, accessCode)
      );
      await safe('responsabilidades', () =>
        dbRestoreResponsabilidades(backupData, accessCode)
      );
      await safe('limpieza_config', () =>
        dbRestoreLimpiezaConfig(backupData, accessCode)
      );
      await safe('evacuacion_config', () =>
        dbRestoreEvacuacionConfig(backupData, accessCode)
      );
      await safe('public_talks_override', () =>
        dbRestorePublicTalksOverride(backupData, accessCode)
      );
      await safe('songs_override', () =>
        dbRestoreSongsOverride(backupData, accessCode)
      );

      await safe('circuit_overseer_visits', () =>
        dbRestoreCircuitVisits(backupData, accessCode)
      );

      await safe('asuntos_ancianos', () =>
        dbRestoreAsuntosAncianos(backupData, accessCode, masterKey)
      );

      await safe('user_bible_studies', () =>
        dbRestoreUserStudies(backupData, accessCode)
      );

      await safe('upcoming_events', () =>
        dbRestoreUpcomingEvents(backupData, accessCode)
      );

      await safe('user_field_service_reports', () =>
        dbRestoreUserReports(backupData, accessCode)
      );

      await safe('delegated_field_service_reports', () =>
        dbRestoreDelegatedReports(backupData, accessCode)
      );

      await safe('outgoing_talks', async () => {
        if (backupData.outgoing_talks) {
          await dbInsertOutgoingTalks(backupData.outgoing_talks);
        }
      });

      await safe('public_schedules', async () => {
        if (backupData.public_schedules) {
          await appDb.sched.clear();
          const data = backupData.public_schedules as SchedWeekType[];
          await appDb.sched.bulkPut(data);
        }
      });

      await safe('public_sources', async () => {
        if (backupData.public_sources) {
          await appDb.sources.clear();
          const data = backupData.public_sources as SourceWeekType[];
          await appDb.sources.bulkPut(data);
        }
      });

      // Lo último que toca los programas, para que cubra todo lo que entró en
      // este ciclo (también la copia publicada de `public_schedules`, que
      // vacía la tabla y la vuelve a llenar). Fuera de `safe` a propósito: no
      // es una categoría del servidor y nunca lanza. Ver su comentario.
      await dbRepararCifradoSueltoSched(accessCode);

      // Si alguna categoría falló, no avanzamos SU versión local — así el
      // próximo sync la vuelve a pedir y a intentar, en vez de marcarla como
      // sincronizada cuando en realidad se quedó con datos viejos. El resto
      // de categorías (y con ellas, el desbloqueo de cualquier conflicto 409
      // que dependiera de que esta sync avance) sí se confirman con normalidad.
      const metadataToInsert = { ...backupData.metadata };
      for (const category of failedCategories) {
        delete metadataToInsert[category];
      }

      await dbInsertMetadata(metadataToInsert);

      return [...failedCategories];
    });
  } catch (error) {
    throw new Error(`Restore failed: ${error.message}`);
  }
};

/**
 * Red de seguridad contra bucles de sincronización.
 *
 * Una tabla solo debería viajar si tiene algo pendiente de subir. Si alguna se
 * cuela sin estarlo, la subida NUNCA queda vacía: cada ciclo hace POST, el
 * servidor emite su señal, la señal dispara otro ciclo, y el sync se repite
 * cada pocos segundos en todos los dispositivos de la congregación. Pasó de
 * verdad con las visitas del superintendente de circuito, cuya condición usaba
 * `||` en vez de `&&`, y nadie lo vio venir porque no falla nada: solo no para.
 *
 * No toca la subida — solo deja el aviso en la consola, que es justo lo que
 * faltó la última vez.
 */
const warnAboutUnrequestedTables = (
  payload: BackupDataType,
  metadata: MetadataRecordType
) => {
  const unrequested = Object.keys(payload).filter((key) => {
    if (PAYLOAD_KEYS_WITHOUT_FLAG.has(key)) return false;

    const metadataKey = PAYLOAD_TO_METADATA_KEY[key] ?? key;

    return metadata.metadata[metadataKey]?.send_local === false;
  });

  if (unrequested.length === 0) return;

  console.warn(
    '[backup] estas tablas se están subiendo sin tener cambios pendientes:',
    unrequested.join(', '),
    '— revisa su condición en dbExportDataBackup: es un bucle de sync en potencia'
  );
};

/**
 * Rellena una vez la copia en claro de la fecha en los informes de antes.
 *
 * POR QUÉ HACE FALTA. El servidor fusiona los informes comparando `rev`, una
 * copia EN CLARO de `updatedAt` — la de verdad viaja cifrada y allí no se puede
 * comparar. Pero `rev` solo se escribe al GUARDAR un informe, así que los que
 * ya existían no lo tienen, y el servidor no puede decidir entre dos versiones
 * de ellos: acepta lo que llegue, que es justo el fallo que se venía a
 * arreglar. Y no converge solo: un informe que nadie vuelva a tocar se quedaría
 * sin `rev` para siempre.
 *
 * Así que se sellan todos de una vez, con su propia fecha (no con la de hoy:
 * inventarles una fecha nueva los haría ganar a todos y pisaría ediciones
 * buenas de otros dispositivos). Y se marca la tabla para que suba, porque el
 * servidor necesita esas fechas en SU copia para poder comparar.
 *
 * Corre antes de construir el envío, así que lo sellado viaja en esa misma
 * subida. Una sola vez por dispositivo.
 *
 * Exportada para poder comprobarla contra la base de datos de verdad, no
 * contra una copia del razonamiento.
 */
/**
 * Copia la congregación del orador dentro de las asignaciones que ya existían.
 *
 * Sin esto, el arreglo solo valdría para lo que se asigne a partir de hoy y las
 * semanas ya publicadas seguirían saliéndole al publicador con el orador «de
 * ninguna parte». Con esto, la primera sincronización de quien tenga la llave
 * maestra las sella y a partir de ahí lo ven todos.
 *
 * TRES CANDADOS, porque un relleno mal hecho reenvía programas enteros en cada
 * ciclo y despierta a la congregación entera para nada:
 *
 * 1. Se hace UNA vez por dispositivo (marca en metadata), como el de los
 *    informes.
 * 2. Solo lo hace quien PUEDE resolver la congregación, es decir quien tiene la
 *    llave maestra descifrando el catálogo. Un dispositivo sin ella no ve nada
 *    que copiar, y si lo intentara escribiría basura dentro del programa — que
 *    es exactamente el fallo que se le mandó sin querer a los publicadores.
 * 3. Solo se pide subir si de verdad se ha sellado algo.
 *
 * Y solo RELLENA lo que falta: nunca pisa lo que ya está escrito.
 *
 * CORRE EN CADA CICLO, A PROPÓSITO, Y NO UNA SOLA VEZ. Al principio llevaba una
 * marca de «ya hecho» en la metadata, como el sellado de los informes, y fue un
 * error: si la pasada única no llegaba a hacer nada —porque el catálogo todavía
 * no había bajado, porque el ciclo falló a mitad, o simplemente porque el código
 * mejoró después—, la marca quedaba puesta y NO SE VOLVÍA A INTENTAR JAMÁS. No
 * había forma de recuperarse salvo tocando la base a mano, y el resultado era
 * una congregación entera sin ver de dónde viene el orador sin que nada fallara
 * a la vista.
 *
 * Repetirlo no cuesta nada porque solo escribe cuando encuentra un hueco: en
 * cuanto está todo sellado, esta función lee, no encuentra nada, y sale sin
 * tocar ni la base ni la metadata. Y se cura sola — si mañana entra una
 * asignación sin nombre por cualquier otro camino, el ciclo siguiente la sella.
 */
export const dbBackfillSpeakerCongregation = async () => {
  const metadata = await appDb.metadata.get(1);

  if (!metadata) return;

  const speakers = await appDb.visiting_speakers.toArray();
  const congregations = await appDb.speakers_congregations.toArray();

  // Sin catálogo legible no hay nada que copiar, y tampoco se da por hecho el
  // relleno: este dispositivo no tiene la llave maestra, pero otro sí y lo hará.
  if (speakers.length === 0 || congregations.length === 0) return;

  const congregacionPorOrador = buildSpeakerCongregationMap(
    speakers,
    congregations
  );

  // El nombre con el que hay que escribirlos, compuesto igual que al asignarlos
  // a mano. En los datos reales la mayoría de los oradores del catálogo se
  // guardaron con `name: ''`, y ese campo es el ÚNICO por el que un publicador
  // puede saber quién da el discurso.
  const ajustes = await dbGetSettings();
  const dataView = ajustes?.user_settings?.data_view?.value ?? 'main';

  const fullnameOption =
    ajustes?.cong_settings?.fullname_option?.find(
      (record) => record.type === dataView
    )?.value ?? FullnameOption.FIRST_BEFORE_LAST;

  const nombrePorOrador = buildSpeakerNameMap(speakers, fullnameOption);

  if (congregacionPorOrador.size === 0 && nombrePorOrador.size === 0) return;

  const schedules = await appDb.sched.toArray();
  const toSave: SchedWeekType[] = [];

  for (const week of schedules) {
    const copia = structuredClone(week);

    if (!stampSpeakerInfo(copia, congregacionPorOrador, nombrePorOrador))
      continue;

    // SE SELLA LA FECHA DE LA SEMANA, y solo esa.
    //
    // El servidor fusiona los programas semana a semana comparando justo este
    // campo: sin tocarlo, la semana rellenada perdería la comparación contra la
    // que ya está guardada y el relleno no saldría nunca de este dispositivo —
    // con lo cual no serviría de nada, porque a quien tiene que llegarle es al
    // publicador.
    //
    // Y NO se tocan las fechas de cada asignación, que son otra cosa: el aviso
    // de «has hecho N cambios desde que publicaste» cuenta ESAS, no esta. Así el
    // relleno llega a todos sin empujar a republicar meses que nadie ha tocado.
    copia.updatedAt = new Date().toISOString();

    toSave.push(copia);
  }

  if (toSave.length > 0) {
    await appDb.sched.bulkPut(toSave);
  }

  // Nada que sellar: no se escribe NI la metadata. Este es el caso normal en
  // cuanto todo está sellado, y es lo que hace que repetirlo en cada ciclo no
  // cueste nada.
  if (toSave.length === 0) return;

  await appDb.metadata.update(metadata.id, {
    metadata: {
      ...metadata.metadata,
      schedules: { ...metadata.metadata.schedules, send_local: true },
    },
  });

  console.log(
    `[backup] orador sellado (nombre y congregación) en ${toSave.length} semana(s)`
  );
};

export const dbBackfillReportsRev = async () => {
  const metadata = await appDb.metadata.get(1);

  if (!metadata || metadata.reports_rev_backfilled) return;

  const reports = await appDb.cong_field_service_reports.toArray();

  const pending = reports.filter(
    (record) => !record.report_data.rev && record.report_data.updatedAt
  );

  if (pending.length > 0) {
    const stamped = pending.map((record) => {
      const copy = structuredClone(record);
      copy.report_data.rev = copy.report_data.updatedAt;

      return copy;
    });

    await appDb.cong_field_service_reports.bulkPut(stamped);
  }

  await appDb.metadata.update(metadata.id, {
    reports_rev_backfilled: true,
    // Solo se pide subir si de verdad se ha sellado algo: marcar la tabla sin
    // cambios haría un POST que no aporta nada y despertaría a toda la
    // congregación con la señal de sync.
    metadata:
      pending.length > 0
        ? {
            ...metadata.metadata,
            cong_field_service_reports: {
              ...metadata.metadata.cong_field_service_reports,
              send_local: true,
            },
          }
        : metadata.metadata,
  });

  console.log(
    `[backup] rev rellenada en ${pending.length} informe(s) de antes de que existiera`
  );
};

export const dbExportDataBackup = async (backupData: BackupDataType) => {
  try {
    const obj: BackupDataType = {};

    const oldData = await dbGetTableData();

    const cong_access_code =
      await oldData.settings.cong_settings.cong_access_code;
    const cong_master_key =
      await oldData.settings.cong_settings.cong_master_key;

    const accessCode = decryptData(
      backupData.app_settings.cong_settings['cong_access_code'],
      cong_access_code,
      'access_code'
    );

    let masterKey: string;

    if (
      cong_master_key &&
      cong_master_key.length > 0 &&
      backupData.app_settings.cong_settings['cong_master_key']
    ) {
      masterKey = decryptData(
        backupData.app_settings.cong_settings['cong_master_key'],
        cong_master_key,
        'master_key'
      );
    }
    // Extract remote data before restore, decrypt to compare later
    const remoteSched = backupData.sched
      ? (structuredClone(backupData.sched) as SchedWeekType[])
      : [];
    remoteSched.forEach((r) =>
      decryptObject({ data: r, table: 'sched', accessCode })
    );

    const remoteDept = backupData.departments_schedule
      ? (structuredClone(backupData.departments_schedule) as DeptWeekType[])
      : [];
    remoteDept.forEach((r) =>
      decryptObject({ data: r, table: 'departments_schedule', accessCode })
    );

    const remoteOuting = backupData.service_outings
      ? (structuredClone(backupData.service_outings) as ServiceOutingWeekType[])
      : [];
    remoteOuting.forEach((r) =>
      decryptObject({ data: r, table: 'service_outings', accessCode })
    );

    const remoteExhibitor = backupData.exhibitors
      ? (structuredClone(backupData.exhibitors) as ExhibitorWeekType[])
      : [];
    remoteExhibitor.forEach((r) =>
      decryptObject({ data: r, table: 'exhibitors', accessCode })
    );

    categoriasFallidasUltimaBajada = await dbRestoreFromBackup(
      backupData,
      accessCode,
      masterKey
    );

    // Antes de leer las tablas para el envío: lo que selle viaja en esta misma
    // subida en vez de esperar al ciclo siguiente.
    await dbBackfillReportsRev();

    // Aquí y no antes, por lo mismo: lo que selle viaja en ESTA subida en vez de
    // esperar al ciclo siguiente. Y después de la fusión, para sellar también lo
    // que acaba de llegar del servidor.
    await dbBackfillSpeakerCongregation();

    const {
      persons,
      settings,
      outgoing_speakers,
      speakers_congregations,
      visiting_speakers,
      user_bible_studies,
      user_field_service_reports,
      cong_field_service_reports,
      field_service_groups,
      branch_cong_analysis,
      branch_field_service_reports,
      sched,
      departments_schedule,
      service_outings,
      exhibitors,
      responsabilidades,
      asuntos_ancianos,
      limpieza_config,
      evacuacion_config,
      public_talks_override,
      songs_override,
      sources,
      meeting_attendance,
      metadata,
      delegated_field_service_reports,
      upcoming_events,
      territories,
      territory_zones,
      territory_tags,
      territory_assignments,
      territory_campaigns,
      territory_notices,
      territory_requests,
      territory_settings,
      circuit_overseer_visits,
    } = await dbGetTableData();

    const affectedUids = new Set<string>();

    // Person references in these schedule-shaped tables always live under a
    // 'value' or 'person' key (chairman/outgoing_talks/departments use
    // 'value'; service_outings/exhibitors use 'person'). Record-own 'id'
    // fields are also UUID-shaped but are NOT person references — collecting
    // those too would tell the backend to wake people who have no actual
    // change, which is how this used to misfire.
    const PERSON_REF_KEYS = new Set(['value', 'person']);

    const extractPersonUids = (o: unknown): Set<string> => {
      const uuids = new Set<string>();
      const regex =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const traverse = (item: unknown) => {
        if (Array.isArray(item)) {
          item.forEach(traverse);
        } else if (item !== null && typeof item === 'object') {
          for (const [key, value] of Object.entries(
            item as Record<string, unknown>
          )) {
            if (
              PERSON_REF_KEYS.has(key) &&
              typeof value === 'string' &&
              regex.test(value)
            ) {
              uuids.add(value);
            } else {
              traverse(value);
            }
          }
        }
      };
      traverse(o);
      return uuids;
    };

    interface DiffableItem extends Record<string, unknown> {
      updatedAt?: string;
    }

    const checkDiff = <T extends DiffableItem>(
      localArray: T[],
      remoteArray: T[],
      keyField: keyof T & string
    ) => {
      // Cold-start guard: an empty remote baseline (first sync, or a backup
      // that hasn't caught up yet) is not evidence of a real edit — diffing
      // against it would flag every assigned person in every local week as
      // "affected" in one shot. Mirrors the seeding guard the client-side
      // per-device diff already has (checkAndQueueAssignmentPush).
      if (remoteArray.length === 0 && localArray.length > 0) return;

      for (const local of localArray) {
        const remote = remoteArray.find((r) => r[keyField] === local[keyField]);
        const localUpdated = local.updatedAt || '';
        const remoteUpdated = remote?.updatedAt || '';
        if (!remote || localUpdated > remoteUpdated) {
          const oldUids = remote
            ? extractPersonUids(remote)
            : new Set<string>();
          const newUids = extractPersonUids(local);
          for (const uid of oldUids)
            if (!newUids.has(uid)) affectedUids.add(uid);
          for (const uid of newUids)
            if (!oldUids.has(uid)) affectedUids.add(uid);
        }
      }
    };

    if (metadata.metadata.schedules?.send_local)
      checkDiff(sched, remoteSched, 'weekOf');
    if (metadata.metadata.departments_schedule?.send_local)
      checkDiff(departments_schedule, remoteDept, 'weekOf');
    if (metadata.metadata.service_outings?.send_local)
      checkDiff(service_outings, remoteOuting, 'weekOf');
    if (metadata.metadata.exhibitors?.send_local)
      checkDiff(exhibitors, remoteExhibitor, 'weekOf');

    if (affectedUids.size > 0) {
      obj.affected_uids = Array.from(affectedUids);
    }

    const dataSync = settings.cong_settings.data_sync.value;
    const accountType = settings.user_settings.account_type;
    const userRole = settings.user_settings.cong_role;

    const { user_settings, cong_settings } = settings;

    const secretaryRole = userRole.includes('secretary');
    const coordinatorRole = userRole.includes('coordinator');
    const elderRole = userRole.includes('elder');
    const groupOverseerRole = userRole.includes('group_overseers');
    const languageGroupOverseerRole = userRole.includes(
      'language_group_overseers'
    );

    const adminRole =
      userRole.includes('admin') || secretaryRole || coordinatorRole;

    const serviceCommitteeRole =
      adminRole || userRole.some((role) => role === 'service_overseer');

    const publicTalkEditor =
      adminRole || userRole.some((role) => role === 'public_talk_schedule');

    const scheduleEditor =
      adminRole ||
      publicTalkEditor ||
      userRole.some(
        (role) => role === 'midweek_schedule' || role === 'weekend_schedule'
      );

    // El programa de departamentos tiene su PROPIO rol asignable
    // ('departments_schedule') y no estaba en ninguna condición de subida:
    // quien solo tuviera ese rol podía abrir la página y editar, la app le
    // decía que había guardado, y su programa no salía nunca del dispositivo.
    // Va aparte y no dentro de scheduleEditor, para no darle de paso permiso
    // sobre los programas de las reuniones, las fuentes, las personas ni los
    // ajustes. El backend hace la misma distinción.
    const departmentsEditor =
      scheduleEditor || userRole.includes('departments_schedule');

    const personEditor = serviceCommitteeRole || scheduleEditor;

    const settingEditor =
      adminRole || languageGroupOverseerRole || scheduleEditor;

    const isPublisher = userRole.includes('publisher');

    const attendanceTracker =
      adminRole ||
      languageGroupOverseerRole ||
      userRole.includes('attendance_tracking');

    // QUÉ TABLAS PUEDE SUBIR ESTA CUENTA, con independencia de si hoy tiene algo
    // pendiente. Son las MISMAS condiciones de rol que usan las puertas de más
    // abajo, escritas con los mismos booleanos para que no puedan separarse.
    //
    // EL FALLO QUE ESTO ARREGLA — el aro amarillo que no se iba en el móvil de
    // una publicadora aunque en el de un administrador sí. Todas las marcas
    // NACEN puestas (`dexie/metadata.ts`). En el primer ciclo, la bajada llena
    // las tablas y solo DESPUÉS se decide qué se da por enviado; así que la
    // regla de «una tabla vacía no tiene nada que enviar» ya no las alcanza:
    // para entonces están llenas.
    //
    // A un administrador eso no se le nota, porque sus tablas SÍ viajan y la
    // marca se limpia al subirlas. Pero una publicadora recibe 113 semanas de
    // material y 125 programas que NO puede subir jamás —van dentro de
    // `if (scheduleEditor)`—, así que esas dos marcas se le quedaban puestas
    // para siempre, y con ellas «cambios pendientes de enviar» y el aro
    // amarillo. Eterno, y sin nada roto por detrás.
    //
    // EQUIVOCARSE AQUÍ SOLO ES GRAVE EN UNA DIRECCIÓN. Decir «sí puede» de más
    // deja la marca puesta: es lo de ahora, molesta pero no pierde nada. Decir
    // «no puede» de menos limpiaría una marca de algo que sí tenía que viajar, y
    // ESO sí perdería el cambio en silencio. Por eso solo se enumeran las tablas
    // cuya puerta se ha leído una a una, y lo que no está aquí se comporta como
    // siempre.
    const puedeSubirTabla: Record<string, boolean> = {
      schedules: scheduleEditor,
      sources: scheduleEditor,
      departments_schedule: departmentsEditor,
      field_service_groups: serviceCommitteeRole,
      service_outings: serviceCommitteeRole,
      exhibitors: serviceCommitteeRole,
      meeting_attendance: attendanceTracker,
      speakers_congregations: publicTalkEditor,
      visiting_speakers: publicTalkEditor,
      cong_field_service_reports:
        adminRole ||
        elderRole ||
        groupOverseerRole ||
        languageGroupOverseerRole,
      persons: personEditor || isPublisher,
      // Los avisos los RECIBE todo el mundo pero solo los sube un administrador
      // (su bloque está anidado dentro de `if (adminRole)`). Esa asimetría es la
      // que dejaba el aro amarillo puesto para siempre en el móvil de una
      // publicadora: la tabla le llega con contenido, así que la regla de «vacía
      // = nada que enviar» no la alcanza, y como no puede subirla nunca, su
      // marca no se limpiaba jamás.
      upcoming_events: adminRole,
    };

    tablasBloqueadasPorRol = Object.entries(puedeSubirTabla)
      .filter(([, puede]) => !puede)
      .map(([tabla]) => tabla);

    const userBaseSettings = {
      firstname: user_settings.firstname,
      lastname: user_settings.lastname,
    };

    const myPerson = persons.find(
      (record) => record.person_uid === user_settings.user_local_uid
    );

    if (dataSync) {
      if (accountType === 'vip') {
        if (metadata.metadata.user_settings.send_local) {
          obj.app_settings = { user_settings: userBaseSettings };
        }

        // include settings data
        if (settingEditor) {
          const localSettings = structuredClone(settings);

          encryptObject({
            data: localSettings,
            table: 'app_settings',
            masterKey,
            accessCode,
          });

          if (metadata.metadata.user_settings.send_local) {
            obj.app_settings.user_settings = localSettings.user_settings;
          }

          if (metadata.metadata.cong_settings.send_local) {
            if (!obj.app_settings) {
              obj.app_settings = { cong_settings: {} };
            }

            obj.app_settings.cong_settings = localSettings.cong_settings;
          }
        }

        // QUIEN NO EDITA LOS AJUSTES, PERO ES DUEÑO DE UN CAMPO QUE VIVE EN
        // ELLOS. Pasa con dos, y por la misma razón: la pantalla donde se
        // cambian no es la de ajustes, y quien las usa no tiene —ni debe
        // tener— permiso sobre los ajustes de la congregación. Sin esto lo
        // cambiaría en su móvil, la app diría que se ha guardado y no llegaría
        // a nadie; exactamente el fallo que ya tuvo el programa de
        // departamentos.
        //
        // Se sube ESE campo y nada más. El backend hace la misma distinción y
        // descarta el resto aunque llegara.
        if (!settingEditor && metadata.metadata.cong_settings.send_local) {
          const soloLoSuyo: Record<string, unknown> = {};

          if (departmentsEditor && settings.cong_settings.departments_config) {
            soloLoSuyo.departments_config = structuredClone(
              settings.cong_settings.departments_config
            );
          }

          // Los meses en que el precursorado auxiliar puede hacerse con 15
          // horas. Los cuadra el comité de servicio desde el engranaje de
          // Solicitudes de precursor auxiliar, y un superintendente de servicio
          // NO es editor de ajustes: sin esto los marcaría en su móvil, la app
          // diría que se han guardado y la solicitud del hermano seguiría sin
          // ofrecer las 15 horas para nadie más.
          if (serviceCommitteeRole && settings.cong_settings.special_months) {
            soloLoSuyo.special_months = structuredClone(
              settings.cong_settings.special_months
            );
          }

          if (Object.keys(soloLoSuyo).length > 0) {
            encryptObject({
              data: soloLoSuyo,
              table: 'app_settings',
              masterKey,
              accessCode,
            });

            obj.app_settings = {
              ...obj.app_settings,
              cong_settings: soloLoSuyo,
            } as typeof obj.app_settings;
          }
        }

        // include person data
        //
        // RETIRADO: aquí se añadió `groupOverseerRole` para que quien lleva un
        // grupo pudiera nombrar precursores auxiliares. No podía funcionar: el
        // servidor tenía que quedarse solo con los nombramientos de SU grupo, y
        // para saber quién está en qué grupo hay que leer `field_service_groups`
        // — que viaja CIFRADA y allí es una cadena opaca. Se vuelve a lo de
        // antes hasta que el servidor pueda saberlo.
        if (personEditor && metadata.metadata.persons.send_local) {
          const backupPersons = persons.map((person) => {
            encryptObject({
              data: person,
              table: 'persons',
              masterKey,
              accessCode,
            });

            return person;
          });

          obj.persons = backupPersons;
        }

        // include visiting speakers info
        if (publicTalkEditor) {
          if (metadata.metadata.speakers_congregations.send_local) {
            const congregations = speakers_congregations.map((congregation) => {
              encryptObject({
                data: congregation,
                table: 'speakers_congregations',
                masterKey,
                accessCode,
              });

              return congregation;
            });

            obj.speakers_congregations = congregations;
          }

          if (metadata.metadata.visiting_speakers.send_local) {
            const speakers = visiting_speakers.map((speaker) => {
              encryptObject({
                data: speaker,
                table: 'visiting_speakers',
                masterKey,
                accessCode,
              });

              return speaker;
            });

            obj.visiting_speakers = speakers;
          }

          const speakersKey =
            backupData.speakers_key?.length > 0
              ? decryptData(backupData.speakers_key, masterKey, 'speakers_key')
              : generateKey();

          if (
            metadata.metadata.persons.send_local ||
            metadata.metadata.visiting_speakers.send_local ||
            !backupData.speakers_key ||
            backupData?.speakers_key.length === 0
          ) {
            const outgoing = outgoing_speakers.map((speaker) => {
              encryptObject({
                data: speaker,
                table: 'visiting_speakers',
                masterKey: speakersKey,
              });

              return speaker;
            });

            obj.outgoing_speakers = outgoing;
          }

          if (
            !backupData.speakers_key ||
            backupData?.speakers_key.length === 0
          ) {
            obj.speakers_key = encryptData(speakersKey, masterKey);
          }
        }

        // include self data if not person editor
        if (
          !personEditor &&
          isPublisher &&
          metadata.metadata.persons.send_local
        ) {
          const person = {
            person_uid: myPerson.person_uid,
            person_data: {
              timeAway:
                myPerson.person_data.timeAway?.filter(
                  (record) => !record._deleted
                ) || [],
              emergency_contacts:
                myPerson.person_data.emergency_contacts.filter(
                  (record) => !record._deleted
                ),
            },
          };

          encryptObject({
            data: person,
            table: 'persons',
            masterKey,
            accessCode,
          });

          obj.persons = [person];
        }

        // include field service groups
        if (
          serviceCommitteeRole &&
          metadata.metadata.field_service_groups.send_local
        ) {
          const backupGroups = field_service_groups.map((group) => {
            encryptObject({
              data: group,
              table: 'field_service_groups',
              accessCode,
            });

            return group;
          });

          obj.field_service_groups = backupGroups;
        }

        // include field service reports
        if (
          (adminRole ||
            elderRole ||
            groupOverseerRole ||
            languageGroupOverseerRole) &&
          metadata.metadata.cong_field_service_reports.send_local
        ) {
          const backupReports = cong_field_service_reports.map((report) => {
            encryptObject({
              data: report,
              table: 'cong_field_service_reports',
              accessCode,
            });

            return report;
          });

          obj.cong_field_service_reports = backupReports;
        }

        // include schedules data
        if (scheduleEditor) {
          if (metadata.metadata.schedules.send_local) {
            const backupSched = sched.map((record) => {
              const schedule = structuredClone(record);

              encryptObject({
                data: schedule,
                table: 'sched',
                accessCode,
              });

              return schedule;
            });

            obj.sched = backupSched;
          }

          if (metadata.metadata.sources.send_local) {
            const backupSources = sources.map((source) => {
              encryptObject({
                data: source,
                table: 'sources',
                accessCode,
              });

              return source;
            });

            obj.sources = backupSources;
          }
        }

        // El programa de departamentos va FUERA del bloque de scheduleEditor,
        // porque tiene su propio rol. Dentro, quien solo fuera responsable de
        // departamentos no lo subía nunca: editaba, la app decía que había
        // guardado, y el trabajo se quedaba en su dispositivo.
        //
        // Y con SU PROPIA marca, no la de los programas de las reuniones. Con
        // `schedules` aquí, la red que protege lo que se edita mientras se sube
        // no lo cubría: compara el contenido de la tabla que lleva la marca, y
        // esa era `sched`, no esta. Publicar durante una subida no registraba
        // ningún cambio, la marca se daba por enviada y el trabajo se quedaba en
        // el dispositivo para siempre. Ver `dbMarkDepartmentsPending`.
        if (
          departmentsEditor &&
          metadata.metadata.departments_schedule?.send_local
        ) {
          obj.departments_schedule = departments_schedule.map((record) => {
            const dept = structuredClone(record);

            encryptObject({
              data: dept,
              table: 'departments_schedule',
              accessCode,
            });

            return dept;
          });
        }

        // include meeting attendance
        if (
          attendanceTracker &&
          metadata.metadata.meeting_attendance.send_local
        ) {
          const backupAttendance = meeting_attendance.map((attendance) => {
            encryptObject({
              data: attendance,
              table: 'meeting_attendance',
              accessCode,
            });

            return attendance;
          });

          obj.meeting_attendance = backupAttendance;
        }

        // include service outings data
        if (
          serviceCommitteeRole &&
          metadata.metadata.service_outings?.send_local
        ) {
          const backupServiceOutings = service_outings.map((record) => {
            const outing = structuredClone(record);

            encryptObject({
              data: outing,
              table: 'service_outings',
              accessCode,
            });

            return outing;
          });

          obj.service_outings = backupServiceOutings;
        }

        // include exhibitors data
        if (serviceCommitteeRole && metadata.metadata.exhibitors?.send_local) {
          const backupExhibitors = exhibitors.map((record) => {
            const exhibitor = structuredClone(record);

            encryptObject({
              data: exhibitor,
              table: 'exhibitors',
              accessCode,
            });

            return exhibitor;
          });

          obj.exhibitors = backupExhibitors;
        }

        // include responsabilidades data (visible to all, editable by elders/admin)
        if (
          (elderRole || adminRole) &&
          metadata.metadata.responsabilidades?.send_local
        ) {
          const record = responsabilidades[0];

          if (record) {
            const toBackup = structuredClone(record);

            encryptObject({
              data: toBackup,
              table: 'responsabilidades',
              accessCode,
            });

            obj.responsabilidades = toBackup;
          }
        }

        /*
          EL TABLÓN DEL CUERPO DE ANCIANOS.

          `elderRole` a secas, SIN `adminRole`: es la única tabla de la app que
          un administrador no sube ni baja por ser administrador. Lo pidió el
          cuerpo de ancianos y aquí es donde se cumple de verdad; la interfaz
          solo esconde el enlace. El servidor hace lo mismo por su lado, que es
          lo que impide que llegue a quien no toca.

          Se suben TODOS los asuntos, lápidas incluidas: un borrado que no viaje
          se queda en el móvil de quien lo hizo y el asunto reaparece en los
          demás al siguiente ciclo.
        */
        if (elderRole && metadata.metadata.asuntos_ancianos?.send_local) {
          obj.asuntos_ancianos = asuntos_ancianos.map((record) => {
            const toBackup = structuredClone(record);

            encryptObject({
              data: toBackup,
              table: 'asuntos_ancianos',
              accessCode,
              masterKey,
            });

            return toBackup;
          });
        }

        // include limpieza_config data
        if (metadata.metadata.limpieza_config?.send_local) {
          if (limpieza_config) {
            const toBackup = structuredClone(limpieza_config);

            encryptObject({
              data: toBackup,
              table: 'limpieza_config',
              accessCode,
            });

            obj.limpieza_config = toBackup;
          }
        }

        // include evacuacion_config data
        if (metadata.metadata.evacuacion_config?.send_local) {
          if (evacuacion_config) {
            const toBackup = structuredClone(evacuacion_config);

            encryptObject({
              data: toBackup,
              table: 'evacuacion_config',
              accessCode,
            });

            obj.evacuacion_config = toBackup;
          }
        }

        // include public_talks_override data
        if (metadata.metadata.public_talks_override?.send_local) {
          if (public_talks_override) {
            const toBackup = structuredClone(public_talks_override);

            encryptObject({
              data: toBackup,
              table: 'public_talks_override',
              accessCode,
            });

            obj.public_talks_override = toBackup;
          }
        }

        // include songs_override data
        if (metadata.metadata.songs_override?.send_local) {
          if (songs_override) {
            const toBackup = structuredClone(songs_override);

            encryptObject({
              data: toBackup,
              table: 'songs_override',
              accessCode,
            });

            obj.songs_override = toBackup;
          }
        }

        // include territories data
        // `(rol) && send_local`, NUNCA con `||`. Con el `||` de antes, cualquier
        // anciano o administrador cifraba y subía los OCHO ficheros de
        // territorios —las 97 de Elda, más zonas, asignaciones, campañas y
        // avisos— en CADA ciclo, tuviera o no algo que enviar. Y el servidor no
        // hace nada con ellos: se cifran, se trocean, se suben, se toma el
        // candado de la congregación, se reensamblan y se tiran. Además dejaba
        // el envío nunca vacío, que es el patrón de bucle que documenta
        // CLAUDE.md y que ya costó un disgusto con las visitas del
        // superintendente de circuito.
        if (
          (adminRole || elderRole) &&
          metadata.metadata.territories?.send_local
        ) {
          const toAdd = [
            { name: 'territories', data: territories },
            { name: 'territory_zones', data: territory_zones },
            { name: 'territory_tags', data: territory_tags },
            { name: 'territory_assignments', data: territory_assignments },
            { name: 'territory_campaigns', data: territory_campaigns },
            { name: 'territory_notices', data: territory_notices },
            { name: 'territory_requests', data: territory_requests },
            { name: 'territory_settings', data: territory_settings },
          ];

          for (const item of toAdd) {
            if (item.data && item.data.length > 0) {
              const toBackup = structuredClone(item.data);
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              toBackup.forEach((rec: any) => {
                encryptObject({
                  data: rec,
                  table: item.name,
                  accessCode,
                  masterKey,
                });
              });
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (obj as any)[item.name] = toBackup;
            }
          }
        }

        // include circuit overseer visits (gestionado por COBA/Admin; ancianos
        // pueden verlas). Cifrado por registro como las demás listas.
        //
        // El rol dice QUIÉN puede subirlas; `send_local`, CUÁNDO hay algo que
        // subir. Aquí iban con `||`, así que para cualquier anciano o admin con
        // una visita guardada la subida NUNCA quedaba vacía: cada ciclo hacía
        // POST, el servidor emitía su señal de sync, la señal disparaba otro
        // ciclo... y el sync se repetía cada pocos segundos, para siempre y en
        // todos los dispositivos de la congregación. Las tres mutaciones de
        // visitas (guardar, mover de semana, borrar) marcan `send_local`, así
        // que con `&&` no se pierde nada.
        if (
          (adminRole || elderRole) &&
          metadata.metadata.circuit_overseer_visits?.send_local
        ) {
          if (circuit_overseer_visits && circuit_overseer_visits.length > 0) {
            const toBackup = structuredClone(circuit_overseer_visits);
            toBackup.forEach((rec) => {
              encryptObject({
                data: rec,
                table: 'circuit_overseer_visits',
                accessCode,
                masterKey,
              });
            });

            obj.circuit_overseer_visits = toBackup;
          }
        }

        // for admin role
        if (adminRole) {
          // include branch reports
          if (metadata.metadata.branch_field_service_reports.send_local) {
            const backupBranchReports = branch_field_service_reports.map(
              (report) => {
                encryptObject({
                  data: report,
                  table: 'branch_field_service_reports',
                  accessCode,
                });

                return report;
              }
            );

            obj.branch_field_service_reports = backupBranchReports;
          }

          // include branch cong analysis
          if (metadata.metadata.branch_cong_analysis.send_local) {
            const backupAnalysis = branch_cong_analysis.map((analysis) => {
              encryptObject({
                data: analysis,
                table: 'branch_cong_analysis',
                accessCode,
              });

              return analysis;
            });

            obj.branch_cong_analysis = backupAnalysis;
          }

          // include upcoming events
          if (metadata.metadata.upcoming_events?.send_local) {
            const backupUpcomingEvents = upcoming_events.map((study) => {
              encryptObject({
                data: study,
                table: 'upcoming_events',
                accessCode,
              });

              return study;
            });

            obj.upcoming_events = backupUpcomingEvents;
          }
        }

        // include user role changes
        if (adminRole && backupData.cong_users) {
          const congUsers: CongUserType[] = [];
          const { persons: dbPersons, field_service_groups } =
            await dbGetTableData();

          for (const user of backupData.cong_users) {
            const person = dbPersons.find(
              (record) => record.person_uid === user.local_uid
            );

            if (!person) continue;

            let userRole =
              user.role?.filter(
                (role) => !APP_READ_ONLY_ROLES.includes(role)
              ) ?? [];

            const isMidweekStudent =
              person.person_data.midweek_meeting_student.active.value;

            // Ser publicador, no "tener el tramo abierto este mes". Con lo
            // segundo, a quien se le cierra el tramo —porque lleva 6 meses sin
            // informar o porque se lo cerraron por error— se le quitaba el rol
            // de ver los programas de las reuniones.
            //
            // Esto estuvo escrito aquí a mano, con la excusa de que el worker
            // no puede importar del resto de la app. No es cierto: este mismo
            // fichero ya importa `formatDate` de @utils/date, y
            // `publisher_status` es igual de puro. La copia a mano ya se había
            // separado del original —daba el rol de publicador a un estudiante
            // de entresemana con un tramo abierto— así que se va.
            const isPublisher = personWasPublisherBy(
              person,
              currentActivityMonth()
            );

            const isElder = personIsPrivilegeActive(person, 'elder');
            const isMS = personIsPrivilegeActive(person, 'ms');

            if (isMidweekStudent || isPublisher) {
              userRole.push('view_schedules');
            }

            if (isPublisher) {
              userRole.push('publisher');
            }

            if (isElder) {
              userRole.push('elder');
            }

            if (isMS) {
              userRole.push('ms');
            }

            const group = field_service_groups.find((record) =>
              record.group_data.members.some(
                (member) => member.person_uid === person.person_uid
              )
            );

            const publisher = group?.group_data.members.find(
              (member) => member.person_uid === person.person_uid
            );

            if (publisher) {
              const isLanguageGroup = group.group_data.language_group;
              const isOverseer =
                publisher?.isOverseer || publisher?.isAssistant || false;

              if (isOverseer) {
                userRole.push(
                  isLanguageGroup
                    ? 'language_group_overseers'
                    : 'group_overseers'
                );
              }
            }

            userRole = Array.from(new Set(userRole));

            let roleChanged = false;

            const hasNewRole = userRole.some(
              (role) => !user.role.includes(role)
            );

            roleChanged = hasNewRole || userRole.length !== user.role.length;

            if (roleChanged) {
              const newUser = structuredClone(user);
              newUser.role = userRole;

              congUsers.push(newUser);

              // update local value
              const dbSettings = await dbGetSettings();
              const localUid = dbSettings.user_settings.user_local_uid;

              if (user.local_uid === localUid) {
                await appDb.app_settings.update(1, {
                  'user_settings.cong_role': newUser.role,
                });
              }
            }
          }

          if (congUsers.length > 0) {
            obj.cong_users = congUsers;
          }
        }
      }

      // include user settings, time away, emergency contacts
      if (accountType === 'pocket') {
        if (metadata.metadata.user_settings.send_local) {
          const userSettings = {
            ...userBaseSettings,
            backup_automatic: settings.user_settings.backup_automatic,
            theme_follow_os_enabled:
              settings.user_settings.theme_follow_os_enabled,
            hour_credits_enabled: settings.user_settings.hour_credits_enabled,
          };

          encryptObject({
            data: userSettings,
            table: 'app_settings',
            accessCode,
          });

          obj.app_settings = { user_settings: userSettings };
        }

        if (myPerson && metadata.metadata.persons.send_local) {
          const person = {
            person_uid: myPerson.person_uid,
            person_data: {
              timeAway: myPerson.person_data.timeAway.filter(
                (record) => !record._deleted
              ),
              emergency_contacts:
                myPerson.person_data.emergency_contacts.filter(
                  (record) => !record._deleted
                ),
            },
          };

          encryptObject({
            data: person,
            table: 'persons',
            masterKey,
            accessCode,
          });

          obj.persons = [person];
        }
      }

      // include publisher bible studies and field reports
      if (isPublisher) {
        if (metadata.metadata.user_bible_studies.send_local) {
          const backupBibleStudies = user_bible_studies.map((study) => {
            encryptObject({
              data: study,
              table: 'user_bible_studies',
              accessCode,
            });

            return study;
          });

          obj.user_bible_studies = backupBibleStudies;
        }

        if (metadata.metadata.user_field_service_reports.send_local) {
          const backupReports = user_field_service_reports.map((report) => {
            encryptObject({
              data: report,
              table: 'user_field_service_reports',
              accessCode,
            });

            return report;
          });

          obj.user_field_service_reports = backupReports;
        }

        if (metadata.metadata.delegated_field_service_reports.send_local) {
          const backupReports = delegated_field_service_reports.map(
            (report) => {
              encryptObject({
                data: report,
                table: 'delegated_field_service_reports',
                accessCode,
              });

              return report;
            }
          );

          obj.delegated_field_service_reports = backupReports;
        }
      }
    }

    if (!dataSync) {
      if (accountType === 'vip') {
        if (metadata.metadata.user_settings.send_local) {
          obj.app_settings = { user_settings: userBaseSettings };
        }

        if (settingEditor) {
          const midweek = cong_settings.midweek_meeting.map((record) => {
            return {
              type: record.type,
              weekday: record.weekday,
              time: record.time,
            };
          });

          const weekend = cong_settings.weekend_meeting.map((record) => {
            return {
              type: record.type,
              weekday: record.weekday,
              time: record.time,
            };
          });

          if (metadata.metadata.user_settings.send_local) {
            obj.app_settings.user_settings = {
              ...obj.app_settings.user_settings,
              cong_role: user_settings.cong_role,
              account_type: user_settings.account_type,
              user_local_uid: user_settings.user_local_uid,
            };
          }

          if (metadata.metadata.cong_settings.send_local) {
            if (!obj.app_settings) {
              obj.app_settings = {};
            }

            obj.app_settings.cong_settings = {
              cong_circuit: cong_settings.cong_circuit,
              cong_discoverable: cong_settings.cong_discoverable,
              cong_location: cong_settings.cong_location,
              cong_name: cong_settings.cong_name,
              cong_new: cong_settings.cong_new,
              cong_number: cong_settings.cong_number,
              country_code: cong_settings.country_code,
              data_sync: cong_settings.data_sync,
              midweek_meeting: midweek,
              weekend_meeting: weekend,
              group_publishers_sort: cong_settings.group_publishers_sort,
              first_day_week: cong_settings.first_day_week,
            };
          }
        }
      }

      if (accountType === 'pocket') {
        if (metadata.metadata.user_settings.send_local) {
          obj.app_settings = { user_settings: userBaseSettings };
        }
      }
    }

    warnAboutUnrequestedTables(obj, metadata);

    return obj;
  } catch (error) {
    console.error(error);
    throw new Error(error.message);
  }
};

/**
 * Una huella por tabla, para saber si algo cambió mientras se subía.
 *
 * No hace falta que sea criptográfica: solo tiene que cambiar cuando cambia el
 * contenido. Se usa para no dar por enviado lo que se editó por el camino.
 *
 * Se lee de las mismas tablas que alimentan el envío y ANTES de cifrar nada:
 * el cifrado mete azar, así que dos cifrados del mismo dato no se parecen y no
 * servirían para comparar.
 */
const fnv1a = (texto: string) => {
  let hash = 0x811c9dc5;

  for (let i = 0; i < texto.length; i++) {
    hash ^= texto.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }

  return `${texto.length}:${hash.toString(16)}`;
};

/**
 * Las tablas que no tienen NI UN REGISTRO en este dispositivo.
 *
 * Se devuelven con su nombre de metadata, para poder limpiar su marca de
 * pendiente: una tabla vacía no tiene nada que enviar. Ver `vacias` en
 * `nextExportState` — sin esto, las marcas de las tablas que no viajan se
 * quedaban puestas para siempre y el aro amarillo no se iba nunca.
 *
 * Solo listas. Los ajustes son un objeto y siempre existen, así que ahí "vacío"
 * no significa nada.
 */
const tablasVacias = (data: Record<string, unknown>): string[] => {
  const result: string[] = [];

  for (const [key, value] of Object.entries(data)) {
    if (!Array.isArray(value) || value.length > 0) continue;

    result.push(PAYLOAD_TO_METADATA_KEY[key] ?? key);
  }

  return result;
};

const huellaDe = (data: Record<string, unknown>): Record<string, string> => {
  const result: Record<string, string> = {};

  for (const [key, value] of Object.entries(data)) {
    if (key === 'metadata') continue;

    // LOS AJUSTES TAMBIÉN, y por separado. Se saltaban enteros, así que sus dos
    // marcas quedaban fuera de la red: cambiar la hora de la reunión mientras el
    // móvil subía se daba por enviado y no salía nunca. Son justo las marcas de
    // más valor, y eran las únicas sin protección.
    if (key === 'settings') {
      const ajustes = (value ?? {}) as Record<string, unknown>;

      result.user_settings = fnv1a(
        JSON.stringify(ajustes.user_settings ?? null)
      );
      result.cong_settings = fnv1a(
        JSON.stringify(ajustes.cong_settings ?? null)
      );

      continue;
    }

    const metadataKey = PAYLOAD_TO_METADATA_KEY[key] ?? key;

    result[metadataKey] = fnv1a(JSON.stringify(value ?? null));
  }

  return result;
};

export const dbTablesFingerprint = async (): Promise<Record<string, string>> =>
  huellaDe((await dbGetTableData()) as unknown as Record<string, unknown>);

/**
 * Da por enviado lo que se ha enviado. NADA MÁS.
 *
 * EL FALLO QUE ESTO ARREGLA, y es de los que no se ven. Esto ponía
 * `send_local: false` en TODAS las tablas al terminar un ciclo, sin mirar si
 * habían viajado. Dos maneras de perder datos con eso, las dos silenciosas:
 *
 * 1. Lo que se edita MIENTRAS se sube. El envío se construye, la subida tarda
 *    sus segundos —y contra este servidor han sido hasta diez—, y lo que se
 *    toque en ese rato se marca como pendiente... y acto seguido se da por
 *    enviado sin haber salido del móvil. Se queda en el dispositivo para
 *    siempre, y el resto de la congregación no lo ve nunca. Encaja con el
 *    «puse un crédito y al secretario no le llegó» del 2026-08-06.
 * 2. Lo que el rol no deja subir. Si algo marca una tabla que esta cuenta no
 *    puede enviar, no viaja y se limpia igual.
 *
 * Ahora se limpia solo lo que iba en el envío Y sigue igual que cuando se
 * construyó: si cambió por el camino, la marca se queda puesta y va en el
 * ciclo siguiente. Comparar el contenido es la única forma fiable, porque
 * `send_local` es un sí/no y no sabe decir «me han vuelto a tocar».
 */
export const dbClearExportState = async (
  uploaded?: string[],
  snapshot?: Record<string, string>
) => {
  const metadata = await appDb.metadata.get(1);

  // Una sola lectura para las dos cosas: la huella de ahora (para ver qué cambió
  // mientras se subía) y qué tablas están vacías (para no dejar su marca puesta
  // eternamente). Leer todas las tablas dos veces sería el doble de trabajo por
  // ciclo sin ninguna ganancia.
  const data = (await dbGetTableData()) as unknown as Record<string, unknown>;

  await appDb.metadata.update(metadata.id, {
    metadata: nextExportState({
      current: metadata.metadata,
      uploaded,
      snapshot,
      actual: snapshot ? huellaDe(data) : undefined,
      sinNadaQueEnviar: tablasVacias(data).concat(tablasBloqueadasPorRol),
    }),
  });
};
