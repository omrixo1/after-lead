import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls, RoundedBox } from '@react-three/drei'
import * as THREE from 'three'

import {
  LAYOUT_STORAGE_KINDS,
  type LayoutElementDto,
  type LayoutPoint,
} from '@afterlead/shared'
import type { OccupancyBin } from '@/lib/warehouse-layout-api'
import { useI18n } from '@/lib/i18n'
import { Button } from '@afterlead/ui'
import {
  OCCUPANCY_FILL_COLOR,
  elementFill,
} from '@/pages/wms/layout/live-occupancy'

const LEVEL_H = 0.55
const RACK_BODY = '#5b8def'

const FILL_HEX: Record<OccupancyBin['fill'], string> = {
  empty: '#94a3b8',
  partial: '#38bdf8',
  full: '#22c55e',
  over: '#ef4444',
}

export type CameraPreset = 'iso' | 'top' | 'front'

type Props = {
  width: number
  height: number
  widthM: number
  heightM: number
  roomPoints: LayoutPoint[]
  elements: LayoutElementDto[]
  occByLoc: Map<string, OccupancyBin>
  highlightIds: string[]
  onSelect?: (clientKey: string) => void
}

function roomShape(points: LayoutPoint[]) {
  const shape = new THREE.Shape()
  if (!points.length) {
    shape.moveTo(0, 0)
    shape.lineTo(20, 0)
    shape.lineTo(20, 15)
    shape.lineTo(0, 15)
    return shape
  }
  shape.moveTo(points[0]!.x, -points[0]!.y)
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i]!.x, -points[i]!.y)
  }
  shape.closePath()
  return shape
}

function Floor({ roomPoints }: { roomPoints: LayoutPoint[] }) {
  const geom = useMemo(() => {
    const shape = roomShape(roomPoints)
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false })
    g.rotateX(-Math.PI / 2)
    return g
  }, [roomPoints])
  return (
    <mesh geometry={geom} receiveShadow position={[0, 0, 0]}>
      <meshStandardMaterial color="#e8e4df" roughness={0.9} metalness={0.05} />
    </mesh>
  )
}

function RackMesh({
  el,
  fill,
  glow,
  onSelect,
}: {
  el: LayoutElementDto
  fill: OccupancyBin['fill'] | null
  glow: boolean
  onSelect?: (key: string) => void
}) {
  const levels = Math.max(1, Number((el.config as Record<string, unknown>)?.levelCount ?? 3))
  const bays = Math.max(1, Number((el.config as Record<string, unknown>)?.bayCount ?? 1))
  const rot = ((el.rotationDeg ?? 0) * Math.PI) / 180
  const color = fill ? FILL_HEX[fill] : RACK_BODY
  const totalH = levels * LEVEL_H + 0.15

  return (
    <group
      position={[el.x + el.width / 2, 0, -(el.y + el.height / 2)]}
      rotation={[0, -rot, 0]}
      onClick={(e) => {
        e.stopPropagation()
        onSelect?.(el.clientKey)
      }}
    >
      {/* upright frame */}
      <RoundedBox
        args={[el.width, totalH, el.height]}
        radius={0.04}
        smoothness={2}
        position={[0, totalH / 2, 0]}
        castShadow
      >
        <meshStandardMaterial color="#334155" roughness={0.55} metalness={0.2} />
      </RoundedBox>
      {Array.from({ length: levels }).map((_, li) =>
        Array.from({ length: bays }).map((__, bi) => {
          const bayW = el.width / bays
          const x = -el.width / 2 + bayW * (bi + 0.5)
          const y = 0.12 + li * LEVEL_H + LEVEL_H / 2
          return (
            <RoundedBox
              key={`${li}-${bi}`}
              args={[bayW * 0.88, LEVEL_H * 0.72, el.height * 0.88]}
              radius={0.03}
              position={[x, y, 0]}
              castShadow
            >
              <meshStandardMaterial
                color={color}
                emissive={glow ? color : '#000000'}
                emissiveIntensity={glow ? 0.85 : 0}
                roughness={0.45}
                metalness={0.15}
              />
            </RoundedBox>
          )
        }),
      )}
      {glow ? (
        <mesh position={[0, totalH / 2, 0]}>
          <boxGeometry args={[el.width * 1.15, totalH * 1.15, el.height * 1.15]} />
          <meshBasicMaterial color={color} transparent opacity={0.18} depthWrite={false} />
        </mesh>
      ) : null}
    </group>
  )
}

