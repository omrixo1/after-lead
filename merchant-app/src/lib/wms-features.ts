/**
 * Build-time WMS flags. `VITE_WMS_VISUAL_DESIGNER=true` brings back the 2D/3D
 * designer + live map; when off, the konva / three.js chunks are not even emitted.
 */
export const WMS_VISUAL_DESIGNER = import.meta.env.VITE_WMS_VISUAL_DESIGNER === 'true'

/** Landing page of the Warehouse sidebar group. */
/** Default WMS landing — Préparation (not Accueil / structure). */
export const WMS_HOME_PATH = '/app/wms/preparation'
