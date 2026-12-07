/**
 * Quando il kiosk deve restare/tornare `near` e senza scudo: allerta critica,
 * camera a schermo pieno, campanello che suona (`doorbellCameraId` è non-null
 * finché DoorbellAlert squilla, anche senza camera: allora è la stringa vuota).
 */
export function shouldForceWake(input: { criticalAlerts: number; fullscreenCameraId: string | null; doorbellCameraId: string | null }): boolean {
  return input.criticalAlerts > 0 || Boolean(input.fullscreenCameraId) || input.doorbellCameraId !== null
}
