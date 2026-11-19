import { useMemo, useState } from 'react';
import { useAtomValue } from 'jotai';
import { settingsState } from '@states/settings';
import { personsState } from '@states/persons';
import { dbAppSettingsUpdate } from '@services/dexie/settings';
import useCurrentUser from '@hooks/useCurrentUser';
import { abrirConfiguracionInicial } from './abrir';

const useInitialSetup = () => {
  const { isAdmin } = useCurrentUser();

  const settings = useAtomValue(settingsState);
  const persons = useAtomValue(personsState);

  const [currentStep, setCurrentStep] = useState(1);

  // Ver `abrirConfiguracionInicial`: solo para quien acaba de crear la
  // congregación, nunca para quien ya está vinculado ni si ya hay personas.
  const open = useMemo(
    () =>
      abrirConfiguracionInicial({
        congNew: settings.cong_settings.cong_new,
        isAdmin,
        userLocalUid: settings.user_settings.user_local_uid,
        personas: persons.length,
      }),
    [settings, isAdmin, persons]
  );

  const handleClose = async () => {
    await dbAppSettingsUpdate({ 'cong_settings.cong_new': false });
  };

  const handleBackStep = () => setCurrentStep(1);

  const handleMoveStep = () => setCurrentStep(2);

  return { open, handleClose, handleMoveStep, currentStep, handleBackStep };
};

export default useInitialSetup;
