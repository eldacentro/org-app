import { Box } from '@mui/material';
import {
  IconClose,
  IconInfo,
  IconTalk,
  IconWatchtowerStudy,
} from '@components/icons';
import {
  useAppTranslation,
  useBreakpoints,
  useCurrentUser,
} from '@hooks/index';
import { AssignmentCode } from '@definition/assignment';
import {
  WEEKEND_FULL,
  WEEKEND_WITH_SPECIAL_TALK,
  WEEKEND_WITH_STANDARD_TALK,
  WEEKEND_WITH_TALKS,
  WEEKEND_WITH_WTSTUDY,
} from '@constants/index';
import { Week } from '@definition/week_type';
import {
  DoubleFieldContainer,
  PrimaryFieldContainer,
  SecondaryFieldContainer,
} from '../shared_styles';
import { EditorContainer } from './index.styles';
import useSiblingAssignments from '../sibling_assignments/useSiblingAssignments';
import usePublicTalkSelector from './public_talk_selector/usePublicTalkSelector';
import usePublicTalkTypeSelector from './public_talk_type_selector/usePublicTalkTypeSelector';
import useWeekendEditor from './useWeekendEditor';
import AssignmentsWeekDelete from '../assignments_week_delete';
import Button from '@components/button';
import Divider from '@components/divider';
import InfoTip from '@components/info_tip';
import EventEditor from '../event_editor';
import Markup from '@components/text_markup';
import MeetingSection from '../meeting_section';
import PersonSelector from '../person_selector';
import PublicTalkSelector from './public_talk_selector';
import PublicTalkTypeSelector from './public_talk_type_selector';
import SiblingAssignment from '../sibling_assignments';
import SongSelector from './song_selector';
import SongSource from '../song_source';
import TalkTitleSolo from './talk_title_solo';
import PublicTalkReplacement from './public_talk_replacement';
import ReunionEspecial from './reunion_especial';
import useReplacementSchedule from './public_talk_replacement/useSchedule';
import Typography from '@components/typography';
import WeekendMeeting from '../weekly_schedules/weekend_meeting';
import WeekTypeSelector from '../week_type_selector';
import WeekNavigator from '@features/meetings/week_navigator';
import usePublicTalkInvitation from './usePublicTalkInvitation';
import PanelInvitacion from '@features/meetings/invitacion_orador/PanelInvitacion';
import { IconMail } from '@components/icons';

