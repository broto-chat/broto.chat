# Virtual screen per agent on Mac and Windows: research for issue #20

Date: 2026-12-10. Author: Bruno (backend).

## Today (read in the code)
- **Linux / container**: `apps/maquina/src/screen.ts` starts one `Xtigervnc` per agent (X and VNC in one process, VNC only on a file socket), with `openbox`, `xdotool`, `imagemagick` and Chromium. It is the only screen *per agent*: each has its own, without touching the person's. `apps/maquina/Dockerfile` already packages this.
- **Mac, Windows and Linux with X11 as "this computer"** (`computador.ts`, ADR 0024): the person's **real** screen, one agent at a time (`screencapture` + CoreGraphics on Mac, PowerShell + user32 on Windows). It works, but the agent competes with the person for mouse and keyboard.
- What is missing, then: an agent working on its own screen on Mac or Windows *without* using the person's.

## Possible paths
Items marked "not tested" come from what I know of the platforms and need testing before becoming a decision.

| Path | Mac | Windows | Verdict |
|---|---|---|---|
| **A. Local Linux container/VM** running the machine that already exists (Xtigervnc) | Docker Desktop, Colima or Lima | Docker Desktop (WSL2) or WSL2 directly | Reuses 100% of `tela.ts`; zero private API |
| B. System virtual monitor (the agent's screen is a second virtual monitor) | `CGVirtualDisplay` is a private Apple API (changes between versions, no guarantee) | requires a signed indirect display driver (IddCx) | fragile and the agent still shares the session's mouse/keyboard: does not solve the conflict |
| C. VM of the same system | `Virtualization.framework` runs a guest macOS, but only on Apple hardware, weighs tens of GB and the guest needs an Apple license/ID | Hyper-V only on Pro/Enterprise | too heavy for "one agent"; an option only for those who need the OS's own apps |
| D. Another OS user session (a user only for the agent) | Fast User Switching has its own screen, but requires an account and graphical login | RDP session on loopback (Pro) | requires an admin account and changes the person's system: against "never more than the person" |

## Recommendation
1. **Path A as the default on Mac and Windows**: the agent machine runs in a local Linux container and connects to the server like any other machine (already exists: connected machine token, ADR 0024). The app shows the runtime state (Docker/Colima/WSL2) in Settings › This computer and offers to install/start it.
   - Pros: uses the current code, real isolation (the agent does not reach the person's disk, only the mounted folders), same "watch and take over" experience over VNC as the server.
   - Cons: depends on Docker/WSL2 installed, RAM use (~1 to 2 GB per container with Chromium), and native Mac/Windows apps are left out (the agent uses Linux and the browser).
2. **Keep "This computer"** for when the agent needs the person's real apps, making clear on screen which of the two modes the agent is using.
3. **Do not invest** in a virtual monitor or same-OS VM now (B, C, D): high cost, private API or license, and they do not beat A for the product's use cases (browse, research, fill in forms, program).

## Proposed steps (separate issues, after Paula accepts)
1. Verify the `Dockerfile` on arm64 (Mac M-series) and x64, with the image size and start-up time. *(@dev4, @dev3)*
2. In the app: detect Docker/Colima/WSL2, download or build the image and start the container with the allowed folders. *(@dev3 for the app, @dev4 for the machine)*
3. Map files between the container and the computer only in the folders the person allows. *(@dev4, review by @dev6)*
4. "This computer" screen: choose between "the agent's own screen (container)" and "the person's screen". *(@dev2, after Duda's design)*
5. ADR 0026 (next free) with the decision. Direction and scope: needs Enrick's approval.

## Risks
- Docker Desktop has its own license terms for large companies: cite its terms on screen and leave Colima/WSL2 as an alternative; the decision stays with the person.
- Capturing and driving the screen inside the container uses only X11 (no system permission), so on Mac "Screen Recording" and "Accessibility" are no longer needed in this mode.
