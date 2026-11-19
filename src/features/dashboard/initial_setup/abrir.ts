/**
 * ¿Se enseña la «Configuración inicial de Elda Centro»?
 *
 * Solo para quien acaba de CREAR la congregación: la marca `cong_new` y,
 * además, que de verdad no haya nada todavía.
 *
 * La marca sola no basta. En una base recién creada (un móvil al que se le ha
 * borrado el almacenamiento, una recuperación de la base) empieza puesta, y
 * esta pantalla —que crea una persona nueva y le vincula la cuenta— le salió al
 * secretario de Elda Centro el 18 de noviembre de 2026: su cuenta acabó
 * vinculada a una persona que no existía y la app dejó de reconocer sus
 * asignaciones. Quien ya está vinculado a una persona, o una congregación que
 * ya tiene personas, no la ven nunca.
 */
export const abrirConfiguracionInicial = ({
  congNew,
  isAdmin,
  userLocalUid,
  personas,
}: {
  congNew: boolean | undefined;
  isAdmin: boolean;
  userLocalUid: string | undefined;
  personas: number;
}) =>
  Boolean(congNew) &&
  isAdmin &&
  (userLocalUid ?? '').length === 0 &&
  personas === 0;
