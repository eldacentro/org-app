import { Stack } from '@mui/material';
import { IconWavingHand } from '@components/icons';
import { Week } from '@definition/week_type';
import { WEEKEND_WITH_WTSTUDY } from '@constants/index';
import {
  DoubleFieldContainer,
  PlainCard,
  PrimaryFieldContainer,
  SecondaryFieldContainer,
} from '../shared_styles';
import { useAppTranslation, useBreakpoints } from '@hooks/index';
import { WeekendMeetingProps } from './index.types';
import useWeekendMeeting from './useWeekendMeeting';
import AssignmentBadge from '../assignment_badge';
import Badge from '@components/badge';
import PartTiming from '../part_timing';
import PersonComponent from '../person_component';
import SongSource from '@features/meetings/song_source';
import Typography from '@components/typography';
import ServiceTalk from './service_talk';
import PublicTalk from './public_talk';
import WatchtowerStudy from './watchtower_study';
import ReunionEspecialPrograma from './reunion_especial';

const WeekendMeeting = (props: WeekendMeetingProps) => {
  const { t } = useAppTranslation();

  const { laptopUp, tabletUp } = useBreakpoints();

  const {
    week,
    myAssignmentsTotal,
    noMeetingInfo,
    openingPrayerAuto,
    partTimings,
    weekType,
    showChairman,
    tituloEspecial,
  } = useWeekendMeeting(props);

  const reunionEspecial = weekType === Week.SPECIAL_MEETING;

  // Una semana normal no lleva etiqueta de tipo de semana: sin esto quedaría
  // una fila vacía metiendo aire donde no hay nada que decir.
  const hayEtiquetas = weekType !== Week.NORMAL || !!myAssignmentsTotal;

  return (
    <Stack spacing="16px">
      {/* El tipo de semana y "tienes N asignaciones" son etiquetas de la
          semana entera, no parte del programa: van sueltas arriba. */}
      {hayEtiquetas && (
        <PrimaryFieldContainer
          sx={{
            display: 'flex',
            alignItems: tabletUp ? 'center' : 'unset',
            gap: tabletUp ? '16px' : '4px',
            flexDirection: tabletUp ? 'row' : 'column',
          }}
        >
          {weekType === Week.CO_VISIT && (
            <Badge
              text={t('tr_circuitOverseerWeek')}
              color="accent"
              size="medium"
              multiLine
              filled={false}
              icon={<IconWavingHand />}
              sx={{ width: 'fit-content' }}
            />
          )}

          {weekType === Week.ASSEMBLY && (
            <Badge
              text={t('tr_assemblyWeek')}
              color="accent"
              size="medium"
              multiLine
              filled={false}
              sx={{ width: 'fit-content' }}
            />
          )}

          {weekType === Week.CONVENTION && (
            <Badge
              text={t('tr_conventionWeek')}
              color="accent"
              size="medium"
              multiLine
              filled={false}
              sx={{ width: 'fit-content' }}
            />
          )}

          {weekType === Week.MEMORIAL && (
            <Badge
              text={t('tr_memorialWeek')}
              color="accent"
              size="medium"
              multiLine
              filled={false}
              sx={{ width: 'fit-content' }}
            />
          )}

          {reunionEspecial && (
            <Badge
              text={t('tr_specialMeetingWeek', 'Reunión especial')}
              color="accent"
              size="medium"
              multiLine
              filled={false}
              sx={{ width: 'fit-content' }}
            />
          )}

          {weekType === Week.NO_MEETING && (
            <Badge
              text={t('tr_noMeetingWeek')}
              color="grey"
              size="medium"
              multiLine
              filled={false}
              sx={{ width: 'fit-content' }}
            />
          )}

          {myAssignmentsTotal && <AssignmentBadge count={myAssignmentsTotal} />}
        </PrimaryFieldContainer>
      )}

      {noMeetingInfo.value && <Typography>{noMeetingInfo.event}</Typography>}

      {!noMeetingInfo.value && (
        <>
          {showChairman && (
            <>
              {/* La apertura: quién dirige y con qué se empieza. Ver `PlainCard`. */}
              <PlainCard>
                <DoubleFieldContainer
                  sx={{ flexDirection: laptopUp ? 'row' : 'column' }}
                >
                  {/* La columna izquierda solo existe para alinear con las filas que
                  sí llevan hora y canción. En móvil no hay dos columnas, así
                  que vacía solo mete un hueco encima del nombre. */}
                  {laptopUp && <PrimaryFieldContainer />}

                  <SecondaryFieldContainer
                    sx={{ maxWidth: laptopUp ? '360px' : '100%' }}
                  >
                    <PersonComponent
                      label={`${
                        reunionEspecial && openingPrayerAuto
                          ? t(
                              'tr_specialMeetingChairmanPrayer',
                              'Presidencia y oración'
                            )
                          : t('tr_chairman')
                      }:`}
                      week={week}
                      assignment="WM_Chairman"
                      dataView={props.dataView}
                      color="var(--weekend-meeting)"
                    />
                  </SecondaryFieldContainer>
                </DoubleFieldContainer>

                <DoubleFieldContainer
                  sx={{ flexDirection: laptopUp ? 'row' : 'column' }}
                >
                  <PrimaryFieldContainer>
                    {partTimings?.pgm_start && (
                      <PartTiming time={partTimings.pgm_start} />
                    )}

                    {!reunionEspecial && (
                      <SongSource
                        meeting="weekend"
                        week={week}
                        type="opening"
                        dataView={props.dataView}
                      />
                    )}
                  </PrimaryFieldContainer>
                  <SecondaryFieldContainer
                    sx={{ maxWidth: laptopUp ? '360px' : '100%' }}
                  >
                    {!openingPrayerAuto && (
                      <PersonComponent
                        label={`${t('tr_prayer')}:`}
                        week={week}
                        assignment="WM_OpeningPrayer"
                        dataView={props.dataView}
                        color="var(--weekend-meeting)"
                      />
                    )}
                  </SecondaryFieldContainer>
                </DoubleFieldContainer>
              </PlainCard>

              {reunionEspecial ? (
                <ReunionEspecialPrograma
                  week={week}
                  dataView={props.dataView}
                  titulo={tituloEspecial}
                  timings={partTimings}
                />
              ) : (
                <PublicTalk
                  week={week}
                  week_type={weekType}
                  timings={partTimings}
                  dataView={props.dataView}
                />
              )}
            </>
          )}

          {WEEKEND_WITH_WTSTUDY.includes(weekType) && (
            <WatchtowerStudy
              week={week}
              timings={partTimings}
              dataView={props.dataView}
            />
          )}

          {weekType === Week.CO_VISIT && (
            <ServiceTalk
              week={week}
              timings={partTimings}
              dataView={props.dataView}
            />
          )}
        </>
      )}
    </Stack>
  );
};

export default WeekendMeeting;
