import { createContext, useContext } from 'react'

/** Телефон подключён по коду только для просмотра: всё, что меняет данные, на нём не показывается. */
export const Viewer = createContext(false)
export const useViewer = () => useContext(Viewer)