const WeekendEditor = () => {
  const { t } = useAppTranslation();

  const { laptopUp } = useBreakpoints();

  const { isPublicTalkCoordinator, isWeekendEditor } = useCurrentUser();

  const { views } = useSiblingAssignments();

  const {
    weekDateLocale,
    weekList,
    handleSelectWeek,
    hasSchedule,
    sinMaterial,
    selectedWeek,
    weekType,
    wtStudyTitle,
    showEventEditor,
    handleTogglePulicTalk,
    openPublicTalk,
    handleToggleWTStudy,
    openWTStudy,
    handleToggleServiceTalk,
    openServiceTalk,
    showSpeaker2,
    handleOpenVisitingSpeakers,
    clearAll,
    handleCloseClearAll,
    handleOpenClearAll,
    autoAssignOpeningPrayer,
    handleCloseSongSelector,
    songSelectorOpen,
    showPartsForGroup,
    dataView,
    speaker1Uid,
    speaker1Name,
    weekendMeetingTime,
  } = useWeekendEditor();

  const reunionEspecial = weekType === Week.SPECIAL_MEETING;

  /**
   * Lo que sustituye al discurso público en la semana de la visita. Vive en el
   * programa, no en la visita: ver `useReplacementSchedule`.
   */
  const { value: replacement, save: saveReplacement } =
    useReplacementSchedule(selectedWeek);

  const { talkType } = usePublicTalkTypeSelector(selectedWeek);

  const { selectedTalk } = usePublicTalkSelector(selectedWeek);

  const { handleGenerate, speakerName, speakerEmail, handleSendEmail } =
    usePublicTalkInvitation(
      selectedWeek,
      weekDateLocale,
      weekendMeetingTime,
      selectedTalk?.talk_number,
      speaker1Uid,
      talkType,
      speaker1Name
    );

  return (
    <EditorContainer>
      {clearAll && (
        <AssignmentsWeekDelete
          open={clearAll}
          meeting="weekend"
          week={selectedWeek}
          onClose={handleCloseClearAll}
        />
      )}

      {songSelectorOpen && (
        <SongSelector onClose={handleCloseSongSelector} week={selectedWeek} />
      )}

      {weekDateLocale.length === 0 && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <IconInfo color="var(--accent-400)" />
          <Typography color="var(--grey-400)">
            {t('tr_infoSecondPlanMidweekMeeting')}
          </Typography>
        </Box>
      )}

      {/* Para una semana recién elegida sin material de JW.org todavía, el
          `sched` se crea de forma asíncrona (ver useWeekendEditor.tsx) — el
          resto de esta sección asume que ya existe, así que se espera a
          `hasSchedule` (es casi instantáneo, es una escritura local). */}
      {weekDateLocale.length > 0 && hasSchedule && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <DoubleFieldContainer
            sx={{ flexDirection: laptopUp ? 'row' : 'column' }}
          >
            <PrimaryFieldContainer>
              <WeekNavigator
                label={weekDateLocale}
                weeks={weekList}
                value={selectedWeek}
                onChange={handleSelectWeek}
              />
            </PrimaryFieldContainer>
            <SecondaryFieldContainer
              sx={{ flexDirection: laptopUp ? 'row' : 'column' }}
            >
              <WeekTypeSelector week={selectedWeek} meeting="weekend" />
            </SecondaryFieldContainer>
          </DoubleFieldContainer>

          {/* «Esta semana todavía no tiene el material».
              El orador y el discurso se cuadran meses antes de que salga el
              cuaderno, así que la semana se puede trabajar igual. Lo que hay
              que decir es qué falta y por qué, que era la otra mitad de la
              queja: el desplegable del discurso no respondía y la pantalla no
              explicaba nada. */}
          {sinMaterial && (
            <InfoTip
              isBig={false}
              color="info"
              text={t(
                'tr_weekendNoSourcesYet',
                'Esta semana todavía no tiene el material de las reuniones. Puedes dejar puestos el orador, el discurso y la congregación; el estudio de La Atalaya y las canciones se completarán solos cuando llegue.'
              )}
            />
          )}

          {showPartsForGroup && weekType !== Week.WATCHTOWER_STUDY && (
            <Divider color="var(--line)" />
          )}

          {showEventEditor && (
            <EventEditor meeting="weekend" week={selectedWeek} />
          )}

          {!showEventEditor && (
            <>
              {showPartsForGroup && weekType !== Week.WATCHTOWER_STUDY && (
                <DoubleFieldContainer
                  sx={{ flexDirection: laptopUp ? 'row' : 'column' }}
                >
                  <PrimaryFieldContainer>
                    {/* La reunión especial trae sus propias canciones dentro
                        del programa retransmitido. */}
                    {autoAssignOpeningPrayer && !reunionEspecial && (
                      <SongSource
                        label={t('tr_openingSong')}
                        meeting="weekend"
                        type="opening"
                        week={selectedWeek}
                        isEdit={isWeekendEditor}
                        dataView={dataView}
                      />
                    )}
                  </PrimaryFieldContainer>
                  <SecondaryFieldContainer
                    sx={{ maxWidth: laptopUp ? '360px' : '100%' }}
                  >
                    <PersonSelector
                      readOnly={!isWeekendEditor}
                      week={selectedWeek}
                      label={
                        reunionEspecial && autoAssignOpeningPrayer
                          ? t(
                              'tr_specialMeetingChairmanPrayer',
                              'Presidencia y oración'
                            )
                          : t('tr_chairman')
                      }
                      type={AssignmentCode.WM_Chairman}
                      assignment="WM_Chairman"
                    />
                  </SecondaryFieldContainer>
                </DoubleFieldContainer>
              )}

              {showPartsForGroup &&
                WEEKEND_FULL.includes(weekType) &&
                !autoAssignOpeningPrayer && (
                  <DoubleFieldContainer
                    sx={{ flexDirection: laptopUp ? 'row' : 'column' }}
                  >
                    <PrimaryFieldContainer>
                      <SongSource
                        label={t('tr_openingSong')}
                        meeting="weekend"
                        type="opening"
                        week={selectedWeek}
                        isEdit={isWeekendEditor}
                        dataView={dataView}
                      />
                    </PrimaryFieldContainer>
                    <SecondaryFieldContainer
                      sx={{ maxWidth: laptopUp ? '360px' : '100%' }}
                    >
                      <PersonSelector
                        readOnly={!isWeekendEditor}
                        week={selectedWeek}
                        label={t('tr_prayer')}
                        type={AssignmentCode.WM_Prayer}
                        assignment="WM_OpeningPrayer"
                      />
                    </SecondaryFieldContainer>
                  </DoubleFieldContainer>
                )}

              {/* REUNIÓN ESPECIAL: presidente (arriba), oración de apertura si
                  no la hace él, cómo se anuncia y a qué hora, y oración final.
                  Nada de discurso ni de La Atalaya: van en el programa. */}
              {showPartsForGroup && reunionEspecial && (
                <>
                  {!autoAssignOpeningPrayer && (
                    <DoubleFieldContainer
                      sx={{ flexDirection: laptopUp ? 'row' : 'column' }}
                    >
                      <PrimaryFieldContainer />
                      <SecondaryFieldContainer
                        sx={{ maxWidth: laptopUp ? '360px' : '100%' }}
                      >
                        <PersonSelector
                          readOnly={!isWeekendEditor}
                          week={selectedWeek}
                          label={t('tr_prayer')}
                          type={AssignmentCode.WM_Prayer}
                          assignment="WM_OpeningPrayer"
                        />
                      </SecondaryFieldContainer>
                    </DoubleFieldContainer>
                  )}

                  <Divider color="var(--line)" />

                  <ReunionEspecial
                    week={selectedWeek}
                    readOnly={!isWeekendEditor}
                  />

                  <Divider color="var(--line)" />

                  <DoubleFieldContainer
                    sx={{ flexDirection: laptopUp ? 'row' : 'column' }}
                  >
                    <PrimaryFieldContainer />
                    <SecondaryFieldContainer
                      sx={{ maxWidth: laptopUp ? '360px' : '100%' }}
                    >
                      <PersonSelector
                        readOnly={!isWeekendEditor}
                        week={selectedWeek}
                        label={t(
                          'tr_specialMeetingClosingPrayer',
                          'Oración final'
                        )}
                        type={AssignmentCode.WM_Prayer}
                        assignment="WM_ClosingPrayer"
                      />
                    </SecondaryFieldContainer>
                  </DoubleFieldContainer>
                </>
              )}

              {showPartsForGroup && WEEKEND_WITH_TALKS.includes(weekType) && (
                <MeetingSection
                  part={t('tr_publicTalk')}
                  color="var(--weekend-meeting)"
                  icon={<IconTalk color="var(--always-white)" />}
                  expanded={openPublicTalk}
                  onToggle={handleTogglePulicTalk}
                  actionButton={
                    speakerName ? (
                      // `semi-white` es la variante que la app tiene para un
                      // botón sobre una superficie de color: blanco traslúcido
                      // con sus tres estados ya resueltos. Este se los pintaba
                      // a mano con rgba congelados —que ignoran los cinco
                      // temas—, un radio propio, su propio tamaño de letra y
                      // un desplazamiento al pasar por encima que no hace
                      // ningún otro botón de la app.
                      <Button
                        variant="semi-white"
                        disableAutoStretch={true}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleGenerate();
                        }}
                        startIcon={<IconMail />}
                        sx={{
                          // En un móvil la franja ya lleva el título y la
                          // flecha de plegar: el icono cede el sitio para que
                          // la etiqueta quepa entera y sin partirse.
                          '& .MuiButton-startIcon': {
                            display: { mobile: 'none', tablet: 'inline-flex' },
                          },
                        }}
                      >
                        {t('tr_publicTalkInvitation')}
                      </Button>
                    ) : undefined
                  }
                >
                  {/* Lo que ha contestado el orador a su invitación. Va aquí
                      arriba, antes de los campos: es lo primero que se quiere
                      saber al abrir la semana, y no se enseña nada mientras no
                      haya invitación que seguir. */}
                  <PanelInvitacion
                    weekOf={selectedWeek}
                    speakerUid={speaker1Uid}
                    speakerEmail={speakerEmail}
                    onEnviarCorreo={handleSendEmail}
                  />

                  {weekType !== Week.CO_VISIT && (
                    <PublicTalkTypeSelector week={selectedWeek} />
                  )}

                  <DoubleFieldContainer
                    sx={{ flexDirection: laptopUp ? 'row' : 'column' }}
                  >
                    <PrimaryFieldContainer>
                      {WEEKEND_WITH_STANDARD_TALK.includes(weekType) && (
                        <PublicTalkSelector
                          week={selectedWeek}
                          showSpeakerCount={talkType === 'visitingSpeaker'}
                          type={talkType}
                          readOnly={!isPublicTalkCoordinator}
                        />
                      )}

                      {WEEKEND_WITH_SPECIAL_TALK.includes(weekType) && (
                        <TalkTitleSolo
                          type="public_talk"
                          week={selectedWeek}
                          readOnly={!isPublicTalkCoordinator}
                        />
                      )}

                      {/* En la semana de la visita, el hueco del discurso
                          público puede llevar otra cosa —hoy, un episodio de
                          una serie de jw.org—. Se decide AQUÍ y no en la página
                          de la visita, que es solo para ancianos y que además
                          guarda en una tabla que solo ellos pueden subir. */}
                      {weekType === Week.CO_VISIT && (
                        <>
                          <PublicTalkReplacement
                            value={replacement}
                            onChange={saveReplacement}
                            readOnly={!isPublicTalkCoordinator}
                          />

                          {/* Con vídeo no hay título que escribir: lo pone el
                              propio episodio. */}
                          {replacement?.kind !== 'video' && (
                            <TalkTitleSolo
                              type="co_public_talk"
                              week={selectedWeek}
                              readOnly={!isPublicTalkCoordinator}
                            />
                          )}
                        </>
                      )}
                    </PrimaryFieldContainer>

                    <SecondaryFieldContainer
                      sx={{ maxWidth: laptopUp ? '360px' : '100%' }}
                    >
                      {/* Con un episodio en este hueco no hay a quién asignar:
                          el vídeo no lo da nadie. El superintendente se sigue
                          poniendo en el discurso de servicio, que es donde
                          habla. */}
                      {replacement?.kind !== 'video' && (
                        <PersonSelector
                          readOnly={!isPublicTalkCoordinator}
                          week={selectedWeek}
                          label={
                            showSpeaker2
                              ? t('tr_firstSpeaker')
                              : weekType === Week.CO_VISIT
                                ? t('tr_circuitOverseer')
                                : t('tr_speaker')
                          }
                          type={
                            weekType === Week.CO_VISIT
                              ? null
                              : AssignmentCode.WM_SpeakerSymposium
                          }
                          assignment={
                            weekType === Week.CO_VISIT
                              ? 'WM_CircuitOverseer'
                              : 'WM_Speaker_Part1'
                          }
                          jwStreamRecording={talkType === 'jwStreamRecording'}
                          visitingSpeaker={
                            weekType === Week.NORMAL &&
                            talkType === 'visitingSpeaker'
                          }
                          circuitOverseer={weekType === Week.CO_VISIT}
                          talk={selectedTalk?.talk_number}
                          helperNode={
                            (weekType === Week.NORMAL ||
                              weekType === Week.PUBLIC_TALK) &&
                            talkType === 'visitingSpeaker' && (
                              <Markup
                                content={t('tr_visitinSpeakerHelpText')}
                                className="label-small-regular"
                                color="var(--grey-350)"
                                anchorClassName="label-small-medium"
                                anchorClick={handleOpenVisitingSpeakers}
                                style={{ padding: '4px 16px 0 16px' }}
                              />
                            )
                          }
                        />
                      )}

                      {showSpeaker2 && (
                        <PersonSelector
                          readOnly={!isPublicTalkCoordinator}
                          week={selectedWeek}
                          label={t('tr_secondSpeaker')}
                          type={AssignmentCode.WM_Speaker}
                          assignment="WM_Speaker_Part2"
                        />
                      )}
                    </SecondaryFieldContainer>
                  </DoubleFieldContainer>
                </MeetingSection>
              )}

              {WEEKEND_WITH_WTSTUDY.includes(weekType) && (
                <MeetingSection
                  part={t('tr_watchtowerStudy')}
                  color="var(--watchtower-study)"
                  icon={<IconWatchtowerStudy color="var(--always-white)" />}
                  expanded={openWTStudy}
                  onToggle={handleToggleWTStudy}
                >
                  {weekType !== Week.WATCHTOWER_STUDY && (
                    <DoubleFieldContainer
                      sx={{ flexDirection: laptopUp ? 'row' : 'column' }}
                    >
                      <PrimaryFieldContainer>
                        <SongSource
                          meeting="weekend"
                          type="middle"
                          week={selectedWeek}
                          dataView={dataView}
                        />
                      </PrimaryFieldContainer>
                      <SecondaryFieldContainer
                        sx={{ maxWidth: laptopUp ? '360px' : '100%' }}
                      />
                    </DoubleFieldContainer>
                  )}

                  <DoubleFieldContainer
                    sx={{
                      flexDirection: laptopUp ? 'row' : 'column',
                      margin: '8px 0',
                    }}
                  >
                    <PrimaryFieldContainer
                      sx={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px',
                      }}
                    >
                      <Typography className="label-small-regular">
                        {t('tr_studyArticle')}
                      </Typography>
                      <Typography className="h4">{wtStudyTitle}</Typography>
                    </PrimaryFieldContainer>
                    <SecondaryFieldContainer
                      sx={{ maxWidth: laptopUp ? '360px' : '100%' }}
                    >
                      <PersonSelector
                        readOnly={!isWeekendEditor}
                        week={selectedWeek}
                        label={t('tr_conductor')}
                        type={AssignmentCode.WM_WTStudyConductor}
                        assignment="WM_WTStudy_Conductor"
                      />

                      {showPartsForGroup && weekType !== Week.CO_VISIT && (
                        <PersonSelector
                          readOnly={!isWeekendEditor}
                          week={selectedWeek}
                          label={t('tr_reader')}
                          type={AssignmentCode.WM_WTStudyReader}
                          assignment="WM_WTStudy_Reader"
                        />
                      )}
                    </SecondaryFieldContainer>
                  </DoubleFieldContainer>
                </MeetingSection>
              )}

              {weekType === Week.CO_VISIT && (
                <MeetingSection
                  part={t('tr_serviceTalk')}
                  color="var(--ministry)"
                  icon={<IconTalk color="var(--always-white)" />}
                  expanded={openServiceTalk}
                  onToggle={handleToggleServiceTalk}
                >
                  <DoubleFieldContainer
                    sx={{ flexDirection: laptopUp ? 'row' : 'column' }}
                  >
                    <PrimaryFieldContainer>
                      <TalkTitleSolo
                        readOnly={!isWeekendEditor}
                        label={t('tr_serviceTalk')}
                        type="co_service_talk"
                        week={selectedWeek}
                      />
                    </PrimaryFieldContainer>
                    <SecondaryFieldContainer
                      sx={{ maxWidth: laptopUp ? '360px' : '100%' }}
                    >
                      <PersonSelector
                        readOnly={!isWeekendEditor}
                        week={selectedWeek}
                        label={t('tr_circuitOverseer')}
                        assignment="WM_CircuitOverseer"
                        circuitOverseer={weekType === Week.CO_VISIT}
                      />
                    </SecondaryFieldContainer>
                  </DoubleFieldContainer>
                </MeetingSection>
              )}

              {showPartsForGroup && WEEKEND_FULL.includes(weekType) && (
                <>
                  <Divider color="var(--line)" />
                  <DoubleFieldContainer
                    sx={{ flexDirection: laptopUp ? 'row' : 'column' }}
                  >
                    <PrimaryFieldContainer>
                      <SongSource
                        label={t('tr_closingSong')}
                        meeting="weekend"
                        type="concluding"
                        week={selectedWeek}
                        dataView={dataView}
                        isEdit={isWeekendEditor && weekType === Week.CO_VISIT}
                      />
                    </PrimaryFieldContainer>
                    <SecondaryFieldContainer
                      sx={{ maxWidth: laptopUp ? '360px' : '100%' }}
                    >
                      <PersonSelector
                        readOnly={!isWeekendEditor}
                        week={selectedWeek}
                        label={t('tr_prayer')}
                        circuitOverseer={weekType === Week.CO_VISIT}
                        type={
                          weekType === Week.CO_VISIT
                            ? undefined
                            : AssignmentCode.WM_Prayer
                        }
                        assignment={
                          weekType === Week.CO_VISIT
                            ? 'WM_CircuitOverseer'
                            : 'WM_ClosingPrayer'
                        }
                      />
                    </SecondaryFieldContainer>
                  </DoubleFieldContainer>
                </>
              )}

              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button
                  variant="secondary"
                  color="red"
                  startIcon={<IconClose />}
                  onClick={handleOpenClearAll}
                >
                  {t('tr_clearAll')}
                </Button>
              </Box>
            </>
          )}

          {views.map((view) => (
            <SiblingAssignment
              key={view.type}
              label={view.label}
              type={view.type}
            >
              <WeekendMeeting
                week={selectedWeek}
                dataView={view.type}
                hideTiming={true}
              />
            </SiblingAssignment>
          ))}
        </Box>
      )}
    </EditorContainer>
  );
};

export default WeekendEditor;