function CameraRig({
  preset,
  widthM,
  heightM,
  controlsRef,
}: {
  preset: CameraPreset
  widthM: number
  heightM: number
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  controlsRef: React.MutableRefObject<any>
}) {
  const { camera } = useThree()
  const cx = widthM / 2
  const cz = -heightM / 2
  useEffect(() => {
    const ctrl = controlsRef.current
    if (preset === 'top') {
      camera.position.set(cx, Math.max(widthM, heightM) * 1.2, cz + 0.01)
      camera.up.set(0, 1, 0)
      ctrl?.target?.set(cx, 0, cz)
    } else if (preset === 'front') {
      camera.position.set(cx, heightM * 0.45, cz + heightM * 0.9)
      ctrl?.target?.set(cx, 1, cz)
    } else {
      camera.position.set(cx + widthM * 0.55, Math.max(8, heightM * 0.7), cz + heightM * 0.55)
      ctrl?.target?.set(cx, 0.5, cz)
    }
    camera.lookAt(cx, 0, cz)
    ctrl?.update?.()
  }, [preset, widthM, heightM, camera, controlsRef, cx, cz])
  return null
}

function Scene(props: Props & { preset: CameraPreset }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const controlsRef = useRef<any>(null)
  const storage = props.elements.filter((e) =>
    LAYOUT_STORAGE_KINDS.includes(e.kind as (typeof LAYOUT_STORAGE_KINDS)[number]),
  )
  const highlightLoc = useMemo(() => new Set(props.highlightIds), [props.highlightIds])

  return (
    <>
      <color attach="background" args={['#f3f1ee']} />
      <ambientLight intensity={0.65} />
      <directionalLight
        castShadow
        intensity={1.1}
        position={[props.widthM * 0.6, 18, -props.heightM * 0.3]}
        shadow-mapSize={[1024, 1024]}
      />
      <Floor roomPoints={props.roomPoints} />
      <gridHelper
        args={[Math.max(props.widthM, props.heightM) * 1.2, 24, '#cbd5e1', '#e2e8f0']}
        position={[props.widthM / 2, 0.01, -props.heightM / 2]}
      />
      {storage.map((el) => {
        const fill = elementFill(el.locationMap as Record<string, string> | null, props.occByLoc)
        const locIds = Object.values((el.locationMap as Record<string, string>) ?? {})
        const glow = locIds.some((id) => highlightLoc.has(id)) || props.highlightIds.includes(el.clientKey)
        return (
          <RackMesh key={el.clientKey} el={el} fill={fill} glow={glow} onSelect={props.onSelect} />
        )
      })}
      <ContactShadows position={[0, 0.02, 0]} opacity={0.35} scale={80} blur={2.5} far={20} />
      <OrbitControls
        ref={controlsRef}
        makeDefault
        maxPolarAngle={Math.PI * 0.49}
        minDistance={4}
        maxDistance={80}
      />
      <CameraRig
        preset={props.preset}
        widthM={props.widthM}
        heightM={props.heightM}
        controlsRef={controlsRef}
      />
    </>
  )
}

export function Layout3DView(props: Props) {
  const { t } = useI18n()
  const [preset, setPreset] = useState<CameraPreset>('iso')
  return (
    <div className="relative h-full w-full" style={{ width: props.width, height: props.height }}>
      <Canvas shadows camera={{ fov: 45, near: 0.1, far: 200 }} dpr={[1, 1.75]}>
        <Suspense fallback={null}>
          <Scene {...props} preset={preset} />
        </Suspense>
      </Canvas>
      <div className="pointer-events-auto absolute bottom-14 start-1/2 z-20 flex -translate-x-1/2 gap-1 rounded-full border border-[var(--settings-border)] bg-[var(--card-bg)]/95 p-1 shadow-md backdrop-blur">
        {(
          [
            ['iso', 'wms.layout.cam.iso'],
            ['top', 'wms.layout.cam.top'],
            ['front', 'wms.layout.cam.front'],
          ] as const
        ).map(([id, key]) => (
          <Button
            key={id}
            type="button"
            size="sm"
            variant={preset === id ? 'default' : 'ghost'}
            onClick={() => setPreset(id)}
          >
            {t(key)}
          </Button>
        ))}
      </div>
      <div className="pointer-events-none absolute end-4 top-20 z-10 max-w-[200px] rounded-xl border border-[var(--settings-border)] bg-[var(--card-bg)]/90 p-2 text-body-xs shadow">
        <p className="font-medium text-[var(--settings-title)]">{t('wms.layout.occupancy')}</p>
        <ul className="mt-1 space-y-1 text-[var(--settings-body)]">
          {(Object.keys(FILL_HEX) as OccupancyBin['fill'][]).map((k) => (
            <li key={k} className="flex items-center gap-2">
              <span className="size-2.5 rounded-sm" style={{ background: FILL_HEX[k] }} />
              {t(`wms.layout.occ.${k}`)}
              <span className="sr-only">{OCCUPANCY_FILL_COLOR[k]}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export default Layout3DView
