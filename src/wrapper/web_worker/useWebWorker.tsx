import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { useAtomValue, useSetAtom } from 'jotai';
import {
  displaySnackNotification,
  setFirstSyncDone,
  setLastAppDataSync,
} from '@services/states/app';
import { isTest, LANGUAGE_LIST, LAST_SYNC_STORAGE_KEY } from '@constants/index';
import {
  congAccountConnectedState,
  isAppDataSyncingState,
  isOnlineState,
} from '@states/app';
import {
  backupAutoState,
  backupIntervalState,
  JWLangState,
} from '@states/settings';
import { useCurrentUser, useFirebaseAuth } from '@hooks/index';
import { schedulesBuildHistoryList } from '@services/app/schedules';
import { setAssignmentsHistory } from '@services/states/schedules';
import { refreshLocalesResources } from '@services/i18n';
import { getMessageByCode } from '@services/i18n/translation';
import { dbPublicTalkUpdate } from '@services/dexie/public_talk';
import { dbSongUpdate } from '@services/dexie/songs';
import { dbAssignmentUpdate } from '@services/dexie/assignment';
import { sourcesRepararTiposAYF } from '@services/app/sources';
import { dbWeekTypeUpdate } from '@services/dexie/weekType';
import { dbSpeakersCongregationsSetName } from '@services/dexie/speakers_congregations';
import logger from '@services/logger';
import worker from '@services/worker/backupWorker';
import { runAssignmentPushDiffs } from '@services/push/diff';
import { useLiveQuery } from 'dexie-react-hooks';
import appDb from '@db/appDb';
import { processPendingPublisherReports } from '@services/app/pending_publisher_reports';
import { isUnloadAllowed } from '@services/app/unload_guard';
import { isPersonDetailInUse } from '@services/app/sync_pause';

// Marca de la última sincronización COMPLETADA, guardada en el dispositivo.
// Sin esto, al recargar la app el contador volvía a cero y la interfaz no
// podía decir la verdad ("llevas dos días sin sincronizar"): parecía recién
// sincronizada aunque llevara días sin subir nada.
// Se reexporta desde aquí porque media app la importaba de este fichero.
export { LAST_SYNC_STORAGE_KEY };

