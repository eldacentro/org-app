import { useCallback, useEffect } from 'react';
import { useAtomValue } from 'jotai';
import { isTest, STORAGE_KEY } from '@constants/index';
import { isAppLoadState } from '@states/app';
import { sourcesJWAutoImportState } from '@states/settings';
import { apiFetchSources } from '@services/api/sources';
import { sourcesImportJW } from '@services/app/sources';
import { conLimite } from '@utils/con_limite';
import useInternetChecker from '@hooks/useInternetChecker';
import useCurrentUser from '@hooks/useCurrentUser';

/**
 * Margen antes de importar sola.
 *
 * Al abrir una app que llevaba tiempo cerrada arranca primero la versión vieja
 * que tenía guardada, y la nueva toma el mando unos segundos después. Antes la
 * importación saltaba nada más arrancar, o sea con el código viejo, y lo que
 * escribía le llegaba a toda la congregación. Es la explicación más probable de
 * que el 18 de noviembre de 2026 la reunión del 23 de diciembre apareciera con
 * sus partes de estudiante como «Análisis con el auditorio»: la app de antes
 * del 7 de octubre no reconoce la redacción nueva de esas partes.
 */
const ESPERA_ANTES_DE_IMPORTAR_MS = 45_000;

/** El service worker que mandaba cuando se abrió esta pantalla. */
const controladorAlAbrir =
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator
    ? navigator.serviceWorker.controller
    : null;

/**
 * ¿Hay una versión de la app más nueva que la que corre en esta pantalla?
 *
 * Solo dice que sí con pruebas: una versión nueva instalándose o esperando, o
 * que otra haya tomado ya el mando. Si no se puede comprobar, dice que no:
 * mejor importar que dejar sin importación automática a un móvil donde la
 * comprobación falla siempre.
 */
const hayVersionMasNueva = async () => {
  if (!('serviceWorker' in navigator)) return false;

  const cambioDeMando = () =>
    controladorAlAbrir !== null &&
    navigator.serviceWorker.controller !== controladorAlAbrir;

  if (cambioDeMando()) return true;

  try {
    const registration = await navigator.serviceWorker.getRegistration();

    if (!registration) return false;

    await conLimite(registration.update(), 8000, 'buscar versión nueva');

    // El navegador tarda un momento en poner la versión nueva en
    // `installing` después de que `update()` haya terminado.
    await new Promise((resolve) => setTimeout(resolve, 2500));

    return (
      Boolean(registration.installing || registration.waiting) ||
      cambioDeMando()
    );
  } catch {
    return cambioDeMando();
  }
};

const JWAutoImport = () => {
  const { isNavigatorOnline } = useInternetChecker();

  const { isMeetingEditor } = useCurrentUser();

  const isAppLoad = useAtomValue(isAppLoadState);
  const isAutoImportEnabled = useAtomValue(sourcesJWAutoImportState);

  const handleJWAutoImport = useCallback(async () => {
    const { data, status } = await apiFetchSources();
    if (status === 200 && data?.length) {
      await sourcesImportJW(data);
    }
  }, []);

  useEffect(() => {
    if (isAppLoad || !isNavigatorOnline) return;

    if (isTest) return;

    if (!isMeetingEditor || !isAutoImportEnabled) return;

    const now = new Date().toISOString();
    const nextSync = localStorage.getItem(STORAGE_KEY.source_import);

    if (nextSync && nextSync > now) return;

    let cancelado = false;

    const timer = setTimeout(async () => {
      // Si viene una versión nueva, la app se va a recargar con ella, y será
      // esa la que importe. Esta no toca nada.
      if (await hayVersionMasNueva()) return;

      if (cancelado) return;

      handleJWAutoImport().catch(console.error);
    }, ESPERA_ANTES_DE_IMPORTAR_MS);

    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  }, [
    handleJWAutoImport,
    isAppLoad,
    isAutoImportEnabled,
    isNavigatorOnline,
    isMeetingEditor,
  ]);

  return <></>;
};

export default JWAutoImport;
