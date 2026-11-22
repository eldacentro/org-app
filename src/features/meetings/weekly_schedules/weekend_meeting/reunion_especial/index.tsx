import { Stack } from '@mui/material';
import { IconTalk } from '@components/icons';
import { useAppTranslation, useBreakpoints } from '@hooks/index';
import { WeekendMeetingTimingsType } from '@definition/schedules';
import {
  DoubleFieldContainer,
  PrimaryFieldContainer,
  SecondaryFieldContainer,
} from '../../shared_styles';
import Divider from '@components/divider';
import MeetingSection from '@features/meetings/meeting_section';
import PartTiming from '../../part_timing';
import PersonComponent from '../../person_component';
import Typography from '@components/typography';

/**
 * El programa retransmitido de una reunión especial, como se anuncia:
 *
 *     18:05  Reunión especial
 *            «Visita del hermano … representante de la central mundial»
 *                                                   Oración: …
 *
 * El presidente y la oración de apertura van en la tarjeta de arriba, como
 * siempre. Ver `Week.SPECIAL_MEETING`.
 */
const ReunionEspecialPrograma = ({
  week,
  dataView,
  titulo,
  timings,
}: {
  week: string;
  dataView: string;
  titulo: string;
  timings?: WeekendMeetingTimingsType;
}) => {
  const { t } = useAppTranslation();

  const { laptopUp } = useBreakpoints();

  const nombre = t('tr_specialMeetingWeek', 'Reunión especial');

  return (
    <MeetingSection
      part={nombre}
      color="var(--weekend-meeting)"
      icon={<IconTalk color="var(--always-white)" />}
      alwaysExpanded
    >
      <Stack spacing="8px" divider={<Divider color="var(--grey-200)" />}>
        <DoubleFieldContainer
          sx={{ flexDirection: laptopUp ? 'row' : 'column' }}
        >
          <PrimaryFieldContainer>
            <Stack spacing="4px" padding="2px 0px">
              <Stack spacing="8px" direction="row" alignItems="center">
                {timings?.special_meeting && (
                  <PartTiming time={timings.special_meeting} />
                )}
                <Typography className="h4" color="var(--weekend-meeting)">
                  {nombre}
                </Typography>
              </Stack>
              {titulo && (
                <Typography sx={{ marginLeft: '4px !important' }}>
                  «{titulo}»
                </Typography>
              )}
            </Stack>
          </PrimaryFieldContainer>
          <SecondaryFieldContainer
            sx={{ maxWidth: laptopUp ? '360px' : '100%' }}
          />
        </DoubleFieldContainer>

        <DoubleFieldContainer
          sx={{ flexDirection: laptopUp ? 'row' : 'column' }}
        >
          {laptopUp && <PrimaryFieldContainer />}
          <SecondaryFieldContainer
            sx={{ maxWidth: laptopUp ? '360px' : '100%' }}
          >
            <PersonComponent
              label={`${t('tr_prayer')}:`}
              week={week}
              assignment="WM_ClosingPrayer"
              dataView={dataView}
              color="var(--weekend-meeting)"
            />
          </SecondaryFieldContainer>
        </DoubleFieldContainer>
      </Stack>
    </MeetingSection>
  );
};

export default ReunionEspecialPrograma;