const readStoredLastSync = () => {
  try {
    return localStorage.getItem(LAST_SYNC_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
};

// Errores del ciclo de sincronización que un token nuevo arregla. El worker no
// sabe pedirse uno por su cuenta (depende de que se lo mande el hilo
// principal), así que antes se quedaba fallando con el token rancio y el
// hermano solo veía un error genérico. Los revocados de verdad
// (DEVICE_REVOKED, SESSION_REVOKED, ACCOUNT_NOT_FOUND) no están aquí: esos no
// se arreglan con un token nuevo.
const TOKEN_RECOVERABLE_ERRORS = [
  'UNAUTHORIZED_ACCESS',
  'LOGIN_FIRST',
  'INPUT_INVALID',
];

// Un solo reintento silencioso por minuto: si el token nuevo tampoco vale, se
// muestra el error en vez de entrar en bucle.
const TOKEN_RETRY_COOLDOWN_MS = 60_000;

const useWebWorker = () => {
  const location = useLocation();

  const { user } = useFirebaseAuth();

  // El manejador de mensajes del worker se registra una sola vez; sin esta
  // referencia se quedaría con el `user` de la primera renderización.
  const userRef = useRef(user);
  userRef.current = user;

  const lastTokenRetryRef = useRef(0);

  // Reconstrucción de tablas derivadas en marcha, si hay alguna.
  //
  // `dataReady` y `Done` pueden llegar casi a la vez: en un ciclo sin nada que
  // subir, el trabajador anuncia la bajada y acto seguido termina. Las dos ramas
  // rehacen las tablas derivadas, y a la vez las dos compararían contra el mismo
  // estado viejo y escribirían las dos — despertando `useLiveQuery` dos veces,
  // que es el parpadeo de pantalla que avisa CLAUDE.md. Así la segunda espera a
  // la primera en vez de duplicarla.
  const rebuildRef = useRef<Promise<void> | null>(null);

  // ...y si mientras corría llegaron datos nuevos, una pasada más al terminar.
  const haceFaltaOtraRef = useRef(false);

  const { isMeetingEditor } = useCurrentUser();

  const isSyncing = useAtomValue(isAppDataSyncingState);
  const setIsAppDataSyncing = useSetAtom(isAppDataSyncingState);

  const isPendingSync = useLiveQuery(async () => {
    const metadata = await appDb.metadata.get(1);
    if (!metadata) return false;
    return Object.values(metadata.metadata).some(
      (table) => table.send_local === true
    );
  }, []);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      // Si la recarga la ha decidido la propia app (aplicar una
      // actualización), no hay que avisar de nada: nadie está cerrando y lo
      // pendiente sigue guardado aquí.
      if (isUnloadAllowed()) return;

      if (isPendingSync || isSyncing) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isPendingSync, isSyncing]);

  const isOnline = useAtomValue(isOnlineState);
  const isConnected = useAtomValue(congAccountConnectedState);
  const backupAuto = useAtomValue(backupAutoState);
  const backupInterval = useAtomValue(backupIntervalState);
  const jwLang = useAtomValue(JWLangState);

  const [lastBackup, setLastBackup] = useState(readStoredLastSync);
  const prevPathRef = useRef('');

  const backupEnabled = isOnline && isConnected && backupAuto;
  const interval = backupInterval * 60 * 1000;

  // Retry any publisher field service reports that couldn't be sent earlier
  // because of a connectivity problem, as soon as we're back online.
  useEffect(() => {
    if (isOnline) {
      processPendingPublisherReports().catch(console.error);
    }
  }, [isOnline]);

  const sourceLang =
    LANGUAGE_LIST.find((record) => record.code.toUpperCase() === jwLang)
      ?.threeLettersCode || 'eng';

  useEffect(() => {
    if (!isTest && window.Worker) {
      // Lo que hay que rehacer cuando llegan datos nuevos: las tablas derivadas
      // —tipos de semana, asignaciones, discursos y canciones— no vienen del
      // servidor, se reconstruyen desde las traducciones.
      //
      // Comparan contenido antes de escribir (`dbReplaceTableIfChanged`), pero
      // eso NO basta para poder lanzarlas dos veces a la vez: las dos leerían el
      // mismo estado viejo, las dos concluirían que hay que escribir y las dos
      // escribirían. De ahí la serialización de abajo.
      const rehacerTablasDerivadas = (): Promise<void> => {
        // Si ya hay una en marcha no se lanza otra en paralelo, pero TAMPOCO se
        // descarta: se apunta que hace falta otra pasada al terminar. Descartarla
        // sin más sería peor que el parpadeo — si la que está corriendo empezó
        // antes de que llegaran estos datos, las tablas derivadas se quedarían
        // con lo viejo hasta la sincronización siguiente.
        if (rebuildRef.current) {
          haceFaltaOtraRef.current = true;
          return rebuildRef.current;
        }

        rebuildRef.current = (async () => {
          try {
            do {
              haceFaltaOtraRef.current = false;

              await refreshLocalesResources();
              await dbWeekTypeUpdate();
              await dbAssignmentUpdate();

              // Una parte de estudiante que llegue convertida en «Análisis
              // con el auditorio» —una importación hecha con una app vieja o
              // con datos malos— se arregla aquí, en este dispositivo, antes de
              // que nadie la vea así. Ver `sourcesRepararTiposAYF`.
              await sourcesRepararTiposAYF();

              await dbPublicTalkUpdate();
              await dbSongUpdate();

              // load assignment history
              const history = schedulesBuildHistoryList();
              setAssignmentsHistory(history);

              await dbSpeakersCongregationsSetName();
            } while (haceFaltaOtraRef.current);
          } finally {
            rebuildRef.current = null;
          }
        })();

        return rebuildRef.current;
      };

      worker.onmessage = async function (event) {
        if (event.data === 'Syncing') {
          setIsAppDataSyncing(true);
        }

        // LA BAJADA YA ESTÁ DENTRO, aunque el ciclo no haya acabado.
        //
        // Solo se atiende en un dispositivo que NUNCA ha completado una
        // sincronización: es la misma condición con la que nace
        // `firstSyncDoneState`, así que en un móvil de uso diario esto no hace
        // absolutamente nada y el ciclo normal se queda igual.
        //
        // Hay que rehacer las tablas derivadas ANTES de quitar el aviso. Si no,
        // se cambiaría «no sé todavía» por un 0 grande y falso —las
        // asignaciones se leen de esas tablas, no de lo que acaba de bajar—, que
        // es justo el hermano cerrando la app creyendo que no le toca nada.
        if (event.data.dataReady) {
          let yaSincronizoAlgunaVez = true;

          try {
            yaSincronizoAlgunaVez =
              (localStorage.getItem(LAST_SYNC_STORAGE_KEY) ?? '').length > 0;
          } catch {
            // Almacenamiento bloqueado: `firstSyncDoneState` ya arranca en
            // `true` en ese caso, o sea que no hay ningún aviso que quitar.
          }

          if (!yaSincronizoAlgunaVez) {
            await rehacerTablasDerivadas();
            setFirstSyncDone();
          }
        }

        if (event.data === 'Done') {
          setIsAppDataSyncing(false);

          // sync complete -> refresh app data
          await rehacerTablasDerivadas();

          // check for new/changed assignments and queue push notification
          runAssignmentPushDiffs().catch(() => {});
        }

        if (event.data.error === 'BACKUP_FAILED') {
          setIsAppDataSyncing(false);
          setLastBackup('error');

          const details = event.data.details ?? '';
          console.error('[sync] BACKUP_FAILED —', details || '(sin detalles)');

          // Token caducado: pedir uno nuevo y reintentar en silencio, sin
          // molestar con un error que se arregla solo.
          const currentUser = userRef.current;
          const canRetryToken =
            TOKEN_RECOVERABLE_ERRORS.includes(details) &&
            currentUser &&
            Date.now() - lastTokenRetryRef.current > TOKEN_RETRY_COOLDOWN_MS;

          if (canRetryToken) {
            lastTokenRetryRef.current = Date.now();

            try {
              const idToken = await currentUser.getIdToken(true);

              if (idToken?.length > 0) {
                worker.postMessage({ field: 'idToken', value: idToken });
                worker.postMessage('startWorker');
                console.log('[sync] token renovado — reintentando el ciclo');
                return;
              }
            } catch (error) {
              console.error('[sync] no se pudo renovar el token:', error);
            }
          }

          // Always show an error so the user knows sync failed.
          // Use the translated message when available, otherwise show raw details.
          const translated =
            details.length > 0 ? getMessageByCode(details) : '';
          const message =
            translated && translated !== details
              ? `(${details}) ${translated}`
              : details || getMessageByCode('error_app_generic-title');

          displaySnackNotification({
            header: getMessageByCode('error_app_generic-title'),
            message,
            severity: 'error',
          });
        }

        if (event.data.lastBackup) {
          setLastBackup(event.data.lastBackup);
          // A partir de aquí este dispositivo YA sabe lo que hay: el panel
          // puede dejar de decir "descargando" y enseñar las cifras de verdad.
          setFirstSyncDone();

          try {
            localStorage.setItem(
              LAST_SYNC_STORAGE_KEY,
              event.data.lastBackup as string
            );
          } catch {
            // Almacenamiento lleno o bloqueado: se pierde solo el contador.
          }
        }
      };
    }
  }, [isMeetingEditor, sourceLang, setIsAppDataSyncing]);

  // Trigger a one-time sync when first entering the persons section so receiving
  // devices always get fresh data before browsing or editing profiles.
  useEffect(() => {
    const prevPath = prevPathRef.current;
    prevPathRef.current = location.pathname;

    const enteringPersons =
      location.pathname.includes('/persons') && !prevPath.includes('/persons');

    if (!enteringPersons || !backupEnabled || !user) return;

    const triggerSync = async () => {
      // Sin forzar, por lo mismo que el ciclo periódico: entrar en Personas no
      // es motivo para ir a la red a por un token que ya tenemos.
      const idToken = await user.getIdToken();
      if (idToken?.length > 0) {
        worker.postMessage({ field: 'idToken', value: idToken });
      }
      worker.postMessage('startWorker');
    };

    triggerSync();
  }, [location.pathname, backupEnabled, user]);

  useEffect(() => {
    // setTimeout que se reprograma solo, en vez de setInterval con un
    // periodo fijo — un setInterval idéntico en todos los dispositivos
    // tiende a alinearse con el tiempo (sobre todo justo después de un
    // despliegue, cuando muchos abren la app casi a la vez), haciendo que
    // toda la congregación sincronice en el mismo instante exacto cada
    // ciclo. Eso es justo el patrón de tráfico "en bloque" que puede verse
    // como sospechoso para sistemas de detección de abuso del lado de
    // Google — y fue parte de lo que pasó hoy. Sumar un margen aleatorio a
    // cada ciclo reparte esos mismos syncs en el tiempo sin cambiar cuánto
    // se sincroniza ni con qué frecuencia en promedio, solo CUÁNDO cae cada
    // vez exactamente.
    const JITTER_RATIO = 0.3; // hasta ±30% del intervalo

    let timer: ReturnType<typeof setTimeout>;

    const scheduleNext = () => {
      const jitter = interval * JITTER_RATIO * (Math.random() * 2 - 1);
      const delay = Math.max(1000, interval + jitter);

      timer = setTimeout(async () => {
        // Only pause the periodic timer on person DETAIL pages (when a person is
        // open for editing) to avoid overwriting unsaved changes. The persons LIST
        // page (/persons exactly) is allowed to sync so other devices receive
        // updates while browsing.
        //
        // La pausa caduca si no hay nadie delante: ver sync_pause. Sin eso, un
        // dispositivo con una ficha abierta olvidada dejaba de sincronizar
        // indefinidamente.
        const onPersonDetail = isPersonDetailInUse(location.pathname);
        if (onPersonDetail) {
          logger.info('app', 'synchronization paused - person detail open');
        } else if (backupEnabled) {
          if (user) {
            // SIN forzar. `getIdToken(true)` va a la red a por un token nuevo
            // ANTES de cada ciclo: en un móvil con mala cobertura eso son
            // segundos de espera cada cinco minutos, y con la congregación
            // entera abriendo la app a la vez es la misma ráfaga de peticiones
            // a Google que ya nos costó un disgusto. Sin forzar, el SDK
            // devuelve el token cacheado y solo va a la red cuando de verdad
            // está por caducar. Forzar se reserva para recuperarse de un error
            // de autenticación, que es donde sí hace falta.
            const idToken = await user.getIdToken();

            if (idToken?.length > 0) {
              worker.postMessage({
                field: 'idToken',
                value: idToken,
              });
            }
          }

          worker.postMessage('startWorker');
        }

        // Also retry pending publisher reports here, not just on the isOnline
        // online/offline transition — a request can fail (timeout, dropped
        // packet) without navigator.onLine ever flipping, so the isOnline
        // effect alone would leave it stuck until the next real disconnect.
        if (isOnline) {
          processPendingPublisherReports().catch(console.error);
        }

        scheduleNext();
      }, delay);
    };

    scheduleNext();

    return () => {
      clearTimeout(timer);
    };
  }, [backupEnabled, interval, user, location, isOnline]);

  useEffect(() => {
    const runCheckLastBackup = setInterval(() => {
      let result: string | number = 0;

      if (lastBackup.length === 0 || lastBackup === 'error') {
        result = lastBackup;
      }

      if (lastBackup.length > 0 && lastBackup !== 'error') {
        const lastDate = new Date(lastBackup).getTime();
        const currentDate = new Date().getTime();

        const msDifference = currentDate - lastDate;
        const resultS = Math.floor(msDifference / 1000);
        const resultM = Math.floor(resultS / 60);

        if (resultS <= 30) {
          result = 'now';
        }

        if (resultS > 30 && resultS < 60) {
          result = 'recently';
        }

        if (resultS >= 60) {
          result = resultM;
        }
      }

      setLastAppDataSync(result);
    }, 1000);

    return () => {
      clearInterval(runCheckLastBackup);
    };
  }, [lastBackup]);

  return {};
};

export default useWebWorker;
