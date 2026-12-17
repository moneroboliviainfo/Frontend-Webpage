/**
 * The SIN's identity document types, as SIAT numbers them.
 *
 * A fixed list, not an endpoint: the web has no way to read the SIN's
 * catalogues (`/catalogos` and `POST /codigos/verificar-nit` are staff-only —
 * ADMIN, SUPERVISOR, MANAGER, CASHIER — so a customer or guest token is
 * refused). These five codes are stable and are what `billing
 * .codigoTipoDocumentoIdentidad` expects.
 */
export interface TipoDocumentoIdentidad {
  codigo: number;
  sigla: string;
  nombre: string;
}

export const TIPOS_DOCUMENTO_IDENTIDAD: TipoDocumentoIdentidad[] = [
  { codigo: 1, sigla: 'CI', nombre: 'Cédula de identidad' },
  { codigo: 5, sigla: 'NIT', nombre: 'NIT' },
  { codigo: 2, sigla: 'CEX', nombre: 'Carnet de extranjería' },
  { codigo: 3, sigla: 'PAS', nombre: 'Pasaporte' },
  { codigo: 4, sigla: 'OD', nombre: 'Otro documento' },
];

/** CI, the one almost every sale uses — and the sensible default. */
export const CODIGO_CI = 1;

/** NIT, the only type where a company name belongs on the invoice. */
export const CODIGO_NIT = 5;

/**
 * The complement only exists for a Bolivian CI: it is the one- or two-letter
 * suffix the SIN adds to repeated numbers. Asking for it alongside a passport
 * would be meaningless.
 */
export const aceptaComplemento = (codigo: number): boolean =>
  codigo === CODIGO_CI;

/** What to call the number field for a given document type. */
export const etiquetaNumeroDocumento = (codigo: number): string =>
  TIPOS_DOCUMENTO_IDENTIDAD.find((t) => t.codigo === codigo)?.sigla ??
  'Documento';
