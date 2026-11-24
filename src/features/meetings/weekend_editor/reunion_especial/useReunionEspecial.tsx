import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAtomValue } from 'jotai';
import { store } from '@states/index';
import { schedulesState } from '@states/schedules';
import {
  hour24FormatState,
  userDataViewState,
  weekendMeetingTimeState,
} from '@states/settings';
import { dbSchedUpdate } from '@services/dexie/schedules';
import {
  horaFinDeSemana,
  horaPropiaFinDeSemana,
  listaFinDeSemana,
  tituloReunionEspecial,
} from '@services/app/reunion_especial';
import { formatDate, generateDateFromTime } from '@utils/date';

/** Lo que se espera desde la última tecla antes de guardar el título. */
const ESPERA_GUARDAR_MS = 800;

/**
 * El título y la hora de la reunión especial de una semana, leídos y guardados
 * en el PROGRAMA de esa semana (`sched`). Ahí y no en el material: el programa
 * se fusiona semana a semana en el servidor por fecha, así que lo que escribe
 * uno no lo pisa otro que sincronice después.
 */
const useReunionEspecial = (week: string) => {
  const schedules = useAtomValue(schedulesState);
  const dataView = useAtomValue(userDataViewState);
  const horaDeSiempre = useAtomValue(weekendMeetingTimeState);
  const hour24 = useAtomValue(hour24FormatState);

  const schedule = useMemo(
    () => schedules.find((record) => record.weekOf === week),
    [schedules, week]
  );

  const tituloGuardado = tituloReunionEspecial(schedule, dataView);
  const horaGuardada = horaFinDeSemana(schedule, dataView, horaDeSiempre);

  const horaPropia = useMemo(
    () => horaPropiaFinDeSemana(schedule, dataView),
    [schedule, dataView]
  );

  const [titulo, setTitulo] = useState(tituloGuardado);

  // El título a medio escribir, con la semana a la que pertenece: si se cambia
  // de semana antes de guardar, se guarda en la suya y no en la nueva.
  const pendiente = useRef<{ week: string; valor: string } | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Lo que llega de fuera (otra semana, otro dispositivo) se enseña, salvo que
  // haya algo a medio escribir: eso no se le borra a nadie de debajo.
  //
  // Lo guardado va recortado, así que si lo que hay en el campo ya es eso
  // mismo (con un espacio al final, por ejemplo), se deja: si no, el espacio
  // desaparecería mientras se escribe y salía «Visita delhermano».
  useEffect(() => {
    if (pendiente.current) return;

    setTitulo((actual) =>
      actual.trim() === tituloGuardado ? actual : tituloGuardado
    );
  }, [tituloGuardado, week]);

  const guardarTitulo = useCallback(
    async (semana: string, valor: string) => {
      // El programa de AHORA, no el de cuando se empezó a escribir.
      const actual = store
        .get(schedulesState)
        .find((record) => record.weekOf === semana);

      if (!actual) return;

      const limpio = valor.trim();

      // Si lo guardado no se entiende (ver `listaFinDeSemana`), se empieza de
      // cero: lo que se escribe aquí es lo que vale desde ahora.
      const lista = structuredClone(
        listaFinDeSemana(actual.weekend_meeting?.special_meeting)
      );

      const registro = lista.find((record) => record?.type === dataView);

      if (registro) {
        if (registro.value === limpio) return;

        registro.value = limpio;
        registro.updatedAt = new Date().toISOString();
      } else {
        if (limpio.length === 0) return;

        lista.push({
          type: dataView,
          value: limpio,
          updatedAt: new Date().toISOString(),
        });
      }

      await dbSchedUpdate(semana, {
        'weekend_meeting.special_meeting': lista,
      });
    },
    [dataView]
  );

  const guardarPendiente = useCallback(() => {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = null;

    const p = pendiente.current;
    pendiente.current = null;

    if (p) guardarTitulo(p.week, p.valor).catch(console.error);
  }, [guardarTitulo]);

  const handleTituloChange = (valor: string) => {
    setTitulo(valor);

    pendiente.current = { week, valor };

    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(guardarPendiente, ESPERA_GUARDAR_MS);
  };

  // Al cambiar de semana o salir del editor, lo escrito se guarda en su semana.
  useEffect(() => () => guardarPendiente(), [week, guardarPendiente]);

  const guardarHora = useCallback(
    async (hora: string) => {
      const actual = store
        .get(schedulesState)
        .find((record) => record.weekOf === week);

      if (!actual) return;

      const lista = structuredClone(
        listaFinDeSemana(actual.weekend_meeting?.start_time)
      );

      const registro = lista.find((record) => record?.type === dataView);

      if (registro) {
        if (registro.value === hora) return;

        registro.value = hora;
        registro.updatedAt = new Date().toISOString();
      } else {
        // Sin hora propia todavía, elegir la de siempre no es un cambio.
        if (hora.length === 0 || hora === horaDeSiempre) return;

        lista.push({
          type: dataView,
          value: hora,
          updatedAt: new Date().toISOString(),
        });
      }

      await dbSchedUpdate(week, { 'weekend_meeting.start_time': lista });
    },
    [week, dataView, horaDeSiempre]
  );

  const handleHoraChange = (value: Date | null) => {
    // «Borrar» en el reloj: vuelve a la hora de siempre.
    if (!value) {
      guardarHora('').catch(console.error);
      return;
    }

    if (Number.isNaN(value.getTime())) return;

    guardarHora(formatDate(value, 'HH:mm')).catch(console.error);
  };

  /** Vuelve a la hora de Ajustes. */
  const handleHoraDeSiempre = () => {
    guardarHora('').catch(console.error);
  };

  const hora = useMemo(
    () => generateDateFromTime(horaGuardada),
    [horaGuardada]
  );

  return {
    titulo,
    handleTituloChange,
    handleTituloBlur: guardarPendiente,
    hora,
    hour24,
    horaDeSiempre,
    tieneHoraPropia: horaPropia.length > 0 && horaPropia !== horaDeSiempre,
    handleHoraChange,
    handleHoraDeSiempre,
  };
};

export default useReunionEspecial;
