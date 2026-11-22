import { Stack } from '@mui/material';
import { useAppTranslation, useBreakpoints } from '@hooks/index';
import {
  DoubleFieldContainer,
  PrimaryFieldContainer,
  SecondaryFieldContainer,
} from '@features/meetings/shared_styles';
import Button from '@components/button';
import TextField from '@components/textfield';
import TimePicker from '@components/time_picker';
import Typography from '@components/typography';
import useReunionEspecial from './useReunionEspecial';

/**
 * Lo propio de una reunión especial: cómo se anuncia y a qué hora empieza esa
 * semana. El presidente y las oraciones van con los demás selectores de
 * persona del editor. Ver `Week.SPECIAL_MEETING`.
 */
const ReunionEspecial = ({
  week,
  readOnly,
}: {
  week: string;
  readOnly: boolean;
}) => {
  const { t } = useAppTranslation();

  const { laptopUp } = useBreakpoints();

  const {
    titulo,
    handleTituloChange,
    handleTituloBlur,
    hora,
    hour24,
    horaDeSiempre,
    tieneHoraPropia,
    handleHoraChange,
    handleHoraDeSiempre,
  } = useReunionEspecial(week);

  return (
    <DoubleFieldContainer sx={{ flexDirection: laptopUp ? 'row' : 'column' }}>
      <PrimaryFieldContainer>
        <Stack spacing="8px">
          <TextField
            sx={{ width: '100%' }}
            label={t('tr_specialMeetingTitle', 'Título de la reunión especial')}
            value={titulo}
            multiline
            onChange={(e) => handleTituloChange(e.target.value)}
            onBlur={handleTituloBlur}
            slotProps={{ input: { readOnly } }}
          />
          <Typography className="body-small-regular" color="var(--grey-400)">
            {t(
              'tr_specialMeetingTitleDesc',
              'Tal como se anuncia. Por ejemplo: «Visita del hermano … representante de la central mundial». El discurso público y el Estudio de La Atalaya van dentro del programa, así que esta semana no se asignan.'
            )}
          </Typography>
        </Stack>
      </PrimaryFieldContainer>

      <SecondaryFieldContainer sx={{ maxWidth: laptopUp ? '360px' : '100%' }}>
        <Stack spacing="8px">
          <TimePicker
            label={t('tr_specialMeetingStartTime', 'Hora de empezar')}
            ampm={!hour24}
            value={hora}
            onChange={handleHoraChange}
            readOnly={readOnly}
          />
          {tieneHoraPropia && !readOnly && (
            <Button
              variant="small"
              onClick={handleHoraDeSiempre}
              sx={{ alignSelf: 'flex-start' }}
            >
              {t('tr_specialMeetingUsualTime', {
                defaultValue: 'Volver a la hora de siempre ({{ time }})',
                time: horaDeSiempre,
              })}
            </Button>
          )}
        </Stack>
      </SecondaryFieldContainer>
    </DoubleFieldContainer>
  );
};

export default ReunionEspecial;
