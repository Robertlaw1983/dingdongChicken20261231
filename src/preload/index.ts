// preload：用 contextBridge 暴露最小安全 API
import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppSettings,
  BridgeEvent,
  ImportPetPayload,
  ImportPetResult,
  PetAssetInfo,
  PetNoticeItem,
  PetRuntime,
  PetState,
  WorkBuddyStatus,
} from '../shared/types'
import { IPC } from '../shared/types'

export interface PetApi {
  getRuntime: (petId?: string | null) => Promise<PetRuntime>
  getSettings: () => Promise<AppSettings>
  setSettings: (next: AppSettings) => Promise<{ ok: boolean }>
  listPets: () => Promise<PetAssetInfo[]>
  switchPet: (id: string) => Promise<PetRuntime | null>
  readImageFile: (filePath: string) => Promise<string>
  importPet: (payload: ImportPetPayload) => Promise<ImportPetResult>
  setModalSize: (open: boolean) => Promise<void>
  setState: (state: PetState) => Promise<{ ok: boolean }>
  openWorkBuddy: () => Promise<{ ok: boolean; error?: string }>
  getWorkBuddyStatus: () => Promise<WorkBuddyStatus>
  getNoticePath: () => Promise<string>
  writeTestNotice: () => Promise<string>
  onNotice: (cb: (items: PetNoticeItem[]) => void) => () => void
  showExternalBubble: (text: string) => Promise<void>
  hideExternalBubble: () => Promise<void>
  onBubbleText: (cb: (text: string) => void) => () => void
  onState: (cb: (e: BridgeEvent) => void) => () => void
  onRuntime: (cb: (runtime: PetRuntime) => void) => () => void
  onImportFile: (cb: (filePath: string) => void) => () => void
  dragMove: (x: number, y: number) => void
  dragEnd: (x: number, y: number) => void
  quit: () => void
}

const api: PetApi = {
  getRuntime: (petId) => ipcRenderer.invoke('dpet:get-runtime', petId ?? null),
  getSettings: () => ipcRenderer.invoke(IPC.GET_SETTINGS),
  setSettings: (next) => ipcRenderer.invoke(IPC.SET_SETTINGS, next),
  listPets: () => ipcRenderer.invoke(IPC.LIST_PETS),
  switchPet: (id) => ipcRenderer.invoke(IPC.SWITCH_PET, id),
  readImageFile: (filePath) => ipcRenderer.invoke(IPC.READ_IMAGE, filePath),
  importPet: (payload) => ipcRenderer.invoke(IPC.IMPORT_PET, payload),
  setModalSize: (open) => ipcRenderer.invoke(IPC.MODAL_SIZE, open),
  setState: (state) => ipcRenderer.invoke(IPC.SET_STATE, state),
  openWorkBuddy: () => ipcRenderer.invoke(IPC.OPEN_WORKBUDDY),
  getWorkBuddyStatus: () => ipcRenderer.invoke(IPC.WB_STATUS),
  getNoticePath: () => ipcRenderer.invoke(IPC.GET_NOTICE_PATH),
  writeTestNotice: () => ipcRenderer.invoke(IPC.WRITE_TEST_NOTICE),
  onNotice: (cb) => {
    const listener = (_e: unknown, items: PetNoticeItem[]) => cb(items)
    ipcRenderer.on(IPC.NOTICE_EVENT, listener)
    return () => ipcRenderer.removeListener(IPC.NOTICE_EVENT, listener)
  },
  showExternalBubble: (text) => ipcRenderer.invoke(IPC.BUBBLE_SHOW, text),
  hideExternalBubble: () => ipcRenderer.invoke(IPC.BUBBLE_HIDE),
  onBubbleText: (cb) => {
    const listener = (_e: unknown, text: string) => cb(text)
    ipcRenderer.on(IPC.BUBBLE_TEXT_EVENT, listener)
    return () => ipcRenderer.removeListener(IPC.BUBBLE_TEXT_EVENT, listener)
  },
  onState: (cb) => {
    const listener = (_e: unknown, event: BridgeEvent) => cb(event)
    ipcRenderer.on('dpet:state', listener)
    return () => ipcRenderer.removeListener('dpet:state', listener)
  },
  onRuntime: (cb) => {
    const listener = (_e: unknown, runtime: PetRuntime) => cb(runtime)
    ipcRenderer.on(IPC.RUNTIME_EVENT, listener)
    return () => ipcRenderer.removeListener(IPC.RUNTIME_EVENT, listener)
  },
  onImportFile: (cb) => {
    const listener = (_e: unknown, filePath: string) => cb(filePath)
    ipcRenderer.on(IPC.IMPORT_FILE_EVENT, listener)
    return () => ipcRenderer.removeListener(IPC.IMPORT_FILE_EVENT, listener)
  },
  dragMove: (x, y) => { void ipcRenderer.invoke('dpet:drag-move', x, y) },
  dragEnd: (x, y) => { void ipcRenderer.invoke('dpet:drag-end', x, y) },
  quit: () => { void ipcRenderer.invoke('dpet:quit') },
}

contextBridge.exposeInMainWorld('petApi', api)

declare global {
  interface Window { petApi: PetApi }
}
