import { useMemo } from 'react';
import { useAtomValue } from 'jotai';
import { useAppTranslation } from '@hooks/index';
import { PersonComponentProps, PersonDataType } from './index.types';
import { schedulesState } from '@states/schedules';
import { ASSIGNMENT_PATH } from '@constants/index';
import {
  assignmentIsFreeText,
  schedulesGetData,
} from '@services/app/schedules';
import {
  congNameState,
  CODisplayNameState,
  COFullnameState,
  displayNameMeetingsEnableState,
  fullnameOptionState,
  JWLangLocaleState,
  JWLangState,
  midweekMeetingLCSpecialPartsAssignedState,
  settingsState,
  userLocalUIDState,
} from '@states/settings';
import { sourcesState } from '@states/sources';
import { LivingAsChristiansType } from '@definition/sources';
import { sourcesLCPartNeedsAssignee } from '@services/app/sources';
import { AssignmentCongregation } from '@definition/schedules';
import { Week } from '@definition/week_type';
import { personsState } from '@states/persons';
import { personGetDisplayName, speakerGetDisplayName } from '@utils/common';
import {
  incomingSpeakersState,
  visitingSpeakersActiveState,
  visitingSpeakersState,
} from '@states/visiting_speakers';
import { speakersCongregationsActiveState } from '@states/speakers_congregations';
import { esReunionEspecial } from '@services/app/reunion_especial';

