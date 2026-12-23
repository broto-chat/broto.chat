declare module '@novnc/novnc' {
  export default class RFB extends EventTarget {
    constructor(alvo: HTMLElement, url: string, opcoes?: { shared?: boolean; wsProtocols?: string[] })
    viewOnly: boolean
    scaleViewport: boolean
    resizeSession: boolean
    clipViewport: boolean
    focusOnClick: boolean
    background: string
    disconnect(): void
    focus(): void
  }
}
