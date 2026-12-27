/** Идентификатор приложения в Dropbox (App key). Не секрет: вход возможен только с адресов, указанных там же. */
export const DROPBOX_APP_KEY: string = import.meta.env?.VITE_DROPBOX_APP_KEY ?? 'a8rgq01ez3s5f9u'
/** Приложению доступна только своя папка «Приложения/…», остальной Dropbox оно не видит. */
export const SYNC_PATH = '/finance-sync.json'