const usePersonComponent = ({
  week,
  assignment,
  schedule_id,
  dataView,
  showCongregation,
}: PersonComponentProps) => {
  const { t } = useAppTranslation();
  const schedules = useAtomValue(schedulesState);
  const persons = useAtomValue(personsState);
  const displayNameEnabled = useAtomValue(displayNameMeetingsEnableState);
  const fullnameOption = useAtomValue(fullnameOptionState);
  const userUID = useAtomValue(userLocalUIDState);
  const coDisplayName = useAtomValue(CODisplayNameState);
  const coFullname = useAtomValue(COFullnameState);
  const incomingSpeakers = useAtomValue(incomingSpeakersState);
  const visitingSpeakers = useAtomValue(visitingSpeakersState);
  const visitingSpeakersActive = useAtomValue(visitingSpeakersActiveState);
  const settings = useAtomValue(settingsState);
  const congName = useAtomValue(congNameState);
  const congregations = useAtomValue(speakersCongregationsActiveState);
  const sources = useAtomValue(sourcesState);
  const lang = useAtomValue(JWLangState);
  const sourceLocale = useAtomValue(JWLangLocaleState);
  const lcSpecialPartsAssigned = useAtomValue(
    midweekMeetingLCSpecialPartsAssignedState
  );

  const mmAuxCounselorDefaultEnabled = useMemo(() => {
    return (
      settings.cong_settings.midweek_meeting.find(
        (record) => record.type === dataView
      )?.aux_class_counselor_default.enabled.value ?? false
    );
  }, [settings, dataView]);

  const mmAuxCounselorDefault = useMemo(() => {
    return (
      settings.cong_settings.midweek_meeting.find(
        (record) => record.type === dataView
      )?.aux_class_counselor_default.person.value ?? ''
    );
  }, [settings, dataView]);

  const wsConductor = useMemo(() => {
    return (
      settings.cong_settings.weekend_meeting.find(
        (record) => record.type === dataView
      )?.w_study_conductor_default.value ?? ''
    );
  }, [settings, dataView]);

  const personData = useMemo(() => {
    const result: PersonDataType = {
      name: undefined,
      active: undefined,
      female: undefined,
      congregation: undefined,
    };

    const schedule = schedules.find((record) => record.weekOf === week);

    if (!schedule) return result;

    if (!schedule_id) {
      const path = ASSIGNMENT_PATH[assignment];

      const assigned = schedulesGetData(
        schedule,
        path,
        dataView
      ) as AssignmentCongregation;

      // circuit overseer field
      if (
        (assignment === 'MM_CircuitOverseer' ||
          assignment === 'WM_CircuitOverseer') &&
        assigned?.value?.length === 0
      ) {
        return {
          name: displayNameEnabled ? coDisplayName : coFullname,
          female: false,
          active: false,
        };
      }

      // Nombre escrito a mano: se enseña tal cual. Ver `assignmentIsFreeText`.
      if (assignmentIsFreeText(assigned)) {
        return {
          name: assigned.value,
          female: false,
          active: false,
        };
      }

      // talkType is needed for WM_ClosingPrayer fallback logic below
      const talkType = schedule.weekend_meeting?.public_talk_type.find(
        (record) => record.type === dataView
      );

      const person = persons.find(
        (record) => record.person_uid === assigned?.value
      );

      if (person) {
        result.name = personGetDisplayName(
          person,
          displayNameEnabled,
          fullnameOption
        );
        result.female = person.person_data.female.value;
        result.active = assigned.value === userUID;

        if (showCongregation) {
          result.congregation = congName;
        }
      }

      // Fallback: check incomingSpeakers when not found in local persons.
      // Covers visitingSpeaker talk type and cases where talkType is missing
      // or out of sync with the stored speaker UID (e.g. after a talk-type change).
      // Si no aparece ahí (p. ej. su congregación de origen ya se eliminó
      // del circuito), se busca igual en el catálogo completo — un discurso
      // ya programado no debe perder el nombre solo porque la congregación
      // del orador dejó de existir después.
      if (!result.name && assigned?.value?.length > 0) {
        const speaker =
          incomingSpeakers.find(
            (record) => record.person_uid === assigned?.value
          ) ??
          visitingSpeakersActive.find(
            (record) => record.person_uid === assigned?.value
          );

        if (speaker) {
          result.name = speakerGetDisplayName(
            speaker,
            displayNameEnabled,
            fullnameOption
          );
          result.female = false;
          result.active = false;

          if (showCongregation) {
            const speakerCong = congregations.find(
              (c) => c.id === speaker.speaker_data.cong_id
            );
            const congNameVal =
              typeof speakerCong?.cong_data?.cong_name === 'object'
                ? speakerCong.cong_data.cong_name.value
                : speakerCong?.cong_data?.cong_name;
            result.congregation = (congNameVal as string) || undefined;
          }
        }
      }

      // Final fallback: use the denormalized name baked into the assignment.
      // This is what lets schedule viewers (e.g. plain publishers) who don't
      // sync the visiting_speakers table still see visiting speaker names.
      if (!result.name && assigned?.value?.length > 0 && assigned?.name) {
        result.name = assigned.name;
        result.female = false;
        result.active = assigned.value === userUID;
      }

      // La congregación copiada dentro de la asignación, POR SU CUENTA.
      //
      // Al principio esto colgaba de la rama de arriba, y por eso no salía: esa
      // rama exige que la asignación lleve el nombre copiado, y resulta que en
      // la mayoría de las semanas ese campo está VACÍO —se ve en los datos
      // reales: los oradores del catálogo se guardaron con `name: ""`—. Así que
      // la congregación no llegaba a evaluarse nunca.
      //
      // Son dos datos independientes: el nombre puede resolverse por cualquiera
      // de los caminos de arriba (o por ninguno) y la congregación tiene que
      // salir igual, que es justo lo que el publicador no puede deducir por su
      // cuenta. Solo se respeta la que ya se haya resuelto desde el catálogo,
      // que es más fresca.
      if (showCongregation && !result.congregation && assigned?.congregation) {
        result.congregation = assigned.congregation;
      }

      // get default values for some field if blank
      if (
        assignment === 'MM_Chairman_B' &&
        !result?.name &&
        mmAuxCounselorDefaultEnabled
      ) {
        const person = persons.find(
          (record) => record.person_uid === mmAuxCounselorDefault
        );

        if (person) {
          result.name = personGetDisplayName(
            person,
            displayNameEnabled,
            fullnameOption
          );
          result.female = false;
          // Esta rama solo se ejecuta cuando !result?.name, es decir cuando
          // `assigned.value` está vacío (nadie fue asignado explícito) — así
          // que comparar contra `assigned.value` siempre daba false. Hay que
          // comparar contra el uid que de verdad se está mostrando aquí:
          // mmAuxCounselorDefault.
          result.active = mmAuxCounselorDefault === userUID;
        }
      }

      /**
       * «Logros de la organización» y el «Informe del Cuerpo Gobernante»: si no
       * se asigna a nadie, las dirige quien PRESIDE.
       *
       * Antes ese renglón salía en blanco, y un renglón en blanco en el programa
       * no dice «lo lleva el presidente»: dice «falta por decidir». Quien lo lee
       * no puede distinguir las dos cosas.
       *
       * No se guarda nada: se enseña el nombre de quien preside esa semana. Si
       * mañana cambia el presidente, cambia solo. Y en cuanto se enciende el
       * ajuste, esta rama deja de correr — porque entonces sí hay a quién
       * asignar y el hueco vacío vuelve a significar lo que parece.
       */
      if (
        (assignment === 'MM_LCPart1' ||
          assignment === 'MM_LCPart2' ||
          assignment === 'MM_LCPart3') &&
        !result?.name
      ) {
        const source = sources.find((record) => record.weekOf === week);

        const lcPart = source?.midweek_meeting[
          assignment.replace('MM_LCPart', 'lc_part')
        ] as LivingAsChristiansType | undefined;

        const titulo =
          assignment === 'MM_LCPart3'
            ? ((lcPart?.title as unknown as AssignmentCongregation[])?.find(
                (record) => record.type === dataView
              )?.value ?? '')
            : ((lcPart?.title?.override?.find(
                (record) => record.type === dataView
              )?.value ||
                lcPart?.title?.default?.[lang]) ??
              '');

        const necesita = sourcesLCPartNeedsAssignee(
          titulo,
          sourceLocale,
          lcSpecialPartsAssigned
        );

        if (titulo.length > 0 && !necesita) {
          const chairmanAssigned = schedulesGetData(
            schedule,
            ASSIGNMENT_PATH['MM_Chairman_A'],
            dataView
          ) as AssignmentCongregation;

          const person = persons.find(
            (record) => record.person_uid === chairmanAssigned?.value
          );

          if (person) {
            result.name = personGetDisplayName(
              person,
              displayNameEnabled,
              fullnameOption
            );

            result.female = false;
            result.active = chairmanAssigned?.value === userUID;
          }
        }
      }

      if (assignment === 'WM_WTStudy_Conductor' && !result?.name) {
        const person = persons.find(
          (record) => record.person_uid === wsConductor
        );

        if (person) {
          result.name = personGetDisplayName(
            person,
            displayNameEnabled,
            fullnameOption
          );

          result.female = false;
          // Mismo caso que arriba: esta rama solo corre cuando `assigned`
          // está vacío, así que hay que comparar contra el uid que
          // realmente se muestra (wsConductor), no contra assigned.value.
          result.active = wsConductor === userUID;
        }
      }

      // En una reunión especial no hay orador ni superintendente: la oración
      // final es la que está puesta y nada más, aunque quedara un orador
      // guardado de antes. Ver `Week.SPECIAL_MEETING`.
      if (
        assignment === 'WM_ClosingPrayer' &&
        !esReunionEspecial(schedule, dataView)
      ) {
        const speakerPath = ASSIGNMENT_PATH['WM_Speaker_Part1'];
        const speakerAssigned = schedulesGetData(
          schedule,
          speakerPath,
          dataView
        ) as AssignmentCongregation;

        const coPath = ASSIGNMENT_PATH['WM_CircuitOverseer'];
        const coAssigned = schedulesGetData(
          schedule,
          coPath,
          dataView
        ) as AssignmentCongregation;

        const isSpeaker =
          assigned?.value?.length > 0 &&
          assigned?.value === speakerAssigned?.value;

        // Determine if the public-talk speaker is an incoming (visiting) speaker,
        // either by explicit talkType or by UID presence in incomingSpeakers.
        const speakerIsVisiting =
          talkType?.value === 'visitingSpeaker' ||
          incomingSpeakers.some((s) => s.person_uid === speakerAssigned?.value);

        if (isSpeaker && result.name && speakerIsVisiting) {
          result.name = `${result.name} ${t('tr_orWatchtowerStudyReader')}`;
        }

        if (!result?.name) {
          if (!speakerIsVisiting) {
            const person = persons.find(
              (record) => record.person_uid === speakerAssigned?.value
            );

            if (person) {
              result.name = personGetDisplayName(
                person,
                displayNameEnabled,
                fullnameOption
              );

              result.female = false;
              result.active = speakerAssigned?.value === userUID;
            }

            if (!person) {
              const coPerson = persons.find(
                (record) => record.person_uid === coAssigned?.value
              );

              if (coPerson) {
                result.name = personGetDisplayName(
                  coPerson,
                  displayNameEnabled,
                  fullnameOption
                );

                result.female = false;
                result.active = coAssigned?.value === userUID;
              }

              // Solo se asume que la oración final es del superintendente de
              // circuito cuando la semana está realmente marcada como
              // visita del CO — si no, esto se mostraba igual con
              // cualquier semana normal sin discursante ni CO asignados.
              const weekType =
                schedule.weekend_meeting?.week_type.find(
                  (record) => record.type === dataView
                )?.value ??
                schedule.weekend_meeting?.week_type.find(
                  (record) => record.type === 'main'
                )?.value;

              if (
                !coPerson &&
                coAssigned?.value === '' &&
                weekType === Week.CO_VISIT
              ) {
                result.name = displayNameEnabled ? coDisplayName : coFullname;
                result.female = false;
                result.active = false;
              }
            }
          }

          if (speakerIsVisiting) {
            const speaker =
              incomingSpeakers.find(
                (record) => record.person_uid === speakerAssigned?.value
              ) ??
              visitingSpeakersActive.find(
                (record) => record.person_uid === speakerAssigned?.value
              );

            if (speaker) {
              result.name = `${speakerGetDisplayName(
                speaker,
                displayNameEnabled,
                fullnameOption
              )} ${t('tr_orWatchtowerStudyReader')}`;
              result.female = false;
              result.active = false;
            } else if (speakerAssigned?.name) {
              // Fallback to the denormalized name baked into the assignment.
              result.name = `${speakerAssigned.name} ${t('tr_orWatchtowerStudyReader')}`;
              result.female = false;
              result.active = false;
            }
          }
        }
      }
    }

    if (schedule_id) {
      const talkSchedule = schedule.weekend_meeting?.outgoing_talks.find(
        (record) => record.id === schedule_id && !record._deleted
      );

      const person = persons.find(
        (record) => record.person_uid === talkSchedule?.value
      );

      const speaker = visitingSpeakers.find(
        (record) => record.person_uid === talkSchedule?.value
      );

      if (person) {
        result.name = personGetDisplayName(
          person,
          displayNameEnabled,
          fullnameOption
        );

        result.female = person.person_data.female.value;
        result.active = talkSchedule.value === userUID;
      } else if (speaker) {
        result.name = speakerGetDisplayName(
          speaker,
          displayNameEnabled,
          fullnameOption
        );

        result.female = false;
        result.active = talkSchedule.value === userUID;
      } else if (talkSchedule?.personName) {
        // Respaldo: el registro de la persona (o del orador visitante) ya no
        // existe, pero se guardó su nombre al asignar el discurso saliente
        // — sin esto, el discurso se quedaba en blanco para siempre.
        result.name = talkSchedule.personName;
        result.female = false;
        result.active = talkSchedule.value === userUID;
      }
    }

    return result;
  }, [
    dataView,
    assignment,
    schedules,
    week,
    displayNameEnabled,
    fullnameOption,
    persons,
    userUID,
    coDisplayName,
    coFullname,
    wsConductor,
    incomingSpeakers,
    visitingSpeakers,
    visitingSpeakersActive,
    mmAuxCounselorDefaultEnabled,
    mmAuxCounselorDefault,
    schedule_id,
    sources,
    lang,
    sourceLocale,
    lcSpecialPartsAssigned,
    t,
  ]);

  return { personData };
};

export default usePersonComponent;
