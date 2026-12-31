"use strict";
const electron = require("electron");
const IPC = {
  GET_SETTINGS: "dpet:get-settings",
  SET_SETTINGS: "dpet:set-settings",
  LIST_PETS: "dpet:list-pets",
  IMPORT_PET: "dpet:import-pet",
  SET_STATE: "dpet:set-state",
  READ_IMAGE: "dpet:read-image",
  SWITCH_PET: "dpet:switch-pet",
  MODAL_SIZE: "dpet:modal-size",
  RUNTIME_EVENT: "dpet:runtime",
  IMPORT_FILE_EVENT: "dpet:import-file",
  OPEN_WORKBUDDY: "dpet:open-workbuddy",
  WB_STATUS: "dpet:wb-status",
  BUBBLE_SHOW: "dpet:bubble-show",
  // 渲染层 → 主进程：显示外部气泡
  BUBBLE_HIDE: "dpet:bubble-hide",
  // 渲染层 → 主进程：隐藏外部气泡
  BUBBLE_TEXT_EVENT: "dpet:bubble-text",
  // 主进程 → 气泡窗口：文案
  NOTICE_EVENT: "dpet:notice",
  // 主进程 → 渲染层：连接器/自动化通知
  GET_NOTICE_PATH: "dpet:get-notice-path",
  // 通知文件路径（便于自动化写入）
  WRITE_TEST_NOTICE: "dpet:write-test-notice"
};
const api = {
  getRuntime: (petId) => electron.ipcRenderer.invoke("dpet:get-runtime", petId ?? null),
  getSettings: () => electron.ipcRenderer.invoke(IPC.GET_SETTINGS),
  setSettings: (next) => electron.ipcRenderer.invoke(IPC.SET_SETTINGS, next),
  listPets: () => electron.ipcRenderer.invoke(IPC.LIST_PETS),
  switchPet: (id) => electron.ipcRenderer.invoke(IPC.SWITCH_PET, id),
  readImageFile: (filePath) => electron.ipcRenderer.invoke(IPC.READ_IMAGE, filePath),
  importPet: (payload) => electron.ipcRenderer.invoke(IPC.IMPORT_PET, payload),
  setModalSize: (open) => electron.ipcRenderer.invoke(IPC.MODAL_SIZE, open),
  setState: (state) => electron.ipcRenderer.invoke(IPC.SET_STATE, state),
  openWorkBuddy: () => electron.ipcRenderer.invoke(IPC.OPEN_WORKBUDDY),
  getWorkBuddyStatus: () => electron.ipcRenderer.invoke(IPC.WB_STATUS),
  getNoticePath: () => electron.ipcRenderer.invoke(IPC.GET_NOTICE_PATH),
  writeTestNotice: () => electron.ipcRenderer.invoke(IPC.WRITE_TEST_NOTICE),
  onNotice: (cb) => {
    const listener = (_e, items) => cb(items);
    electron.ipcRenderer.on(IPC.NOTICE_EVENT, listener);
    return () => electron.ipcRenderer.removeListener(IPC.NOTICE_EVENT, listener);
  },
  showExternalBubble: (text) => electron.ipcRenderer.invoke(IPC.BUBBLE_SHOW, text),
  hideExternalBubble: () => electron.ipcRenderer.invoke(IPC.BUBBLE_HIDE),
  onBubbleText: (cb) => {
    const listener = (_e, text) => cb(text);
    electron.ipcRenderer.on(IPC.BUBBLE_TEXT_EVENT, listener);
    return () => electron.ipcRenderer.removeListener(IPC.BUBBLE_TEXT_EVENT, listener);
  },
  onState: (cb) => {
    const listener = (_e, event) => cb(event);
    electron.ipcRenderer.on("dpet:state", listener);
    return () => electron.ipcRenderer.removeListener("dpet:state", listener);
  },
  onRuntime: (cb) => {
    const listener = (_e, runtime) => cb(runtime);
    electron.ipcRenderer.on(IPC.RUNTIME_EVENT, listener);
    return () => electron.ipcRenderer.removeListener(IPC.RUNTIME_EVENT, listener);
  },
  onImportFile: (cb) => {
    const listener = (_e, filePath) => cb(filePath);
    electron.ipcRenderer.on(IPC.IMPORT_FILE_EVENT, listener);
    return () => electron.ipcRenderer.removeListener(IPC.IMPORT_FILE_EVENT, listener);
  },
  dragMove: (x, y) => {
    void electron.ipcRenderer.invoke("dpet:drag-move", x, y);
  },
  dragEnd: (x, y) => {
    void electron.ipcRenderer.invoke("dpet:drag-end", x, y);
  },
  quit: () => {
    void electron.ipcRenderer.invoke("dpet:quit");
  },
  // 半 Agent 化：音效 / 对话 / AI / 朗读
  agentConfig: () => electron.ipcRenderer.invoke("dpet:agent-config"),
  agentSetConfig: (patch) => electron.ipcRenderer.invoke("dpet:agent-set-config", patch),
  agentSfx: (pack, name) => electron.ipcRenderer.invoke("dpet:agent-sfx", pack, name),
  agentChat: (message, opts) => electron.ipcRenderer.invoke("dpet:agent-chat", message, opts || {}),
  agentTts: (text, opts) => electron.ipcRenderer.invoke("dpet:agent-tts", text, opts || {}),
  agentModels: (force) => electron.ipcRenderer.invoke("dpet:agent-models", !!force),
  agentConvList: () => electron.ipcRenderer.invoke("dpet:agent-conv-list"),
  agentConvNew: () => electron.ipcRenderer.invoke("dpet:agent-conv-new"),
  agentConvGet: (id) => electron.ipcRenderer.invoke("dpet:agent-conv-get", id),
  agentConvAppend: (id, msg) => electron.ipcRenderer.invoke("dpet:agent-conv-append", id, msg),
  agentConvDelete: (id) => electron.ipcRenderer.invoke("dpet:agent-conv-delete", id),
  agentExportMd: (id) => electron.ipcRenderer.invoke("dpet:agent-export-md", id),
  agentOpenChat: () => electron.ipcRenderer.invoke("dpet:agent-open-chat"),
  // 对话窗口拉宽/收窄（左缘把手）：传期望窗口宽，返回实际生效宽与上下限
  agentSetChatWidth: (w) => electron.ipcRenderer.invoke("dpet:agent-set-chat-width", w),
  // 左缘把手拖动：上报光标屏幕 X 与抓取内缩距，主进程按右缘锚定反算宽度
  agentResizeChat: (screenX, grabInset) =>
    electron.ipcRenderer.invoke("dpet:agent-resize-chat", screenX, grabInset),
  agentCloseChat: () => electron.ipcRenderer.invoke("dpet:agent-close-chat"),
  onAgentOpen: (cb) => {
    const listener = () => cb("chat");
    electron.ipcRenderer.on("dpet:agent-open", listener);
    return () => electron.ipcRenderer.removeListener("dpet:agent-open", listener);
  },
  onAgentSettings: (cb) => {
    const listener = () => cb("settings");
    electron.ipcRenderer.on("dpet:agent-settings", listener);
    return () => electron.ipcRenderer.removeListener("dpet:agent-settings", listener);
  }
};
electron.contextBridge.exposeInMainWorld("petApi", api);
